"""Check a trusted local source ZIP and reproduce the UI without a pre-existing build tree."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from distribute import source_files, sha256


def unpack(archive, dest):
    # Only run files that were already present and identical in this worktree.
    wanted = {"Orla/" + p.relative_to(ROOT).as_posix(): p for p in source_files()}
    if len(wanted) < 10:
        raise ValueError("Source manifest is empty or incomplete")
    records = {}
    with ZipFile(archive) as source:
        for item in source.infolist():
            rel = PurePosixPath(item.filename)
            if (item.filename not in wanted or item.filename in records or
                    item.is_dir() or stat.S_ISLNK(item.external_attr >> 16) or
                    rel.as_posix() != item.filename or ".." in rel.parts):
                raise ValueError("Unexpected source file: " + item.filename)
            expected = wanted[item.filename]
            if item.file_size != expected.stat().st_size or not expected.resolve().is_relative_to(ROOT):
                raise ValueError("Unexpected source size or location")
            with source.open(item) as stream:
                block = stream.read()
            if hashlib.sha256(block).hexdigest() != sha256(expected):
                raise ValueError("The source ZIP does not represent this checkout: " + item.filename)
            target = dest.joinpath(*rel.parts)
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("xb") as stream:
                stream.write(block)
            if rel.suffix == ".sh":
                if not item.external_attr >> 16 & 0o111:
                    raise ValueError("Shell script is not executable")
                target.chmod(0o755)
            records[item.filename] = hashlib.sha256(block).hexdigest()
    if wanted.keys() != records.keys():
        raise ValueError("Missing files in source archive")
    return records


def check(archive, package, offline, compare_target, require_identical):
    received = json.loads((package / "BUILD.json").read_text(encoding="utf8"))
    cache = ROOT / ".cache"
    cache.mkdir(exist_ok=True)
    result = {"platform": sys.platform, "started": datetime.now(timezone.utc).isoformat(),
              "archive": archive.name, "sha256": sha256(archive), "offline": offline,
              "binaryReference": "target/release" if compare_target else "BUILD.json"}
    with tempfile.TemporaryDirectory(dir=cache, prefix="clean-") as temp:
        root = Path(temp) / "Orla"
        entries = unpack(archive, Path(temp))
        result["files"] = len(entries)
        print("OK", len(entries), "identical source files", flush=True)
        env = dict(os.environ, CARGO_BUILD_JOBS="2", CARGO_TARGET_DIR=str(root / "target"))
        for name in ("ORLA_BUILD", "ORLA_RELEASE_KEY", "ORLA_RELEASE_URL", "ORLA_EXTENSION", "ORLA_ENGINE",
                     "ORLA_TEST_SAKURA", "ORLA_TEST_DISTRIBUTION", "NODE_PATH"):
            env.pop(name, None)
        if offline:
            env.update(CARGO_NET_OFFLINE="true", npm_config_offline="true")
        npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
        if not npm:
            raise FileNotFoundError("npm")
        cmd = [[npm, "ci", "--no-fund", "--no-audit"], [npm, "run", "check"], [npm, "test"],
               ["cargo", "test", "--locked", "--release"], [npm, "run", "build"]]
        for args in cmd:
            proc = subprocess.run(args, cwd=root, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            if proc.returncode:
                print(proc.stdout.decode("utf8", "replace")[-3000:], file=sys.stderr)
                raise RuntimeError("Clean build failed at " + " ".join(args[1:]))
            print("OK", Path(args[0]).name, *args[1:], flush=True)
        assets = {p.relative_to(root / "dist").as_posix(): sha256(p)
                  for p in (root / "dist").rglob("*") if p.is_file()}
        if not assets or assets != received["extensionFiles"]:
            diff = sorted(k for k in assets.keys() | received["extensionFiles"].keys()
                          if assets.get(k) != received["extensionFiles"].get(k))
            raise ValueError("Different extension files: " + ", ".join(diff))
        result["extensionFiles"] = assets
        result["binaries"] = {}
        for binary, field in (("Orla", "exeHash"), ("orla-muse", "museHash"), ("orla-update", "updaterHash")):
            name = binary + (".exe" if os.name == "nt" else "")
            rebuilt = root / "target" / "release" / name
            if not rebuilt.is_file() or not rebuilt.stat().st_size:
                raise RuntimeError("Missing executable: " + name)
            expected = sha256(ROOT / "target/release" / name) if compare_target else received[field]
            actual = sha256(rebuilt)
            result["binaries"][name] = {"sha256": actual, "expected": expected, "identical": actual == expected}
            if compare_target and actual != expected:
                a, b = (ROOT / "target/release" / name).read_bytes(), rebuilt.read_bytes()
                print(name, "different bytes", sum(i != j for i, j in zip(a, b)) + abs(len(a) - len(b)),
                      "sizes", len(a), len(b), flush=True)
        if sha256(archive) != result["sha256"]:
            raise ValueError("Archive changed during rebuild")
        result["tools"] = {tool: subprocess.check_output([tool, "--version"], text=True).strip()
                           for tool in ("node", "rustc", "cargo")}
        print("OK", len(assets), "extension files;", result["binaries"], flush=True)
    identical = all(r["identical"] for r in result["binaries"].values())
    result.update(ok=identical or not require_identical, identicalBinaries=identical,
                  finished=datetime.now(timezone.utc).isoformat())
    out = ROOT / "artifacts/source-rebuild.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")
    if not result["ok"]:
        raise RuntimeError("Rebuilt executable hashes differ")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive", type=Path, default=ROOT / "release/Orla-fontes.zip")
    parser.add_argument("--package", type=Path, default=ROOT / "release/Orla")
    parser.add_argument("--offline", action="store_true", help="Reuse locally cached dependency archives only")
    parser.add_argument("--compare-target", action="store_true", help="Compare Rust executables before packaging")
    parser.add_argument("--require-identical", action="store_true", help="Fail on any native binary difference")
    args = parser.parse_args()
    check(args.archive.resolve(), args.package.resolve(), args.offline, args.compare_target, args.require_identical)
