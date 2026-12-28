"""Verify local components and optionally a complete signed test payload. No publication."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def command(*args, env=None):
    result = subprocess.run(args, cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    log = result.stdout.decode("utf-8", errors="replace")
    if result.returncode:
        print(log[-4000:], file=sys.stderr)
        raise RuntimeError(f"Command {args[0]} failed with {result.returncode}")
    return log


def run(edition):
    env = dict(os.environ)
    env.pop("ORLA_TEST_SAKURA", None)
    env.pop("ORLA_TEST_DISTRIBUTION", None)
    env.pop("ORLA_TEST_FORK", None)
    if edition == "Orla-fork":
        env["ORLA_TEST_FORK"] = "1"
    if edition == "Orla-Sakura":
        env["ORLA_TEST_SAKURA"] = "1"
    elif edition == "Orla-Windows-x64":
        env["ORLA_TEST_DISTRIBUTION"] = "1"
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not npm:
        raise FileNotFoundError("npm")
    report = {
        "platform": sys.platform,
        "started": datetime.now(timezone.utc).isoformat(),
        "sources": {f: hashlib.sha256((ROOT / "tests" / f).read_bytes()).hexdigest()
                    for f in ("component-checks.py", "updater.rs", "package-inputs.py", "evidence-privacy.py")},
        "node": command("node", "--version").strip(),
        "compiler": command("rustc", "--version").strip(),
    }
    command(sys.executable, "tests/evidence-privacy.py")
    report["evidencePrivacy"] = True
    if edition:
        command(sys.executable, "tests/package-inputs.py")
        report["launcherInputs"] = True
    print("Evidence and launcher checks OK", flush=True)
    command(npm, "run", "check")
    report["typecheck"] = True
    tests = command(npm, "test")
    counts = re.findall(r"(?:ℹ|#)\s+(?:pass|passed)\s+(\d+)", tests)
    if not counts or int(counts[-1]) < 1:
        raise RuntimeError("Cannot read Node test count")
    report["typescriptPassed"] = int(counts[-1])
    print("TypeScript OK", report["typescriptPassed"], flush=True)
    rust = command("cargo", "test", "--locked", "--release")
    report["rustPassed"] = sum(int(n) for n in re.findall(r"test result: ok\. (\d+) passed", rust))
    if not report["rustPassed"]:
        raise RuntimeError("Cannot read Rust test count")
    print("Rust OK", report["rustPassed"], flush=True)
    if edition:
        raw = (ROOT / "release" / edition / "BUILD.json").read_bytes()
        receipt = json.loads(raw)
        log = command("cargo", "test", "--locked", "--release", "--test", "updater",
                      "complete_portable_payload", "--", "--ignored", "--exact", env=env)
        if "test result: ok. 1 passed" not in log:
            raise RuntimeError("No full update test ran")
        report["fullPayload"] = {
            "installerTest": True, "key": "temporary fixture only",
            "receiptSHA256": hashlib.sha256(raw).hexdigest(),
            "engineHash": receipt["engineHash"], "extensionFiles": receipt["extensionFiles"],
            "runtimeCount": len(receipt["runtimeFiles"]),
            "runtimeInventoryHash": hashlib.sha256(json.dumps(
                receipt["runtimeFiles"], sort_keys=True, separators=(",", ":")).encode()).hexdigest(),
            "builderSHA256": hashlib.sha256((ROOT / "scripts/release.py").read_bytes()).hexdigest(),
        }
        print("Complete test payload OK", flush=True)
    report.update(ok=True, finished=datetime.now(timezone.utc).isoformat())
    target = ROOT / ("artifacts/linux-fork/components.json" if edition == "Orla-fork"
                     else "artifacts/components.json")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--package", choices=["Orla", "Orla-fork", "Orla-Sakura", "Orla-Windows-x64"])
    run(parser.parse_args().package)
