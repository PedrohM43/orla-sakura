"""Restore the fixed en-pt model if binary assets were omitted from a checkout."""
import hashlib
import gzip
import json
from pathlib import Path
from urllib.request import urlopen

BASE=Path(__file__).resolve().parents[1]/"extensions/model"
for name,entry in json.loads((BASE/"en-pt.json").read_text()).items():
    if name not in {"model.gz","lexicalShortlist.gz","vocab.gz"}:
        raise ValueError("Unknown model asset")
    dest=BASE/name
    if dest.is_file():
        raw=dest.read_bytes()
    else:
        if not entry["url"].startswith("https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/"):
            raise ValueError("Bad model origin")
        with urlopen(entry["url"],timeout=180) as r:
            raw=r.read(32*1024*1024)
    if hashlib.sha256(raw).hexdigest()!=entry["sha256"]:
        raise ValueError("Invalid archive hash for "+name)
    unpacked=gzip.decompress(raw)
    if len(unpacked)!=entry["size"] or hashlib.sha256(unpacked).hexdigest()!=entry["rawSha256"]:
        raise ValueError("Invalid model data")
    if not dest.exists():
        dest.write_bytes(raw)
    print(name, "OK")
