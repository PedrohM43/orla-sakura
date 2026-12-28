"""Exercise component requests without any external route, microphone or account."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from localnet import enter, need, private_network
from rejected_probes import blocked_probes
from netlog import inventory, observed_network, sha256

ROOT = Path(__file__).resolve().parents[1]


def run(tmp, package):
    private_network(tmp)
    receipt = package / "BUILD.json"
    need(json.loads(receipt.read_bytes())["engine"] == "Chromium + Orla", "Use the compiled fork")
    initial = inventory(package)
    before = sha256(receipt)
    (tmp / "runtime").mkdir(mode=0o700)
    env = dict(os.environ, HOME=str(tmp), XDG_CONFIG_HOME=str(tmp / "config"),
               XDG_CACHE_HOME=str(tmp / "cache"), XDG_DATA_HOME=str(tmp / "data"),
               XDG_RUNTIME_DIR=str(tmp / "runtime"), DBUS_SESSION_BUS_ADDRESS="disabled:",
               ORLA_SPEECH_ROOT=str(tmp), ORLA_ENGINE=str(package / "runtime/chrome"),
               ORLA_EXTENSION=str(package / "extension"))
    subprocess.run(["setpriv", "--bounding-set=-all", "--inh-caps=-all", "--ambient-caps=-all",
                    "--", "node", "tests/speech-session.mjs"], env=env, check=True, timeout=420)
    trials = []
    for label, enabled in [("unused", False), ("enabled", True)]:
        log = tmp / (label + ".json")
        network = observed_network(log)
        probes = blocked_probes(log)
        # The test resolver maps every hostname to a local lookup failure.
        # Count the attempted update, but never archive the raw NetLog.
        config = json.loads((tmp / label / "Default" / "Preferences").read_bytes())
        actual = config.get("accessibility", {}).get("captions", {}).get("live_caption_enabled", False)
        need(actual is enabled, "Unexpected live captions preference")
        events = network["counts"]
        sent = sum(events.get(k, 0) for k in ("SOCKET_BYTES_SENT", "UDP_BYTES_SENT",
                                              "HTTP_TRANSACTION_SEND_REQUEST_HEADERS"))
        need(not events.get("TCP_CONNECT_ATTEMPT") and not events.get("DNS_TRANSACTION")
             and not events.get("QUIC_SESSION"), "Unexpected TCP, DNS or QUIC activity")
        attempts = sum(len(network[k]) for k in ("externalTCP", "externalUDP"))
        origins = set(network["urls"])
        row = dict(captions=enabled, events=network["events"], origins=len(origins),
                   updater="https://update.googleapis.com" in origins, externalDestinations=attempts,
                   rejectedIPv6Probes=probes, sentEvents=sent)
        print(label, row, flush=True)
        trials.append(row)
    off, on = trials
    ok = (not off["origins"] and not off["externalDestinations"] and not off["rejectedIPv6Probes"]
          and on["updater"] and on["origins"] == 1 and not off["sentEvents"] and not on["sentEvents"]
          and on["externalDestinations"] == int(on["rejectedIPv6Probes"] > 0)
          and inventory(package) == initial and sha256(receipt) == before)
    record = dict(ok=ok, trials=trials, date=datetime.now(timezone.utc).isoformat(),
                  receiptSHA256=before, engineHash=initial["engineHash"], flagsHash=initial["flagsHash"],
                  sources={f: sha256(ROOT / "tests" / f) for f in (
                      "speech-local.py", "speech-session.mjs", "rejected_probes.py", "localnet.py", "browser.mjs", "netlog.py")})
    output = Path("artifacts/speech.json")
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(record, indent=2) + "\n", encoding="utf8")
    need(ok, "Did not distinguish a preemptive download from an explicit caption request")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("package", type=Path)
    parser.add_argument("--private", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    need(sys.platform == "linux" and os.getuid() != 0, "Use a regular Linux user")
    if not args.private:
        sys.exit(enter())
    with tempfile.TemporaryDirectory(prefix="orla-speech-") as home:
        run(Path(home), args.package.resolve())
