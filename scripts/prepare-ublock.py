"""Build the separate, GPL-licensed Orla adaptation of uBlock Origin."""
import base64
from pathlib import Path
import hashlib
import json
import re
import sys
import zipfile

root = Path(__file__).resolve().parents[1]
upstream = root / "extensions" / "ublock"
bundle = upstream / "uBlock0_1.78.2.chromium.zip"
source = upstream / "uBlock-1.78.2-source.zip"
identity = json.loads((upstream / "identity.json").read_bytes())
host_id = json.loads((root / "extensions" / "identity.json").read_bytes())["id"]


def check(path, expected):
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError(f"Unexpected digest for {path.name}")


def generate():
    public = base64.b64decode(identity["key"], validate=True)
    chars = hashlib.sha256(public).hexdigest()[:32]
    if identity["id"] != "".join(chr(97 + int(c, 16)) for c in chars):
        raise ValueError("uBO key and component ID differ")
    host_manifest = root / "extensions" / "manifest.json"
    if host_manifest.exists() and json.loads(host_manifest.read_bytes()).get("externally_connectable") != {"ids": [identity["id"]]}:
        raise ValueError("Unexpected Orla connection policy")
    check(bundle, "2473a5c2dea1258df5e509a0ae952d605c970ceaa22170e9e6e3e01fd97a8863")
    check(source, "cf33adf4c5a39eeca1706388498a70bfd4e81718409e1edad53a260d8b073585")
    files = {}
    with zipfile.ZipFile(bundle) as package:
        for item in package.infolist():
            if item.is_dir():
                continue
            name = item.filename.removeprefix("uBlock0.chromium/")
            if not re.fullmatch(r"[a-zA-Z0-9._/-]+", name) or any(
                k in ("", ".", "..", "_metadata") for k in name.split("/")
            ) or name in files:
                raise ValueError(name)
            files[name] = package.read(item)
    manifest = json.loads(files["manifest.json"])
    if manifest["version"] != identity["version"] or manifest["incognito"] != "split" or len(files) != 669:
        raise ValueError("Unexpected uBlock Origin release")
    manifest.update({
        "name": "uBlock Origin · Orla",
        "key": identity["key"],
        "externally_connectable": {"ids": [host_id]},
    })
    files["manifest.json"] = json.dumps(manifest, ensure_ascii=False, indent=2).encode() + b"\n"
    for file in ("prepare-private.js", "prepare-private.html"):
        files[file] = (root / "extensions" / file).read_bytes()
    files["js/orla-bridge.js"] = (upstream / "bridge.js").read_bytes().replace(b"__ORLA_ID__", host_id.encode())
    marker = b"</body>"
    if files["background.html"].count(marker) != 1:
        raise ValueError("Unexpected background page")
    files["background.html"] = files["background.html"].replace(
        marker, b'<!-- Orla modification 2026-12-29 -->\n<script type="module" src="js/orla-bridge.js"></script>\n' + marker
    )
    api = "js/vapi-background.js"
    files[api] += b"\n" + (upstream / "private-storage.js").read_bytes() + b"\n"
    cache = "js/cachestorage.js"
    original = b"const extensionStorage = webext.storage.local;"
    if files[cache].count(original) != 1:
        raise ValueError("Unexpected uBO cache interface")
    files[cache] = files[cache].replace(
        original,
        b"// Orla modification 2026-12-29: isolate private filter cache writes.\n"
        b"const extensionStorage = chrome.extension.inIncognitoContext ? vAPI.storage : webext.storage.local;",
    )
    # Keep uBO's normal managed settings read and list initialization. On the
    # bundled Chromium, runtime.reload() changes a command-line install to a
    # developer unpacked install, which is disabled by default. Only remove
    # the upstream first-install workaround, never the user's restore action.
    start = "js/start.js"
    restart = (
        b"        // https://github.com/uBlockOrigin/uBlock-issues/issues/1547\n"
        b"        if ( lastVersionInt === 0 && vAPI.webextFlavor.soup.has('chromium') ) {\n"
        b"            vAPI.app.restart();\n"
        b"            return;\n"
        b"        }"
    )
    if files[start].count(restart) != 1:
        raise ValueError("Unexpected uBO first-run initialization")
    files[start] = files[start].replace(
        restart,
        b"        // Orla modification 2026-12-30: continue loading filters in this\n"
        b"        // instance on first install. A runtime reload loses the loader type.",
    )
    return files


def prepare(target, verify_only=False):
    target = Path(target).absolute()
    if target.name != "ublock" or target.resolve() != target or target == upstream:
        raise ValueError("Use a dedicated ublock build folder")
    files = generate()
    if not verify_only:
        target.mkdir(exist_ok=True, parents=True)
    for entry in target.rglob("*"):
        if entry.is_symlink() or entry.resolve() != entry:
            raise ValueError("Linked path in output")
        if entry.is_file() and entry.relative_to(target).as_posix() not in files:
            raise ValueError(f"Unexpected build file {entry.name}")
    for name, data in files.items():
        path = target / name
        if verify_only:
            if not path.is_file() or path.read_bytes() != data:
                raise ValueError(f"Unexpected uBO file {name}")
            continue
        path.parent.mkdir(exist_ok=True, parents=True)
        if path.exists() and path.read_bytes() == data:
            continue
        path.write_bytes(data)
    if not all((target / name).read_bytes() == data for name, data in files.items()):
        raise ValueError("Incomplete uBlock Origin component")
    print(f"uBlock Origin {identity['version']}: {len(files)} files verified")


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3) or (len(sys.argv) == 3 and sys.argv[2] != "--check"):
        raise SystemExit("Usage: prepare-ublock.py path/to/ublock [--check]")
    prepare(sys.argv[1], len(sys.argv) == 3)
