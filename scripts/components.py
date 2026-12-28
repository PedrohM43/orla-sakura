"""Obtain a pinned Chromium source archive and the x64 Linux build packages.
Never overwrite a cached component whose digest differs from the expected one.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
PIN = json.loads((ROOT / "core/revision.json").read_text())
VERSION = "llvmorg-24-init-17044-gc3223914"
TOOLS = "https://commondatastorage.googleapis.com/chromium-browser-clang/Linux_x64/"
URLS = {
    "clang.tar.xz": TOOLS + "clang-" + VERSION + "-1.tar.xz",
    "rust.tar.xz": TOOLS + "rust-toolchain-96a18bf5ffa2b24f9cf3d1c731a9eb121c1acad9-4-" + VERSION + ".tar.xz",
    "sysroot.tar.xz": "https://commondatastorage.googleapis.com/chrome-linux-sysroot/f851add76bdae472fb6c94b4f920bc4a132d85ac607951391297f636af7e934e",
    "node.tar.gz": "https://storage.googleapis.com/chromium-nodejs/744e6926ffdd4a4fb2080ae2b9ce4575490261e7",
    "gn.zip": "https://chrome-infra-packages.appspot.com/dl/gn/gn/linux-amd64/+/git_revision:4df39f484f1f49f5c7f6264adc88d27811cb7b00",
}

def fetch(dest, url, expected, verify_only):
    target = dest
    if not dest.is_file():
        if verify_only:
            raise FileNotFoundError(dest)
        target = dest.with_name(dest.name+".part-"+str(os.getpid()))
        with target.open("xb"):
            pass
        subprocess.run(["curl","-q","--fail","--location","--proto","=https","--proto-redir","=https",
                       "--retry","3","--output",str(target),url],check=True)
    with target.open("rb") as f:
        h = hashlib.sha256()
        for block in iter(lambda:f.read(2**20), b""):
            h.update(block)
    if h.hexdigest() != expected:
        raise ValueError("SHA-256 mismatch for "+str(target))
    if target != dest:
        os.link(target,dest)
        target.unlink()
    print("OK",dest.name,expected,flush=True)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--dir",type=Path,required=True)
    parser.add_argument("--verify-only",action="store_true")
    parser.add_argument("--tools-only",action="store_true")
    args=parser.parse_args()
    args.dir.mkdir(exist_ok=True,parents=True)
    if not args.tools_only:
        fetch(args.dir/PIN["archive"].split("/")[-1],PIN["archive"],PIN["sha256"],args.verify_only)
    for line in (ROOT/"core/toolchain.sha256").read_text().splitlines():
        expected, filename = line.split()
        fetch(args.dir/filename,URLS[filename],expected,args.verify_only)

if __name__ == "__main__":
    main()
