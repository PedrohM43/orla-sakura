"""Retest the intermittent race between the extension and the Chromium new tab."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from netlog import inventory, sha256

ROOT = Path(__file__).resolve().parents[1]
REPORTS = ROOT / "artifacts/linux-fork"
PACKAGE = ROOT / "release/Orla-fork"
TRIALS = 6
DURATION = 45
SERVICE = {"networkType": True, "seccomp": True, "noNewPrivileges": True}


def now():
    return datetime.now(timezone.utc).isoformat()


def main():
    if sys.platform != "linux" or os.geteuid() == 0:
        raise RuntimeError("Use an ordinary Linux user")
    os.chdir(ROOT)
    initial = inventory(PACKAGE)
    if initial["engine"] != "Chromium + Orla":
        raise RuntimeError("Use the compiled browser")
    receipt = sha256(PACKAGE / "BUILD.json")
    source = {f: sha256(ROOT / "tests" / f) for f in
              ("linux-launch.py", "netlog.py", "service.py", "repeated-newtab.py")}
    rows = []
    env = dict(os.environ, ORLA_AUDIT_SECONDS=str(DURATION))
    cache = ROOT / ".cache"
    cache.mkdir(exist_ok=True)
    for i in range(TRIALS):
        start = now()
        with tempfile.TemporaryDirectory(dir=cache, prefix="cold-start-") as folder:
            work = Path(folder)
            (work / "core").symlink_to(ROOT / "core")
            subprocess.run(["xvfb-run", "-a", "-s", "-screen 0 1680x1050x24 -noreset -nolisten tcp",
                            "dbus-run-session", "--", sys.executable, "-u", str(ROOT / "tests/linux-launch.py"),
                            str(PACKAGE / "Orla"), "--audit", "--verify-network"],
                           cwd=work, env=env, stdout=subprocess.DEVNULL, check=True)
            data = json.loads((work / f"artifacts/network-gui-{DURATION}s.json").read_bytes())
        if (not data["unchangedInventory"] or data["receiptSHA256"] != receipt or
                not all(data[k] == v for k, v in initial.items()) or data["seconds"] != DURATION or
                data["sources"] != {k: v for k, v in source.items() if k != "repeated-newtab.py"} or
                data["service"] != [SERVICE, SERVICE] or not data["pages"][0].startswith("Nova aba · Orla")):
            raise RuntimeError("Unexpected launch, package, sources or network isolation")
        row = {k: data[k] for k in ("date", "seconds", "hosts", "urls", "externalTCP",
                                    "externalUDP", "counts", "events", "service")}
        row.update(started=start, ordinal=i + 1)
        rows.append(row)
        print("Launch", i + 1, "events", row["events"], "origins", len(row["urls"]), flush=True)
    if inventory(PACKAGE) != initial or sha256(PACKAGE / "BUILD.json") != receipt:
        raise RuntimeError("Package changed during test")
    ok = all(r["events"] > 0 and not any(r[k] for k in
             ("urls", "hosts", "externalTCP", "externalUDP", "counts")) for r in rows)
    report = dict(ok=ok, date=now(), receiptSHA256=receipt, sources=source, trials=rows, **initial)
    REPORTS.mkdir(parents=True, exist_ok=True)
    (REPORTS / "repeated-newtab.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    if not ok:
        raise RuntimeError("Unexpected activity on startup")


if __name__ == "__main__":
    main()
