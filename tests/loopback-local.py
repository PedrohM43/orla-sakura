"""Test literal loopback, including IPv6 and a control in an isolated Linux network."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile

from localnet import WEB, enter, need, private_network
from netlog import inventory, observed_network, sha256
from rejected_probes import blocked_probes

HERE = Path(__file__).resolve().parent
SOURCES = ("loopback-local.py", "loopback-session.mjs", "browser.mjs", "localnet.py",
           "rejected_probes.py", "netlog.py")


def check_log(home, host, port):
    control = host == WEB
    log = home / (host + ".json")
    observed = observed_network(log)
    probes = blocked_probes(log)
    counts = observed["counts"]
    row = dict(host=host, events=observed["events"], probes=probes,
               tcpAttempts=counts.get("TCP_CONNECT_ATTEMPT", 0) // 2,
               requests=counts.get("HTTP_TRANSACTION_SEND_REQUEST_HEADERS", 0),
               dns=counts.get("DNS_TRANSACTION", 0))
    print(row, flush=True)
    need(observed["urls"] == [("https://" if control else "http://") + host],
         "Unexpected or missing origin")
    need(not row["dns"] and not counts.get("UDP_BYTES_SENT") and not counts.get("QUIC_SESSION")
         and counts.get("UDP_CONNECT", 0) == 2 * probes, "Unexpected DNS or UDP")
    need(row["tcpAttempts"] > 0, "Missing TCP observation")
    if control:
        need(probes > 0 and observed["externalTCP"] == [f"{host}:{port}"]
             and not row["requests"] and not counts.get("SOCKET_BYTES_SENT"),
             "The control must try the IPv6 route and receive a local TCP refusal")
        row["outcome"] = "ERR_CONNECTION_REFUSED"
    else:
        need(not probes and not observed["externalTCP"] and row["requests"] > 0,
             "Unexpected route probe or missing HTTP request to loopback")
        row["outcome"] = "HTTP 200"
    return row


def run(home, package):
    private_network(home)
    receipt = package / "BUILD.json"
    initial = inventory(package)
    need(initial["engine"] == "Chromium + Orla", "Use the compiled browser")
    before = sha256(receipt)
    (home / "runtime").mkdir(mode=0o700)
    with socket.socket() as control:
        control.bind((WEB, 0))
        port = control.getsockname()[1]
        env = dict(os.environ, HOME=str(home), XDG_CONFIG_HOME=str(home / "config"),
                   XDG_CACHE_HOME=str(home / "cache"), XDG_DATA_HOME=str(home / "data"),
                   XDG_RUNTIME_DIR=str(home / "runtime"), DBUS_SESSION_BUS_ADDRESS="disabled:",
                   ORLA_ENGINE=str(package / "runtime/chrome"), ORLA_EXTENSION=str(package / "extension"),
                   ORLA_CONTROL_PORT=str(port))
        subprocess.run(["setpriv", "--bounding-set=-all", "--inh-caps=-all", "--ambient-caps=-all",
                        "--", "node", "tests/loopback-session.mjs"], env=env, check=True, timeout=600)
        trials = [check_log(home, host, port) for host in ("127.0.0.1", "127.0.0.2", "::1", WEB)]
    need(sha256(receipt) == before and inventory(package) == initial, "Package changed")
    report = dict(ok=True, trials=trials, date=datetime.now(timezone.utc).isoformat(),
                  receiptSHA256=before, engineHash=initial["engineHash"],
                  flagsHash=initial["flagsHash"], preferencesHash=initial["preferencesHash"],
                  localStateHash=initial["localStateHash"], sources={n: sha256(HERE / n) for n in SOURCES})
    folder = Path("artifacts/linux-fork")
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "loopback.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("package", type=Path)
    parser.add_argument("--private", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    need(sys.platform == "linux" and os.getuid() != 0, "Use an ordinary Linux user")
    if not args.private:
        sys.exit(enter())
    with tempfile.TemporaryDirectory(prefix="orla-loopback-") as directory:
        run(Path(directory), args.package.resolve())
