"""Audit Hunspell first use and retry in a private Linux namespace."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit

from localnet import enter, need, private_network
from netlog import inventory, observed_network, sha256
from rejected_probes import blocked_probes

HERE = Path(__file__).resolve().parent


def run(home, package):
    private_network(home)
    receipt = package / "BUILD.json"
    need(json.loads(receipt.read_bytes())["engine"] == "Chromium + Orla", "Use the compiled browser")
    initial = inventory(package)
    before = sha256(receipt)
    (home / "runtime").mkdir(mode=0o700)
    env = dict(os.environ, HOME=str(home), XDG_CONFIG_HOME=str(home / "config"),
               XDG_CACHE_HOME=str(home / "cache"), XDG_DATA_HOME=str(home / "data"),
               XDG_RUNTIME_DIR=str(home / "runtime"), DBUS_SESSION_BUS_ADDRESS="disabled:",
               ORLA_ENGINE=str(package / "runtime/chrome"), ORLA_EXTENSION=str(package / "extension"))
    subprocess.run(["setpriv", "--bounding-set=-all", "--inh-caps=-all", "--ambient-caps=-all",
                    "--", "node", "tests/dictionary-session.mjs"], env=env, check=True, timeout=360)
    trials = []
    for mode in ("automatic", "retry"):
        log = home / (mode + ".json")
        data = observed_network(log)
        probes = blocked_probes(log)
        events = json.loads(log.read_bytes())["events"]
        paths = {urlsplit(link).path for e in events if isinstance(link := e.get("params", {}).get("url"), str)
                 and link.startswith("https://redirector.gvt1.com/")}
        counts = data["counts"]
        need(set(counts) <= {"UDP_CONNECT"} and not data["externalTCP"]
             and counts.get("UDP_CONNECT", 0) == probes * 2, "Unexpected network traffic")
        requested = (data["urls"] == ["https://redirector.gvt1.com"]
                     and paths == {"/edgedl/chrome/dict/en-us-10-2.bdic"})
        row = dict(mode=mode, events=data["events"], dictionary=requested, origins=len(data["urls"]),
                   rejectedIPv6Probes=probes, sentEvents=0, resolverHosts=len(data["hosts"]))
        print("Dictionary", row, flush=True)
        trials.append(row)
    first, retry = trials
    ok = (not first["origins"] and not first["rejectedIPv6Probes"] and not first["resolverHosts"]
          and retry["dictionary"] and inventory(package) == initial and sha256(receipt) == before)
    report = dict(ok=ok, trials=trials, receiptSHA256=before, date=datetime.now(timezone.utc).isoformat(),
                  engineHash=initial["engineHash"], flagsHash=initial["flagsHash"],
                  sources={f: sha256(HERE / f) for f in
                           ("dictionary-local.py", "dictionary-session.mjs", "rejected_probes.py",
                            "localnet.py", "browser.mjs", "netlog.py")})
    target = Path("artifacts/dictionary.json")
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    need(ok, "Dictionary request did not require explicit retry")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("package", type=Path)
    parser.add_argument("--private", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    need(sys.platform == "linux" and os.getuid() != 0, "Use an ordinary Linux user")
    if not args.private:
        sys.exit(enter())
    with tempfile.TemporaryDirectory(prefix="orla-hunspell-") as home:
        run(Path(home), args.package.resolve())
