"""Measure two local ten-tab scenarios and retain aggregate host load for interpretation."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import statistics
import subprocess
import sys
import time

import psutil

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "artifacts"


def stamp():
    return datetime.now(timezone.utc).isoformat()


def poll(seconds):
    return {
        "at": stamp(),
        "cpuPercent": psutil.cpu_percent(interval=seconds),
        "availableMiB": round(psutil.virtual_memory().available / (1024 * 1024)),
    }


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def inventory(pack, engine, brave):
    record = json.loads((pack / "BUILD.json").read_text(encoding="utf8"))
    root = pack / "extension"
    assets = {p.relative_to(root).as_posix(): digest(p) for p in sorted(root.rglob("*"))
              if p.is_file() and "_metadata" not in p.relative_to(root).parts}
    runtime = pack / "runtime"
    parts = {p.relative_to(runtime).as_posix(): digest(p) for p in sorted(runtime.rglob("*"))
             if p.is_file()}
    actual = parts[engine.name]
    if actual != record["engineHash"] or assets != record["extensionFiles"] or parts != record["runtimeFiles"]:
        raise RuntimeError("O motor ou a extensão do pacote mudou.")
    return {
        "engineHash": actual, "braveHash": digest(brave), "extensionFiles": assets,
        "runtimeInventoryHash": hashlib.sha256(json.dumps(
            parts, sort_keys=True, separators=(",", ":")).encode()).hexdigest(),
        "flagsHash": digest(ROOT / "core" / "flags.json"),
        "sources": {name: digest(ROOT / "tests" / name) for name in
                    ("bench-session.py", "bench.mjs", "memory.py", "browser.mjs")},
    }


def already_running(engine, brave):
    # Count matches for just these two installations, without reading profile
    # paths, arguments, window titles, memory or the contents of another session.
    names = {engine.resolve(): "Orla", brave.resolve(): "Brave"}
    counts = {"Orla": 0, "Brave": 0}
    for proc in psutil.process_iter(["exe"]):
        exe = proc.info.get("exe")
        if exe and (name := names.get(Path(exe))):
            counts[name] += 1
    return counts


def run(pack, rounds, brave):
    binary = pack / "runtime" / ("chrome.exe" if sys.platform == "win32" else "chrome")
    if not binary.is_file() or not brave.is_file():
        raise SystemExit("Confira os caminhos do Orla e do Brave.")
    record = inventory(pack, binary, brave)
    env = dict(os.environ, BRAVE_ENGINE=str(brave), ORLA_ENGINE=str(binary),
               ORLA_EXTENSION=str(pack / "extension"), ORLA_BENCH_EDITION="sakura",
               ORLA_BENCH_REOPEN="1", ROUNDS=str(rounds))
    report = {
        "started": stamp(), "platform": sys.platform, "threads": psutil.cpu_count(),
        "totalMiB": round(psutil.virtual_memory().total / (1024 * 1024)),
        **record, "roundsPerBrowser": rounds,
        "method": "Total CPU and available memory plus count of processes sharing each tested executable.",
        "existingBefore": already_running(binary, brave),
        "before": poll(5), "conditions": {},
    }
    ART.mkdir(exist_ok=True)
    print("Antes", report["before"], flush=True)
    for mixed, key in [("0", "bench-sakura"), ("1", "bench-sakura-mixed")]:
        start = time.monotonic()
        env["ORLA_MIXED"] = mixed
        rows = []
        proc = subprocess.Popen(["node", "tests/bench.mjs"], cwd=ROOT, env=env)
        while proc.poll() is None:
            rows.append(poll(2))
        if proc.returncode:
            raise SystemExit(proc.returncode)
        output = ART / (key + ".json")
        result = json.loads(output.read_text(encoding="utf8"))
        if not rows or not result["reopen"] or result["mixedSites"] != bool(int(mixed)) or result["rounds"] != rounds or \
           result["appSHA256"] != record["extensionFiles"]["app.js"] or \
           result["workerSHA256"] != record["extensionFiles"]["worker.js"]:
            raise RuntimeError("As medições não correspondem à distribuição.")
        for name in ["Orla", "Brave"]:
            runs = [r for r in result["runs"] if r["name"] == name]
            if len(runs) != rounds or len({r["version"] for r in runs}) != 1 or \
               any(len(r["samples"]) != 3 or any(x["missing"] for x in r["samples"]) for r in runs):
                raise RuntimeError("Série incompleta ou versão alterada")
        report["conditions"][key] = {
            "sha256": digest(output),
            "elapsed": round(time.monotonic() - start, 1),
            "medianCpuPercent": statistics.median(m["cpuPercent"] for m in rows),
            "minAvailableMiB": min(m["availableMiB"] for m in rows),
            "measurements": rows,
        }
    report.update(after=poll(5), existingAfter=already_running(binary, brave))
    if inventory(pack, binary, brave) != record:
        raise RuntimeError("Os executáveis, códigos ou configurações mudaram durante a comparação.")
    report.update(finished=stamp(), ok=True)
    (ART / "bench-conditions.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    print("Depois", report["after"], flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--package", type=Path, default=ROOT / "release" / "Orla")
    default = os.environ.get("BRAVE_ENGINE", "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe")
    parser.add_argument("--brave", type=Path, default=Path(default))
    parser.add_argument("--rounds", type=int, default=6)
    args = parser.parse_args()
    if not 2 <= args.rounds <= 50 or args.rounds % 2:
        parser.error("Use um número par entre 2 e 50 para equilibrar a ordem.")
    run(args.package.resolve(), args.rounds, args.brave.resolve())
