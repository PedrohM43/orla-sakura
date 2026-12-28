"""Replay only the files in the patch series in a disposable, nested source tree."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from chromium import PATCHES, REV, ROOT, apply


def blob(upstream, relative):
    return subprocess.check_output(["git","-C",str(upstream),"show",REV["commit"]+":"+relative],
                                   env={**os.environ,"GIT_NO_LAZY_FETCH":"1"})

def verify(upstream):
    touched = []
    added = []
    for patch in PATCHES:
        data = patch.read_text(encoding="utf8")
        touched += re.findall(r"^--- a/(\S+)$", data, re.M)
        added += re.findall(r"^--- /dev/null\n\+\+\+ b/(\S+)$",data,re.M)
    def snapshot(target):
        return {name:hashlib.sha256((target/name).read_bytes()).hexdigest() for name in touched+added if (target/name).exists()}
    with tempfile.TemporaryDirectory(prefix="orla-patches-") as work:
        subprocess.run(["git","init","--quiet",work],check=True)
        target=Path(work)/"extracted"/"src"
        for name in ["chrome/VERSION",*touched]:
            path=target/name
            assert path.resolve().is_relative_to(target.resolve())
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(blob(upstream,name))
        before=snapshot(target)
        apply(target,True)
        assert snapshot(target)==before
        apply(target)
        result=snapshot(target)
        assert len(result)==len(set(touched+added))
        assert all(result[k]!=v for k,v in before.items())
        apply(target)
        assert snapshot(target)==result
        assert (target/"net/dns/orla_alias.h").read_bytes()==(ROOT/"shields/orla_alias.h").read_bytes()
        report={"commit":REV["commit"],"patches":len(PATCHES),"files":result,"nested":True,"idempotent":True}
        dest=ROOT/"artifacts/patchset.json"
        dest.parent.mkdir(exist_ok=True)
        dest.write_text(json.dumps(report,indent=2),encoding="utf8")
        print(len(result),"files patched twice with the same result")

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("checkout",type=Path)
    verify(parser.parse_args().checkout.resolve())
