"""Run a secondary 32-minute measurement per browser without sharing profiles."""
from argparse import ArgumentParser
import json
import os
from pathlib import Path
from runpy import run_path
from statistics import median
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
helpers = run_path(str(ROOT / "tests/bench-session.py"))


def main():
    cli = ArgumentParser()
    cli.add_argument("--package", type=Path, default=ROOT / "release/Orla")
    cli.add_argument("--brave", type=Path, default=os.environ.get(
        "BRAVE_ENGINE", "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe"))
    cli.add_argument("--pilot", action="store_true")
    args = cli.parse_args()
    if sys.platform != "win32":
        cli.error("This comparison is for Windows.")
    root = args.package.resolve()
    binary = root / "runtime/chrome.exe"
    brave = args.brave.resolve()
    path = ROOT / (".cache/bench-idle-pilot.json" if args.pilot else "artifacts/bench-idle.json")
    path.parent.mkdir(parents=True, exist_ok=True)
    if not args.pilot and path.exists():
        cli.error("Preserve the last extended measurement before repeating it.")
    if not binary.is_file() or not brave.is_file():
        cli.error("Check the executable paths")
    before = helpers["already_running"](binary, brave)
    if any(before.values()):
        cli.error("An executable is already in use. Leave the other session alone.")
    with tempfile.TemporaryDirectory(prefix="orla-bench-") as work:
        result = Path(work) / "samples.json"
        env = dict(os.environ, BRAVE_ENGINE=str(brave), ORLA_ENGINE=str(binary),
                   ORLA_EXTENSION=str(root / "extension"), ORLA_BENCH_FILE=str(result))
        cmd = ["node", "tests/bench-idle.mjs"] + (["--pilot"] if args.pilot else [])
        samples = []
        proc = subprocess.Popen(cmd, cwd=ROOT, env=env)
        while proc.poll() is None:
            samples.append(helpers["poll"](5))
        if proc.returncode:
            raise SystemExit(proc.returncode)
        record = json.loads(result.read_bytes())
    if not record["ok"] or not samples:
        raise RuntimeError("No extended comparison available")
    record.update(existingBefore=before, existingAfter=helpers["already_running"](binary, brave),
                  measurements=samples, medianCpuPercent=median(s["cpuPercent"] for s in samples),
                  minAvailableMiB=min(s["availableMiB"] for s in samples))
    with path.open("w" if args.pilot else "x", encoding="utf8", newline="\n") as f:
        json.dump(record, f, indent=2)
        f.write("\n")
    print("OK", path.name, "pilot" if args.pilot else "32 min per run")


if __name__ == "__main__":
    main()
