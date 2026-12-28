"""Build the engine/UI payload; signing is a separate offline operation."""
import argparse
import hashlib
import json
from pathlib import Path
import platform
import re
import tarfile
import tempfile


def permitted(relative):
    if not re.fullmatch(r"[A-Za-z0-9_./@() +~-]{1,220}", relative):
        return False
    parts = relative.split("/")
    for part in parts:
        if not part or part.rstrip(" .") != part or part.startswith(" "):
            return False
        if re.fullmatch(r"CON|AUX|NUL|PRN|COM[0-9]|LPT[0-9]", part.split(".")[0].strip(), re.I):
            return False
    return len(parts) <= 14


def files(folder):
    candidates = []
    for child in folder.iterdir():
        if child.name not in ("runtime", "extension", "docs", "licenses", "BUILD.json", "NOTICE.md", "README.md"):
            continue
        if child.is_symlink():
            raise ValueError("Linked runtime or component")
        for entry in child.rglob("*") if child.is_dir() else (child,):
            name = entry.relative_to(folder).as_posix()
            if name.startswith("extension/_metadata/") or name == "extension/_metadata":
                continue
            if entry.is_symlink() or not permitted(name) or not entry.resolve().is_relative_to(folder):
                raise ValueError(f"Invalid archive path {name}")
            if entry.is_dir():
                continue
            if not entry.is_file():
                raise ValueError("Not a regular file")
            candidates.append((name, entry))
    if len(candidates) > 12000 or len({n.lower() for n, _ in candidates}) != len(candidates):
        raise ValueError("File count or name collision")
    return sorted(candidates)


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").digest()


class ArchiveInput:
    """Hash the same bytes tarfile actually copied to the payload."""
    def __init__(self, source):
        self.source = source
        self.hash = hashlib.sha256()

    def read(self, size):
        block = self.source.read(size)
        self.hash.update(block)
        return block


def prepare(folder, build, output):
    folder, output = folder.resolve(), output.resolve()
    system = platform.system().lower()
    arch = {"amd64": "x86_64", "x86_64": "x86_64", "arm64": "aarch64", "aarch64": "aarch64"}.get(platform.machine().lower())
    if not arch or system not in ("linux", "windows"):
        raise ValueError("Use a supported native platform")
    if not 1 < build < 2**64 or output.is_relative_to(folder):
        raise ValueError("Choose a new build number and an output outside the application")
    if output.exists():
        raise FileExistsError("Release directory must be new")
    engine = "runtime/chrome.exe" if system == "windows" else "runtime/chrome"
    inputs = files(folder)
    if not {engine, "extension/manifest.json", "BUILD.json"}.issubset(n for n, _ in inputs):
        raise ValueError("Missing engine, extension or receipt")
    record = (folder / "BUILD.json").read_bytes()
    receipt = json.loads(record)
    extension = receipt.get("extensionFiles")
    actual = {name.removeprefix("extension/") for name, _ in inputs if name.startswith("extension/")}
    if not isinstance(extension, dict) or set(extension) != actual:
        raise ValueError("Extension inventory changed")
    if extension.get("manifest.json") != receipt.get("manifestHash"):
        raise ValueError("Manifest mismatch in receipt")
    expected = {"extension/" + name: value for name, value in extension.items()}
    runtime = receipt.get("runtimeFiles")
    actual_runtime = {name.removeprefix("runtime/") for name, _ in inputs if name.startswith("runtime/")}
    if not isinstance(runtime, dict) or set(runtime) != actual_runtime:
        raise ValueError("Runtime inventory changed")
    if runtime[engine.removeprefix("runtime/")] != receipt["engineHash"]:
        raise ValueError("Engine mismatch in receipt")
    expected.update({"runtime/" + name: value for name, value in runtime.items()})
    expected["BUILD.json"] = hashlib.sha256(record).hexdigest()
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent, prefix=".orla-") as work:
        temp = Path(work)
        target = temp / f"orla-{build}.tar.gz"
        tree = hashlib.sha256()
        total = 0
        with tarfile.open(target, "w:gz", format=tarfile.PAX_FORMAT, compresslevel=3) as archive:
            for name, path in inputs:
                st = path.stat()
                total += st.st_size
                if total > 3 * 1024**3:
                    raise ValueError("Payload too large")
                executable = int(system != "windows" and st.st_mode & 0o111 != 0)
                if name == "runtime/chrome" and not executable:
                    raise ValueError("Missing executable bit")
                info = tarfile.TarInfo(name)
                info.size = st.st_size
                info.mode = 0o755 if executable else 0o644
                with path.open("rb") as data:
                    source = ArchiveInput(data)
                    archive.addfile(info, source)
                checksum = source.hash.digest()
                if name in expected and expected[name] != checksum.hex():
                    raise ValueError(f"Modified {name}")
                tree.update(name.encode("ascii") + bytes([0, executable]))
                tree.update(info.size.to_bytes(8, "little"))
                tree.update(checksum)
        if not 0 < target.stat().st_size <= 1024**3:
            raise ValueError("Compressed package too large")
        manifest = {
            "format": 1,
            "product": "orla",
            "build": build,
            "os": system,
            "arch": arch,
            "size": target.stat().st_size,
            "sha256": digest(target).hex(),
            "tree_sha256": tree.hexdigest(),
        }
        data = json.dumps(manifest, separators=(",", ":")).encode("ascii")
        (temp / "manifest.json").write_bytes(data)
        # Move the two files only. The signing key never enters this script.
        output.mkdir()
        for item in (target, temp / "manifest.json"):
            item.replace(output / item.name)
    return manifest


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--app", type=Path, required=True)
    p.add_argument("--build", type=int, required=True)
    p.add_argument("--out", type=Path, required=True)
    args = p.parse_args()
    print(json.dumps(prepare(args.app, args.build, args.out), indent=2))
