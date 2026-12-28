"""Exercise the built-in page deterministically, even if Orla usually replaces it."""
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

ROOT = Path(__file__).resolve().parents[1]


def run(home, package):
    private_network(home)
    receipt = package / "BUILD.json"
    before = sha256(receipt)
    need(json.loads(receipt.read_bytes())["engine"] == "Chromium + Orla", "Use the compiled browser")
    initial = inventory(package)
    (home / "runtime").mkdir(mode=0o700)
    env = dict(os.environ, HOME=str(home), XDG_CONFIG_HOME=str(home / "config"),
               XDG_CACHE_HOME=str(home / "cache"), XDG_DATA_HOME=str(home / "data"),
               XDG_RUNTIME_DIR=str(home / "runtime"), DBUS_SESSION_BUS_ADDRESS="disabled:",
               ORLA_ENGINE=str(package / "runtime/chrome"), ORLA_EXTENSION=str(package / "extension"))
    subprocess.run(["setpriv", "--bounding-set=-all", "--inh-caps=-all", "--ambient-caps=-all",
                    "--", "node", "tests/newtab-session.mjs"], env=env, check=True, timeout=300)
    log = home / "trace.json"
    stats = observed_network(log)
    # Only record counts and whether two known service paths occurred. No raw
    # NetLog, credentials, query strings or site histories leave this namespace.
    events = json.loads(log.read_bytes())["events"]
    paths = {urlsplit(link).path for e in events if isinstance(link := e.get("params", {}).get("url"), str)
             and link.startswith("https://www.google.com/")}
    attempts = sum(len(stats[k]) for k in ("externalTCP", "externalUDP"))
    unchanged = inventory(package) == initial and before == sha256(receipt)
    result = dict(events=stats["events"], webOrigins=len(stats["urls"]), hosts=len(stats["hosts"]),
                  destinations=attempts, counts=stats["counts"], googleBar="/async/newtab_ogb" in paths,
                  logo="/async/ddljson" in paths, builtinTab=True, extensionLoaded=False, idleSeconds=20)
    ok = unchanged and not (attempts or stats["counts"] or stats["urls"] or stats["hosts"])
    print("Built-in new tab", result, flush=True)
    result.update(ok=ok, date=datetime.now(timezone.utc).isoformat(), receiptSHA256=before,
                  engineHash=initial["engineHash"], unchangedInventory=unchanged,
                  flagsHash=initial["flagsHash"], preferencesHash=initial["preferencesHash"],
                  localStateHash=initial["localStateHash"],
                  sources={f: sha256(ROOT / "tests" / f) for f in
                           ("newtab-local.py", "newtab-session.mjs", "localnet.py", "browser.mjs", "netlog.py")})
    target = Path("artifacts/newtab.json")
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")
    need(ok, "The built-in new tab tried to use the network")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("package", type=Path)
    parser.add_argument("--private", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    need(sys.platform == "linux" and os.getuid() != 0, "Use an ordinary Linux user")
    if not args.private:
        sys.exit(enter())
    with tempfile.TemporaryDirectory(prefix="orla-native-tab-") as home:
        run(Path(home), args.package.resolve())
