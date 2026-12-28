"""Open an exact, locally built TAR.GZ from a fresh path in a private display."""
import argparse
import json
import os
from datetime import datetime, timezone
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile

from distributions import ROOT, ensure, inspect, sha256
from distribute import package_files


def run(edition):
    ensure(sys.platform == "linux" and os.geteuid() != 0, "Use an ordinary Linux user")
    fork = edition == "Orla-fork"
    prefix = "Orla-fork" if fork else "Orla"
    name = "Orla-Linux-fork-x64.tar.gz" if fork else "Orla-Linux-x64.tar.gz"
    archive = ROOT / "release" / name
    package = ROOT / "release" / edition
    receipt = inspect(archive, False, prefix, current_docs=True)
    wanted = {prefix + "/" + p.relative_to(package).as_posix(): p for p in package_files(package, False)}
    ensure(receipt["receiptSHA256"] == sha256(package / "BUILD.json"), "Not the expected package")
    cache = ROOT / ".cache"
    cache.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="Orla portátil ", dir=cache) as tmp:
        working = Path(tmp)
        (working / "core").mkdir()
        for key in ("flags.json", "preferences.json", "local-state.json"):
            shutil.copyfile(ROOT / "core" / key, working / "core" / key)
        with tarfile.open(archive, "r|gz") as tar:
            for item in tar:
                ref = wanted.pop(item.name, None)
                ensure(item.isfile() and ref and item.size == ref.stat().st_size and
                       item.mode == (0o755 if ref.stat().st_mode & 0o111 else 0o644),
                       "Incorrect archive entry: " + item.name)
                path = working.joinpath(*item.name.split("/"))
                path.parent.mkdir(parents=True, exist_ok=True)
                with tar.extractfile(item) as stream, path.open("xb") as dest:
                    shutil.copyfileobj(stream, dest, 1024 * 1024)
                ensure(sha256(path) == sha256(ref), "File differs from trusted installation: " + item.name)
                path.chmod(item.mode)
        ensure(not wanted, "Incomplete Linux archive")
        print("OK", name, "extracted and verified", flush=True)
        cli = ["xvfb-run", "-a", "-s", "-screen 0 1680x1050x24 -noreset", "dbus-run-session", "--",
               sys.executable, str(ROOT / "tests/linux-launch.py"), str(working / prefix / "Orla"),
               "--verify-network"]
        subprocess.run(cli, cwd=working, check=True)
        profiles = json.loads((working / "artifacts/launcher.json").read_bytes())
        ensure(len(profiles) == 3 and all(p["service"]["seccomp"] for p in profiles),
               "Network sandbox was not observed in all profiles")
        app = working / prefix
        env = dict(os.environ, ORLA_ENGINE=str(app / "runtime/chrome"), ORLA_EXTENSION=str(app / "extension"))
        guide = app / "COMECE-AQUI.html"
        subprocess.run(["node", "tests/guide.mjs", str(guide)], cwd=ROOT, env=env, check=True)
        ensure(receipt["archiveSHA256"] == sha256(archive), "TAR.GZ changed during the test")
        report = {"date": datetime.now(timezone.utc).isoformat(), "ok": True, "archive": name,
                  "archiveSHA256": receipt["archiveSHA256"], "receiptSHA256": receipt["receiptSHA256"],
                  "guideSHA256": sha256(guide),
                  "profiles": profiles, "pathWithSpaces": True, "files": receipt["files"],
                  "sources": {n: sha256(ROOT / "tests" / n) for n in
                              ("linux-archive.py", "linux-launch.py", "service.py", "guide.mjs", "browser.mjs")}}
    target = ROOT / ("artifacts/linux-fork" if fork else "artifacts") / "linux-archive.json"
    target.parent.mkdir(exist_ok=True, parents=True)
    target.write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    print("OK", name, "all three profiles, network service with seccomp")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--package", default="Orla", choices=["Orla", "Orla-Sakura", "Orla-fork"])
    run(parser.parse_args().package)
