"""Run an offline comparison against a pinned, user-supplied uBO Lite archive.

Only block/allow JSON is read. No code, markup or other archive resources are
extracted, installed or executed. All profiles and the data-only test extension
are disposable. No network request or name resolution is needed.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import hashlib
import json
import subprocess
import zipfile

RELEASE = "2026.1228.1533"
DIGEST = "df2da56b58a3322df722771caad81fdf334a482f44254f9f010956d978a7daf0"
LISTS = {"ublock-filters", "easylist", "easyprivacy", "pgl", "ublock-badware", "urlhaus-full", "spa-1"}


def fixture(archive, dest):
    if archive.stat().st_size != 9453568 or hashlib.sha256(archive.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Confira o ZIP oficial da edição Chromium " + RELEASE)
    rulesets = []
    with zipfile.ZipFile(archive) as original:
        source = json.loads(original.read("manifest.json"))
        for entry in source["declarative_net_request"]["rule_resources"]:
            name = entry["id"]
            if name not in LISTS:
                continue
            rule_data = json.loads(original.read(entry["path"].lstrip("/")))
            rules = [r for r in rule_data if r["action"]["type"] in ("allow", "block")]
            file = name + ".json"
            (dest / file).write_text(json.dumps(rules, separators=(",", ":")), encoding="utf-8")
            rulesets.append({"id": name, "enabled": True, "path": file})
    if {r["id"] for r in rulesets} != LISTS:
        raise ValueError("Conjuntos de referência incompletos.")
    manifest = {"name": "Amostra local de regras de rede", "version": "1.0",
                "manifest_version": 3, "chrome_url_overrides": {"newtab": "test.html"},
                "permissions": ["declarativeNetRequest", "declarativeNetRequestFeedback"],
                "declarative_net_request": {"rule_resources": rulesets}}
    (dest / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    (dest / "test.html").write_text("<!doctype html><title>Local</title>", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path, help="uBOLite_" + RELEASE + ".chromium.zip")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="orla-static-ref-") as tmp:
        fixture(args.archive, Path(tmp))
        subprocess.run(["node", "tests/shield-compare.mjs", tmp, RELEASE, DIGEST], check=True)
