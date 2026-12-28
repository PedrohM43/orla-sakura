"""Verify upgrades and mixed content in a disposable Linux namespace."""
import argparse
from collections import Counter
from datetime import datetime, timezone
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from threading import Thread

from localnet import WEB, enter, need, private_network
from localtls import TestTLS, certificates
from netlog import inventory, sha256

ROOT = Path(__file__).resolve().parents[1]
HOME_PAGE = "inicio.orla.test"
TARGET = "destino.orla.test"
HINTS = ("Sec-CH-UA-Platform-Version", "Sec-CH-UA-Arch", "Sec-CH-Device-Memory",
         "Sec-CH-UA-Model", "Sec-CH-UA-Bitness", "Sec-CH-UA-Full-Version-List")
STAGES = ("standard", "strict", "aggressive", "restored")
PROBES = ["/hints/" + mode + "/" + phase for mode in STAGES for phase in ("page", "fetch")]


class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        host = self.headers.get("Host", "").split(":")[0]
        if host not in (HOME_PAGE, TARGET, "errado.orla.test", "sem-tls.orla.test"):
            return self.send_error(404)
        if self.path in PROBES and host == HOME_PAGE and self.server.server_port == 443:
            # Record presence only. Do not retain the browser's header values.
            self.server.probes.setdefault(self.path, []).append(
                [header for header in HINTS if header in self.headers])
        elif self.path not in ("/start", "/upgrade", "/ok.js", "/mixed.js", "/wrong", "/fallback"):
            return self.send_error(404)
        else:
            self.server.seen[self.path] += 1
        is_script = self.path.endswith(".js")
        if self.path == "/start":
            body = ('<!doctype html><title>Orla local</title><body>'
                    '<script src="https://inicio.orla.test/ok.js"></script>'
                    '<script src="http://inicio.orla.test/mixed.js"></script>'
                    '<a href="http://destino.orla.test/upgrade">Continuar</a></body>')
        elif self.path == "/upgrade":
            body = ('<!doctype html><title>Destino</title>'
                    '<a href="http://sem-tls.orla.test/fallback">Outro site</a>')
        elif is_script:
            body = "window.clean=true;" if self.path == "/ok.js" else "window.mixed=true;"
        else:
            body = "<!doctype html><title>Destino</title><h1>Pronto</h1>"
        data = body.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/javascript" if is_script else "text/html;charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        if host == HOME_PAGE and self.server.server_port == 443:
            self.send_header("Accept-CH", ", ".join(HINTS))
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


def evaluate(tmp, package):
    private_network(tmp)
    engine = package / "runtime/chrome"
    before = inventory(package)
    (tmp / "runtime").mkdir(mode=0o700)
    env = dict(os.environ, HOME=str(tmp), XDG_CONFIG_HOME=str(tmp / "config"),
               XDG_CACHE_HOME=str(tmp / "cache"), XDG_DATA_HOME=str(tmp / "data"),
               XDG_RUNTIME_DIR=str(tmp / "runtime"), DBUS_SESSION_BUS_ADDRESS="disabled:",
               ORLA_HTTPS_ROOT=str(tmp), ORLA_ENGINE=str(engine), ORLA_EXTENSION=str(package / "extension"))
    context = certificates(tmp, env, HOME_PAGE, TARGET)
    attempts = Counter()

    def remember_server_name(_sock, hostname, _ctx):
        if hostname == "sem-tls.orla.test":
            attempts["upgrade"] += 1

    context.set_servername_callback(remember_server_name)
    with ThreadingHTTPServer((WEB, 80), Fixture) as http, TestTLS((WEB, 443), Fixture, context) as https:
        for server in (http, https):
            server.seen = Counter()
            server.probes = {}
            Thread(target=server.serve_forever, daemon=True).start()
        try:
            # Prove in advance that the unencrypted endpoint accepts requests.
            probe = HTTPConnection(WEB, 80, timeout=3)
            probe.request("GET", "/mixed.js", headers={"Host": HOME_PAGE})
            need(probe.getresponse().status == 200 and http.seen["/mixed.js"] == 1, "No HTTP control")
            probe.close()
            http.seen.clear()
            subprocess.run(["setpriv", "--bounding-set=-all", "--inh-caps=-all", "--ambient-caps=-all",
                            "--", "node", "tests/https-session.mjs"], env=env, check=True, timeout=360)
        finally:
            for server in (http, https):
                server.shutdown()
    seen = json.loads((tmp / "results.json").read_bytes())
    hints = https.probes
    complete = list(hints) == PROBES and all(len(rows) == 1 for rows in hints.values())
    filtered = complete and all(
        hints[f"/hints/standard/{phase}"][0] and
        hints[f"/hints/standard/{phase}"] == hints[f"/hints/restored/{phase}"] and
        hints[f"/hints/strict/{phase}"] == hints[f"/hints/aggressive/{phase}"] == [[]]
        for phase in ("page", "fetch"))
    result = {"date": datetime.now(timezone.utc).isoformat(), "mode": "Private Linux namespace, temporary NSS, reserved local sites, standard profile with temporary strict and aggressive trials",
              "clientHints": hints, "clientHintsFiltered": filtered,
              "httpControl": True, "failedUpgradeAttempts": attempts["upgrade"], "http": dict(http.seen), "https": dict(https.seen), **seen,
              "engineHash": before["engineHash"], "receiptSHA256": sha256(package / "BUILD.json"),
              "flagsHash": before["flagsHash"], "preferencesHash": before["preferencesHash"],
              "localStateHash": before["localStateHash"],
              "sources": {name: sha256(ROOT / "tests" / name) for name in
                          ("https-local.py", "https-session.mjs", "localnet.py", "browser.mjs", "netlog.py", "until.mjs", "localtls.py")}}
    result["ok"] = (not http.seen and filtered and https.seen == {"/start": 1, "/ok.js": 1, "/upgrade": 1}
                    and seen["trustedDocument"] and seen["secureScript"] and seen["mixedBlocked"]
                    and seen["upgraded"] and seen["unmatchedCertificateRejected"] and attempts["upgrade"] > 0
                    and seen["fallbackBlocked"] and seen["warningBeforeFallback"] and seen["warningEvents"] == 1
                    and seen["proceedEvents"] == 0 and inventory(package) == before)
    output = Path("artifacts/https.json")
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")
    print({k: v for k, v in result.items() if k != "sources" and not k.endswith(("Hash", "SHA256"))})
    need(result["ok"], "Unexpected HTTPS or mixed content behavior")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("package", type=Path)
    parser.add_argument("--private", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    need(sys.platform == "linux" and os.getuid() != 0, "Use a regular Linux user")
    if not args.private:
        sys.exit(enter())
    with tempfile.TemporaryDirectory(prefix="orla-https-") as folder:
        evaluate(Path(folder), args.package.resolve())
