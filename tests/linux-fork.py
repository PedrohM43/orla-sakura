"""Verify a linked Orla build without overwriting the portable Chromium results."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "release/Orla-fork"
OUTPUT = ROOT / "artifacts/linux-fork"


def stamp():
    return datetime.now(timezone.utc).isoformat()


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify(src):
    # Verify both the output we will run and its connection to the actual build tree.
    objects = runpy.run_path(str(ROOT / "tests/native-objects.py"))["verify"](src)
    rev = json.loads((ROOT / "core/revision.json").read_text())
    receipt = json.loads((PACKAGE / "BUILD.json").read_text(encoding="utf8"))
    if receipt["revision"] != rev["commit"] or receipt["engine"] != "Chromium + Orla":
        raise ValueError("Unexpected release revision")
    out = src / "out/Orla"
    if objects["args"] != (ROOT / "core/args.gn").read_text().splitlines():
        raise ValueError("GN settings differ")
    files = {"runtime/chrome": "engineHash", "Orla": "exeHash",
             "orla-update": "updaterHash", "orla-muse": "museHash"}
    for name, key in files.items():
        path = PACKAGE / name
        if not os.access(path, os.X_OK) or path.is_symlink() or digest(path) != receipt[key]:
            raise ValueError("Unexpected executable: " + name)
    if digest(out / "chrome") != receipt["engineHash"]:
        raise ValueError("The engine does not match the output of Ninja")
    runtime = PACKAGE / "runtime"
    parts = {p.relative_to(runtime).as_posix(): digest(p) for p in runtime.rglob("*") if p.is_file()}
    if not parts or parts != receipt["runtimeFiles"]:
        raise ValueError("Unexpected runtime inventory")
    link = None
    with (out / ".ninja_log").open() as f:
        for line in f:
            fields = line.rstrip().split("\t")
            if len(fields) >= 5 and fields[3] == "chrome":
                link = {"elapsedMs": int(fields[1]) - int(fields[0]), "commandHash": fields[4]}
    if not link:
        raise ValueError("The Ninja log contains no chrome link")
    ext = PACKAGE / "extension"
    files = {p.relative_to(ext).as_posix(): digest(p) for p in ext.rglob("*")
             if p.is_file() and "_metadata" not in p.relative_to(ext).parts}
    if not files or files != receipt["extensionFiles"]:
        raise ValueError("Unexpected extension inventory")
    return {"revision": rev["commit"], "version": objects["chromium"], "link": link,
            "args": objects["args"], "objects": objects["objects"], "patches": objects["patches"],
            "receiptSHA256": digest(PACKAGE / "BUILD.json"), "engineHash": receipt["engineHash"]}


def run(src, seconds, idle_only=False):
    if sys.platform != "linux" or os.geteuid() == 0:
        raise RuntimeError("Use an ordinary desktop Linux user with sandbox support.")
    report = {"started": stamp(), "ok": False, "checks": [], "evidence": {}, **verify(src)}
    OUTPUT.mkdir(parents=True, exist_ok=True)
    cache = ROOT / ".cache"
    cache.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=cache, prefix="fork-eval-") as temp:
        working = Path(temp)
        for name in ("assets", "core", "dist", "extensions", "native", "node_modules", "shields",
                     "sync", "tests", "ui", "package.json", "tsconfig.json"):
            (working / name).symlink_to(ROOT / name)
        (working / ".cache").mkdir()
        results = working / "artifacts"
        results.mkdir()
        env = dict(os.environ, ORLA_ENGINE=str(PACKAGE / "runtime/chrome"),
                   ORLA_EXTENSION=str(PACKAGE / "extension"), ORLA_TEST_SLOW="1", ORLA_TEST_SPLIT="1",
                   ORLA_TEST_XVFB="1", ORLA_AUDIT_SECONDS=str(seconds))
        for key in ("ORLA_CANVAS_BASELINE_ONLY", "ORLA_SKIP", "ORLA_TEST_SAKURA",
                    "ORLA_TEST_DISTRIBUTION", "ORLA_BENCH_EDITION"):
            env.pop(key, None)
        xvfb = ["xvfb-run", "-a", "-s", "-screen 0 1680x1050x24 -noreset", "dbus-run-session", "--"]
        launcher = [sys.executable, "tests/linux-launch.py", str(PACKAGE / "Orla"), "--verify-network"]
        steps = [
            ("launcher", [*xvfb, *launcher]),
            ("native-pages", ["node", "tests/native-pages.mjs"]),
            ("native-canvas", ["node", "tests/native-canvas.mjs"]),
            ("native-dock", [*xvfb, "node", "tests/native-dock.mjs"]),
            ("dns", [sys.executable, "tests/dns-local.py", str(PACKAGE)]),
            ("doh", [sys.executable, "tests/dns-local.py", str(PACKAGE), "--secure"]),
            ("https", [sys.executable, "tests/https-local.py", str(PACKAGE)]),
            ("speech", [sys.executable, "tests/speech-local.py", str(PACKAGE)]),
            ("dictionary", [sys.executable, "tests/dictionary-local.py", str(PACKAGE)]),
            ("newtab", [sys.executable, "tests/newtab-local.py", str(PACKAGE)]),
            ("sandbox", ["node", "tests/sandbox.mjs"]),
            ("network-sandbox", ["node", "tests/network-sandbox.mjs"]),
            ("window-panel", [*xvfb, "node", "tests/window-panel.mjs"]),
            ("muse-linux", [*xvfb, "node", "tests/muse-linux.mjs"]),
            ("integration", [*xvfb, "node", "tests/integration.mjs"]),
            ("vault-concurrency", ["node", "tests/vault-concurrency.mjs"]),
            ("active-network", [sys.executable, "tests/active-audit.py", str(PACKAGE),
                                "--out", str(results / "active-network.json")]),
        ]
        if seconds:
            steps.append(("idle", [*xvfb, *launcher, "--audit"]))
        if idle_only:
            # A second audit runs in its own X server and disposable profile.
            # Keep the original suite and its evidence manifest unchanged.
            duration = f"-{seconds}s" if seconds != 60 else ""
            filename = f"network-gui{duration}.json"
            if (OUTPUT / filename).exists():
                raise FileExistsError(f"Preserve the earlier audit before reusing {filename}")
            print(">>> idle", seconds, flush=True)
            subprocess.run([*xvfb, *launcher, "--audit"], cwd=working, env=env, check=True)
            audit = json.loads((results / filename).read_bytes())
            current = verify(src)
            if (any(current[k] != report[k] for k in current)
                    or audit.get("receiptSHA256") != report["receiptSHA256"]
                    or not audit.get("unchangedInventory") or audit.get("seconds") != seconds):
                raise RuntimeError("The extended audit used a different build or duration")
            # Exclusive creation prevents another concurrent run from being replaced.
            with (OUTPUT / filename).open("xb") as dst:
                dst.write((results / filename).read_bytes())
            if audit["urls"] or audit["externalTCP"] or audit["externalUDP"]:
                raise RuntimeError(f"External idle activity recorded in {filename}")
            print("OK", seconds, "seconds, separate idle audit")
            return
        try:
            for name, command in steps:
                start = stamp()
                print(">>>", name, flush=True)
                test = next(working / a for a in command if a.startswith("tests/"))
                status = subprocess.run(command, cwd=working, env=env).returncode
                report["checks"].append({"name": name, "started": start, "finished": stamp(),
                                         "sourceSHA256": digest(test), "passed": status == 0})
            unchanged = verify(src)
            if any(unchanged[key] != report[key] for key in unchanged):
                raise RuntimeError("Package or build changed during the tests")
            report["ok"] = all(row["passed"] for row in report["checks"])
        finally:
            report["finished"] = stamp()
            for path in sorted(results.glob("*.json")):
                if path.is_symlink() or path.stat().st_size > 2000000:
                    raise RuntimeError("Unexpected evidence file")
                json.loads(path.read_bytes())
                report["evidence"][path.name] = digest(path)
                path.replace(OUTPUT / path.name)
            record = OUTPUT / "fork.json"
            record.write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
        if not report["ok"]:
            raise SystemExit("Failed: " + ", ".join(c["name"] for c in report["checks"] if not c["passed"]))
        print("OK", len(report["checks"]), "checks", len(report["evidence"]), "reports")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("src", type=Path, help="Root of the Chromium checkout with out/Orla")
    parser.add_argument("--network-seconds", type=int, default=0)
    parser.add_argument("--idle-only", action="store_true",
                        help="Run an additional graphical audit without replacing fork.json")
    args = parser.parse_args()
    if args.idle_only and not args.network_seconds:
        parser.error("--idle-only requires --network-seconds")
    if args.network_seconds and not 10 <= args.network_seconds <= 21600:
        parser.error("The idle audit requires 10 to 21600 seconds.")
    run(args.src.resolve(), args.network_seconds, args.idle_only)
