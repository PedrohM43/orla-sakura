"""Summarize a disposable NetLog without saving cookies, user URLs or raw traces."""
from datetime import datetime, timezone
import hashlib
import ipaddress
import json
import os
from pathlib import Path
from urllib.parse import urlsplit


def seconds():
    n = int(os.environ.get("ORLA_AUDIT_SECONDS", "60"))
    if not 10 <= n <= 21600:
        raise ValueError("ORLA_AUDIT_SECONDS must be 10..21600")
    return n


def sha256(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream,"sha256").hexdigest()


def loopback(value):
    try:
        name = urlsplit("//" + value).hostname
        if name == "localhost":
            return True
        return ipaddress.ip_address(name or "").is_loopback
    except (ValueError, TypeError):
        return False


def observed_network(log):
    raw = json.loads(log.read_text(encoding="utf-8"))
    types = {v: k for k, v in raw["constants"]["logEventTypes"].items()}
    urls, hosts, tcp, udp = set(), set(), set(), set()
    counts = {}
    for event in raw["events"]:
        params = event.get("params", {})
        kind = types.get(event["type"], "")
        item = params.get("url", "")
        if isinstance(item,str) and item.startswith(("http://", "https://", "ws://", "wss://")):
            url = urlsplit(item)
            # Origin only. Never publish params, tokens, or path segments.
            urls.add(url.scheme + "://" + str(url.hostname))
        if "HOST_RESOLVER" in kind and params.get("host"):
            hosts.add(str(params["host"]))
        if kind in ("TCP_CONNECT_ATTEMPT", "UDP_CONNECT", "QUIC_SESSION", "HTTP_TRANSACTION_SEND_REQUEST_HEADERS",
                    "DNS_TRANSACTION", "SOCKET_BYTES_SENT", "UDP_BYTES_SENT"):
            counts[kind] = counts.get(kind, 0) + 1
        address = params.get("address", "")
        if address and not loopback(address):
            if kind == "TCP_CONNECT_ATTEMPT":
                tcp.add(address)
            if kind == "UDP_CONNECT":
                udp.add(address)
    if not raw["events"]:
        raise ValueError("Empty NetLog")
    return dict(urls=sorted(urls), hosts=sorted(hosts), externalTCP=sorted(tcp),
                externalUDP=sorted(udp), counts=counts, events=len(raw["events"]))


def inventory(root):
    receipt = json.loads((root/"BUILD.json").read_text(encoding="utf8"))
    suffix = ".exe" if os.name == "nt" else ""
    binary = root / "runtime" / ("chrome" + suffix)
    extension = root / "extension"
    assets = {f.relative_to(extension).as_posix():sha256(f) for f in extension.rglob("*")
              if f.is_file() and "_metadata" not in f.relative_to(extension).parts}
    runtime = {}
    if receipt.get("runtimeFiles"):
        for p in (root / "runtime").rglob("*"):
            if p.is_symlink():
                raise ValueError("Unexpected linked runtime file")
            if p.is_file():
                runtime[p.relative_to(root / "runtime").as_posix()] = sha256(p)
        if runtime != receipt["runtimeFiles"]:
            raise ValueError("Runtime files differ from the package receipt")
    engine_hash = runtime[binary.name] if runtime else sha256(binary)
    if assets != receipt.get("extensionFiles") or engine_hash != receipt.get("engineHash"):
        raise ValueError("Installed assets differ from the package receipt")
    return dict(engine=receipt["engine"],
                  runtimeInventoryHash=hashlib.sha256(json.dumps(runtime,sort_keys=True,separators=(",",":")).encode()).hexdigest() if runtime else None,
                  runtimeCount=len(runtime),
                  engineHash=engine_hash, workerHash=assets["worker.js"],
                  appHash=assets["app.js"], manifestHash=assets["manifest.json"],
                  extensionFiles=assets, flagsHash=sha256(Path("core/flags.json")),
                  localStateHash=sha256(Path("core/local-state.json")),
                  preferencesHash=sha256(Path("core/preferences.json")))


def summarize(log, platform, title, root, duration, before):
    after = inventory(root)
    if after != before:
        raise ValueError("The inventory or preferences changed during the audit")
    report = dict(seconds=duration, unchangedInventory=True, mode=platform+" GUI, clean profile and launcher preferences, idle new tab, no DevTools",
                  date=datetime.now(timezone.utc).isoformat(), pages=[title],
                  **after, **observed_network(log))
    name = "network-gui" + (f"-{duration}s" if duration != 60 else "") + ".json"
    (Path("artifacts")/name).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print({k:v for k,v in report.items() if k!="extensionFiles"},flush=True)
    return report
