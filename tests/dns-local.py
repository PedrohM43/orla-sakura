"""Exercise the Chromium resolver in a private Linux network with no uplink."""
import argparse
from collections import Counter
from contextlib import ExitStack
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import socket
from socketserver import BaseRequestHandler, UDPServer
import struct
import subprocess
import sys
import tempfile
from threading import Thread
from urllib.parse import urlsplit

from netlog import sha256
from localnet import DNS, WEB, enter, need, private_network
from localtls import TestTLS, certificates

ROOT = Path(__file__).resolve().parents[1]
# The last name resolves over plain DNS but the test DoH endpoint always
# returns 503. Strict mode must not fall back to plain DNS for that name.
UNAVAILABLE = "indisponivel.orla.test"
TARGETS = {
    "direto.orla.test": [],
    "alias.orla.test": ["ilha.orla.test"],
    "semelhante.orla.test": ["adobedc.net.orla.test"],
    "medicao.orla.test": ["sintetico.adobedc.net"],
    "cadeia.orla.test": ["salto.orla.test", "sintetico.eulerian.net"],
    UNAVAILABLE: [],
}
FILTERED = {"medicao.orla.test", "cadeia.orla.test"}


def wire_name(name):
    return b"".join(bytes([len(label)]) + label.encode("ascii") for label in name.split(".")) + b"\0"


def answer(packet, seen, *, secure=False):
    # The server handles the one-question A/AAAA/HTTPS queries made by Chromium.
    if len(packet) < 17 or packet[4:6] != b"\0\1":
        return None
    offset = 12
    labels = []
    while offset < len(packet) and packet[offset]:
        length = packet[offset]
        if length > 63 or offset + 1 + length >= len(packet):
            return None
        labels.append(packet[offset+1:offset+1+length].decode("ascii", errors="replace").lower())
        offset += 1 + length
    if offset + 5 > len(packet):
        return None
    name = ".".join(labels)
    kind, group = struct.unpack_from("!HH", packet, offset + 1)
    question = packet[12:offset+5]
    records = []
    known = name in TARGETS and group == 1
    if known:
        seen[name, kind] += 1
    if secure and name == UNAVAILABLE:
        return None
    if known and kind == 1:
        owner = name
        for target in TARGETS[name]:
            value = wire_name(target)
            records.append(wire_name(owner) + struct.pack("!HHIH", 5, 1, 60, len(value)) + value)
            owner = target
        records.append(wire_name(owner) + struct.pack("!HHIH", 1, 1, 60, 4) + socket.inet_aton(WEB))
    status = 0x8180 if known else 0x8183
    return packet[:2] + struct.pack("!HHHHH", status, 1, len(records), 0, 0) + question + b"".join(records)


class Lookup(BaseRequestHandler):
    def handle(self):
        packet, sock = self.request
        result = answer(packet, self.server.seen)
        if result:
            sock.sendto(result, self.client_address)


class SecureLookup(BaseHTTPRequestHandler):
    """Synthetic fixed POST endpoint for Chromium's non-templated DoH URL."""
    def do_POST(self):
        size = int(self.headers.get("Content-Length", "0"))
        if (self.path != "/dns-query" or self.headers.get_content_type() != "application/dns-message"
                or not 12 <= size <= 65535):
            return self.send_error(400)
        data = answer(self.rfile.read(size), self.server.seen, secure=True)
        if data is None:
            return self.send_error(503)
        self.send_response(200)
        self.send_header("Content-Type", "application/dns-message")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


class Document(BaseHTTPRequestHandler):
    def do_GET(self):
        name = self.headers.get("Host", "").split(":")[0]
        if name not in TARGETS or self.path != "/fixture":
            return self.send_error(404)
        self.server.seen[name] += 1
        data = b"<!doctype html><title>Ilha de teste</title><h1>Pronto</h1>"
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


def evaluate(tmp, package, control, secure):
    private_network(tmp)
    receipt = json.loads((package / "BUILD.json").read_bytes())
    engine = package / "runtime/chrome"
    need(sha256(engine) == receipt["engineHash"], "Unexpected browser executable")
    need((receipt["engine"] == "Chromium + Orla") != control, "Check --control and package")
    env = dict(os.environ, HOME=str(tmp), XDG_CONFIG_HOME=str(tmp / "config"),
               XDG_CACHE_HOME=str(tmp / "cache"), XDG_RUNTIME_DIR=str(tmp / "runtime"),
               DBUS_SESSION_BUS_ADDRESS="disabled:", ORLA_DNS_ROOT=str(tmp), ORLA_ENGINE=str(engine))
    (tmp / "runtime").mkdir(mode=0o700)
    with ExitStack() as stack:
        dns = stack.enter_context(UDPServer((DNS, 53), Lookup))
        web = stack.enter_context(ThreadingHTTPServer((WEB, 0), Document))
        servers = [dns, web]
        if secure:
            context = certificates(tmp, env, DNS)
            doh = stack.enter_context(TestTLS((DNS, 443), SecureLookup, context))
            servers.append(doh)
        (tmp / "input.json").write_text(json.dumps({"port": web.server_port, "cases": list(TARGETS),
                                                    "secure": secure}))
        for server in servers:
            server.seen = Counter()
            Thread(target=server.serve_forever, daemon=True).start()
            stack.callback(server.shutdown)
        subprocess.run(["setpriv", "--bounding-set=-all", "--inh-caps=-all", "--ambient-caps=-all",
                        "--", "node", "tests/dns-session.mjs"], check=True, cwd=ROOT, env=env, timeout=360)
    trace = json.loads((tmp / "netlog.json").read_bytes())
    types = {v: k for k, v in trace["constants"]["logEventTypes"].items()}
    counts = Counter(types.get(ev["type"]) for ev in trace["events"])
    # HostResolver::SquashErrorCode maps a blocked alias to ERR_NAME_NOT_RESOLVED
    # at the page. Require the original ERR_BLOCKED_BY_CLIENT (-20) for the
    # same host and job so ordinary lookup failures cannot pass the test.
    jobs = {}
    resolver = {name: [] for name in TARGETS}
    modes = {name: [] for name in TARGETS}
    for ev in trace["events"]:
        if types.get(ev["type"]) != "HOST_RESOLVER_MANAGER_JOB":
            continue
        params = ev.get("params", {})
        key = ev["source"]["id"]
        if ev["phase"] == 1:
            host = urlsplit(params.get("host", "")).hostname
            if host in TARGETS:
                jobs[key] = host
                modes[host].append(params["secure_dns_mode"])
        elif ev["phase"] == 2 and key in jobs:
            resolver[jobs.pop(key)].append(params.get("net_error", 0))
    need(not jobs, "Incomplete DNS jobs")
    probes = json.loads((tmp / "output.json").read_bytes())
    need([row["host"] for row in probes] == list(TARGETS), "Missing fixture")
    for row in probes:
        name = row["host"]
        row.update(aliases=len(TARGETS[name]), aQueries=(doh if secure else dns).seen[name, 1],
                   plainQueries=sum(n for (host, _), n in dns.seen.items() if host == name),
                   documents=web.seen[name], resolverCodes=resolver[name], resolverModes=modes[name])
        denied = not control and name in FILTERED
        if secure and name == UNAVAILABLE:
            expected = (set(resolver[name]) == {-800}  # ERR_DNS_MALFORMED_RESPONSE on HTTP 503
                        and row["documents"] == row["status"] == 0 and row["error"] == "net::ERR_NAME_NOT_RESOLVED")
        elif denied:
            expected = (set(resolver[name]) == {-20} and row["documents"] == row["status"] == 0
                        and row["error"] == "net::ERR_NAME_NOT_RESOLVED")
        else:
            expected = (set(resolver[name]) == {0} and row["documents"] == 1
                        and row["status"] == 200 and not row["error"])
        row["passed"] = (expected and row["aQueries"] > 0 and set(modes[name]) == ({2} if secure else {0})
                         and (not secure or row["plainQueries"] == 0))
        print(name, row, flush=True)
    n = counts["DNS_TRANSACTION"]
    record = {"ok": n > 0 and all(row["passed"] for row in probes), "control": control, "secure": secure,
              "date": datetime.now(timezone.utc).isoformat(), "dnsTransactions": n, "probes": probes,
              "engineHash": receipt["engineHash"], "receiptSHA256": sha256(package / "BUILD.json"),
              "sources": {name: sha256(ROOT / "tests" / name) for name in
                          ("dns-local.py", "dns-session.mjs", "localnet.py", "localtls.py", "netlog.py")},
              "mode": "Linux private network, no uplink or extension, " + ("strict DoH" if secure else "DoH off")}
    out = Path("artifacts") / (("doh" if secure else "dns") + ("-control" if control else "") + ".json")
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(record, indent=2) + "\n", encoding="utf8")
    need(record["ok"], "Unexpected DNS result")
    print("OK", len(probes), "local DNS cases,", n, "transaction events")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("package", type=Path)
    parser.add_argument("--control", action="store_true", help="Use the portable engine as a control")
    parser.add_argument("--secure", action="store_true", help="Use the private HTTPS resolver in strict mode")
    parser.add_argument("--private", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    need(sys.platform == "linux" and os.getuid() != 0, "Use a regular Linux user")
    if not args.private:
        return enter()
    with tempfile.TemporaryDirectory(prefix="orla-dns-") as folder:
        evaluate(Path(folder), args.package.resolve(), args.control, args.secure)
    return 0


if __name__ == "__main__":
    sys.exit(main())
