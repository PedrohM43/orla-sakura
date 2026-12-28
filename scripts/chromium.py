"""Build a pinned Chromium tree with the Orla patch series, without resetting local changes."""
import argparse
import json
import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REV = json.loads((ROOT / "core/revision.json").read_text())
PATCHES = sorted((ROOT / "patches").glob("*.patch"))
OUT = "out/Orla"


def run(*cmd, cwd=ROOT, capture=False, env=None):
    cmd = [str(x) for x in cmd]
    cmd[0] = shutil.which(cmd[0]) or cmd[0]
    print("$", *cmd, flush=True)
    return subprocess.run(cmd, cwd=cwd, check=True, env=env, text=True, stdout=subprocess.PIPE if capture else None).stdout


def version(src):
    parts = dict(line.split("=", 1) for line in (src / "chrome/VERSION").read_text().splitlines() if "=" in line)
    actual = ".".join(parts[k] for k in ("MAJOR", "MINOR", "BUILD", "PATCH"))
    if actual != REV["version"]:
        sys.exit(f"Expected {REV['version']}, found {actual}")


def apply(src, check_only=False):
    version(src)
    if not PATCHES:
        sys.exit("Missing Chromium patches.")
    # An extracted source archive can be a subfolder of another repository.
    # Git would otherwise skip paths outside that subfolder and return success.
    env = dict(os.environ, GIT_CEILING_DIRECTORIES=str(src.parent))
    for key in ("GIT_DIR","GIT_WORK_TREE","GIT_INDEX_FILE","GIT_PREFIX"):
        env.pop(key, None)
    git_apply = ["git", "-c", "core.autocrlf=false", "apply"]
    cmd = [*git_apply, "--check", "--whitespace=error", *PATCHES]
    reverse = [*git_apply, "--reverse", "--check", *PATCHES]
    if subprocess.run(reverse, cwd=src, env=env, capture_output=True).returncode == 0:
        print("Patch set already applied.")
        return
    run(*cmd, cwd=src, env=env)
    if not check_only:
        run(*git_apply, "--whitespace=error", *PATCHES, cwd=src, env=env)
        run(*reverse, cwd=src, env=env)


def fetch(work):
    if list(work.iterdir()):
        sys.exit("Use an empty work directory outside existing repositories.")
    run("gclient", "config", "--name=src", REV["repo"], cwd=work)
    run("gclient", "sync", "--no-history", "--nohooks", "--revision", "src@" + REV["commit"], cwd=work)
    run("gclient", "runhooks", cwd=work)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", type=Path, required=True, help="Chromium source directory named src")
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--patch-only", action="store_true")
    parser.add_argument("-j", type=int, default=4)
    args = parser.parse_args()
    src = args.src.resolve()
    if args.fetch:
        if src.name != "src":
            sys.exit("Use a path ending with src.")
        src.parent.mkdir(parents=True, exist_ok=True)
        fetch(src.parent)
    apply(src, args.check)
    if args.check or args.patch_only:
        return
    out = src / OUT
    out.mkdir(parents=True, exist_ok=True)
    cfg = (ROOT / "core/args.gn").read_text()
    if platform.system() == "Windows":
        cfg += "\nuse_lld = true\n"
    if (out / "args.gn").exists() and (out / "args.gn").read_text() != cfg:
        sys.exit("out/Orla/args.gn contains other flags. Preserve or move it before rebuilding.")
    (out / "args.gn").write_text(cfg)
    run("gn", "gen", OUT, cwd=src)
    run("autoninja" if shutil.which("autoninja") else "ninja", "-C", OUT, "-j", max(1,args.j), "chrome", cwd=src)
    run("npm", "run", "build")
    run("node", "scripts/package.mjs", "--source", out)


if __name__ == "__main__":
    main()
