"""Rebuild the uBlock component with only the redistributable source files."""
from pathlib import Path
import hashlib
import json
import os
import runpy
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

root = Path(__file__).resolve().parents[1]
reference = runpy.run_path(str(root / "scripts/distribute.py"))["reference_files"]


def inventory(windows):
    return {key.removeprefix("licenses/ublock/"): value
            for key, value in reference(windows).items() if key.startswith("licenses/ublock/")}


def main():
    files = inventory(True)
    assert files and files == inventory(False)
    assert "extensions/ublock/LICENSE.txt" in files
    assert "extensions/ublock/README.md" in files
    with TemporaryDirectory(prefix="orla-ubo-pkg-") as tmp:
        work = Path(tmp).resolve()
        for rel, expected in files.items():
            target = work / rel
            assert target.resolve().is_relative_to(work)
            target.parent.mkdir(exist_ok=True, parents=True)
            shutil.copyfile(root / rel, target)
            assert digest(target) == expected
        cmd = [sys.executable, "scripts/prepare-ublock.py", "dist/ublock"]
        subprocess.run(cmd, cwd=work, check=True)
        subprocess.run([*cmd, "--check"], cwd=work, check=True)
        product = work / "dist/ublock"
        assert not list(product.rglob("*.zip"))
        assert not list(product.rglob("*.py"))
        manifest = json.loads((product / "manifest.json").read_bytes())
        host = json.loads((work / "extensions/identity.json").read_bytes())
        assert manifest["externally_connectable"] == {"ids": [host["id"]]}
        assert manifest["incognito"] == "split" and manifest["manifest_version"] == 2
        for name in ("prepare-private.js", "prepare-private.html"):
            assert (product / name).read_bytes() == (root / "extensions" / name).read_bytes()
            assert name not in manifest["web_accessible_resources"]
        if os.environ.get("ORLA_UBLOCK"):
            sample = Path(os.environ["ORLA_UBLOCK"]).resolve(strict=True)
            assert tree(sample) == tree(product)
        # A modified file in a scratch build must fail verification unchanged.
        start = product / "js/start.js"
        marker = start.read_bytes() + b"\n// verification fixture\n"
        start.write_bytes(marker)
        mismatch = subprocess.run([*cmd, "--check"], cwd=work, capture_output=True)
        assert mismatch.returncode != 0 and b"Unexpected uBO file js/start.js" in mismatch.stderr
        assert start.read_bytes() == marker
        print("OK: packaged sources, identity, isolated loader and mismatch detection")


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def tree(folder):
    return {p.relative_to(folder).as_posix(): digest(p)
            for p in folder.rglob("*") if p.is_file()}


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without Python optimization")
    main()
