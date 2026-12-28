"""Review NetLog for an offline UI workflow. Only save the aggregate, never the profile."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit

from netlog import inventory, observed_network, sha256

ROOT = Path(__file__).resolve().parents[1]


def main(package, out):
    os.chdir(ROOT)
    before = inventory(package)
    if not before["runtimeCount"]:
        raise ValueError("Use a complete package with runtimeFiles in BUILD.json")
    engine = package / "runtime" / ("chrome.exe" if os.name == "nt" else "chrome")
    start = datetime.now(timezone.utc)
    with tempfile.TemporaryDirectory(prefix="orla-local-session-") as temp:
        env = dict(os.environ, ORLA_AUDIT_HOME=temp, ORLA_ENGINE=str(engine),
                   ORLA_EXTENSION=str(package / "extension"))
        subprocess.run(["node", "tests/local-session.mjs"], env=env, check=True)
        report = observed_network(Path(temp) / "netlog.json")
        data = json.loads((Path(temp) / "checks.json").read_bytes())
    if inventory(package) != before:
        raise RuntimeError("Package changed during the test")
    if len(data["checks"]) != 5 or "http://127.0.0.1" not in report["urls"]:
        raise RuntimeError("Missing positive control or incomplete UI test")
    external = [u for u in report["urls"] if urlsplit(u).hostname not in ("127.0.0.1", "localhost", "::1")]
    now = datetime.now(timezone.utc)
    result = dict(**report, **data, **before, platform=sys.platform, started=start.isoformat(),
                  date=now.isoformat(), externalWeb=external, elapsedSeconds=round((now-start).total_seconds(), 2),
                  mode="Clean profile, headless, launcher flags and preferences, local DevTools pipe, loopback only",
                  sources={n: sha256(ROOT / "tests" / n) for n in
                           ("active-audit.py", "local-session.mjs", "netlog.py", "browser.mjs")})
    result["noExternalRequestsObserved"] = not (external or report["externalTCP"] or report["externalUDP"])
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    print("Web", len(external), "TCP", len(report["externalTCP"]), "UDP", len(report["externalUDP"]),
          "events", report["events"], "runtime files", result["runtimeCount"])
    if not result["noExternalRequestsObserved"]:
        raise SystemExit("External traffic found. Review active-network.json.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("package", type=Path)
    parser.add_argument("--out", type=Path, default=ROOT / "artifacts/active-network.json")
    args = parser.parse_args()
    main(args.package.resolve(), args.out.resolve())
