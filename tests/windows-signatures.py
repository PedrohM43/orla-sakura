"""Verify a self-signed Dev pair offline, with no execution or change to Windows trust."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from orla_signing import DEV_INSTALLER, DEV_SUMS, DEV_ZIP, PROGRAMS, SUBJECT, sha256, verify_pe


def require(ok, message):
    if not ok:
        raise ValueError(message)


def check_pair(directory, fingerprint, base=None):
    require(re.fullmatch("[0-9A-Fa-f]{64}", fingerprint), "Use the certificate SHA-256 fingerprint")
    raw = (directory / DEV_SUMS).read_text("ascii").splitlines()
    require(len(raw) == 2, "Expected one checksum for each package")
    for name in (DEV_ZIP, DEV_INSTALLER):
        require(sha256(directory / name) + "  " + name in raw, f"Checksum mismatch for {name}")
    verify_pe(directory / DEV_INSTALLER, fingerprint)
    with zipfile.ZipFile(directory / DEV_ZIP) as package, TemporaryDirectory() as tmp:
        names = package.namelist()
        require(len(set(n.casefold() for n in names)) == len(names), "Duplicate ZIP member")
        receipt = json.loads(package.read("Orla/BUILD.json"))
        meta = receipt["developmentSigning"]
        require(meta["subject"] == SUBJECT and meta["certificateSHA256"].lower() == fingerprint.lower()
                and meta["files"] == list(PROGRAMS), "Unexpected signing inventory")
        for name, field in PROGRAMS.items():
            entry = package.getinfo("Orla/" + name)
            require(entry.file_size <= 64 * 1024 * 1024, "Unexpected executable size")
            # Only the fixed five program names can be written to the temporary folder.
            file = Path(tmp) / Path(name).name
            file.write_bytes(package.read(entry))
            expected = receipt[field] if field else receipt["panelFiles"][file.name]
            require(sha256(file) == expected, f"Stale build hash for {file.name}")
            verify_pe(file, fingerprint)
        if base:
            with zipfile.ZipFile(base) as original:
                require(names == original.namelist(), "Original and Dev ZIP members differ")
                changed = {"Orla/" + path for path in PROGRAMS} | {"Orla/BUILD.json"}
                for name in names:
                    with original.open(name) as a, package.open(name) as b:
                        same = hashlib.file_digest(a, "sha256").digest() == hashlib.file_digest(b, "sha256").digest()
                    require(same == (name not in changed), f"Unexpected change or omission in {name}")
                print(f"OK {len(names) - len(changed)} original files preserved, {len(changed)} expected changes")
    print("OK Dev packages · certificate pinned for testing only")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--dev-certificate", required=True)
    parser.add_argument("--original", type=Path, help="Also compare all files against the original portable ZIP")
    args = parser.parse_args()
    check_pair(args.folder, args.dev_certificate, args.original)
