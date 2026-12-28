"""Check the archive a user actually opens, including first-run AppContainer access."""
from datetime import datetime, timezone
import argparse
import ctypes as c
from ctypes import wintypes as w
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

from distributions import ROOT, ensure, inspect, sha256
from distribute import package_files

# Derive this independently of the launcher's embedded capability SID.
def rights(folder):
    kernel = c.WinDLL("kernelbase", use_last_error=True)
    adv = c.WinDLL("advapi32", use_last_error=True)
    array = c.POINTER(w.LPVOID)
    kernel.DeriveCapabilitySidsFromName.argtypes = [
        w.LPCWSTR, c.POINTER(array), c.POINTER(w.DWORD), c.POINTER(array), c.POINTER(w.DWORD)]
    release = c.windll.kernel32.LocalFree
    release.argtypes = [w.LPVOID]
    release.restype = w.LPVOID
    adv.GetNamedSecurityInfoW.argtypes = [w.LPCWSTR, w.DWORD, w.DWORD] + [w.LPVOID] * 5
    adv.GetAce.argtypes = [w.LPVOID, w.DWORD, c.POINTER(w.LPVOID)]
    adv.EqualSid.argtypes = [w.LPVOID, w.LPVOID]
    groups, caps = array(), array()
    ng, nc = w.DWORD(), w.DWORD()
    if not kernel.DeriveCapabilitySidsFromName("lpacChromeInstallFiles", c.byref(groups), c.byref(ng),
                                              c.byref(caps), c.byref(nc)):
        raise c.WinError(c.get_last_error())
    rows = {}
    try:
        ensure(nc.value == 1, "Unexpected capability count")
        for file in [folder, *folder.rglob("*")]:
            ensure(not file.is_symlink(), "Unexpected link")
            acl, descriptor = w.LPVOID(), w.LPVOID()
            code = adv.GetNamedSecurityInfoW(str(file), 1, 4, None, None, c.byref(acl), None,
                                              c.byref(descriptor))
            if code:
                raise c.WinError(code)
            try:
                ensure(acl.value, "Missing ACL")
                # ACL.AceCount follows the revision, reserved byte and size.
                count = w.WORD.from_address(acl.value + 4).value
                for index in range(count):
                    entry = w.LPVOID()
                    if not adv.GetAce(acl, index, c.byref(entry)):
                        raise c.WinError(c.get_last_error())
                    # An ACCESS_ALLOWED_ACE begins with ACE_HEADER then ACCESS_MASK and SID.
                    if c.c_ubyte.from_address(entry.value).value != 0:
                        continue
                    if adv.EqualSid(entry.value + 8, caps[0]):
                        name = file.relative_to(folder).as_posix()
                        ensure(name not in rows, "Repeated capability rule")
                        rows[name] = [c.c_ubyte.from_address(entry.value + 1).value,
                                      w.DWORD.from_address(entry.value + 4).value]
            finally:
                release(descriptor)
    finally:
        for items, size in ((groups, ng), (caps, nc)):
            for i in range(size.value):
                release(items[i])
            release(items)
    return rows


def run(package, archive):
    ensure(sys.platform == "win32", "Use Windows with a trusted local build")
    receipt = inspect(archive, True, current_docs=True)
    wanted = {"Orla/" + p.relative_to(package).as_posix(): p for p in package_files(package, True)}
    ensure(receipt["receiptSHA256"] == sha256(package / "BUILD.json"), "Not the expected build")
    cache = ROOT / ".cache"
    cache.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="Orla ZIP ", dir=cache) as tmp:
        working = Path(tmp)
        out = working / "release"
        (working / "core").mkdir()
        for name in ("flags.json", "preferences.json", "local-state.json"):
            shutil.copyfile(ROOT / "core" / name, working / "core" / name)
        # Only ever launch bytes also present in the trusted local installation.
        with zipfile.ZipFile(archive) as z:
            for entry in z.infolist():
                name = entry.filename
                ref = wanted.pop(name, None)
                ensure(ref and ref.stat().st_size == entry.file_size, "Unexpected file: " + name)
                path = out.joinpath(*name.split("/"))
                path.parent.mkdir(parents=True, exist_ok=True)
                with z.open(entry) as data, path.open("xb") as target:
                    shutil.copyfileobj(data, target, 1024 * 1024)
                ensure(sha256(path) == sha256(ref), "Different from local installation: " + name)
        ensure(not wanted, "Incomplete ZIP")
        app = out / "Orla"
        ensure(not rights(app), "Use a test directory without pre-existing capability rules")
        print("OK extracted in a new folder without inherited Chromium permissions", flush=True)
        env = dict(os.environ, TEMP=str(working), TMP=str(working))
        subprocess.run([sys.executable, str(ROOT / "tests/windows-launch.py"), "--verify-network"],
                       cwd=working, check=True, env=env)
        profiles = json.loads((working / "artifacts/launcher.json").read_bytes())
        ensure(len(profiles) == 3 and all(p["service"]["appContainer"] for p in profiles),
               "Network service isolation was not confirmed in all profiles")
        read, execute = 0x120089, 0x1200A9
        expect = {"runtime": [0, execute]}
        pinned = json.loads((ROOT / "core/windows-network.json").read_bytes())
        for name, digest in pinned.items():
            ensure(sha256(app / "runtime" / name) == digest, "Unexpected runtime pin")
            expect["runtime/" + name] = [0, execute if name.endswith((".dll", ".exe")) else read]
        actual = rights(app)
        ensure(actual == expect, "Unexpected, inherited or missing engine rule")
        env.update(ORLA_ENGINE=str(app / "runtime/chrome.exe"), ORLA_EXTENSION=str(app / "extension"))
        guide = app / "COMECE-AQUI.html"
        subprocess.run(["node", "tests/guide.mjs", str(guide)], cwd=ROOT, env=env, check=True)
        ensure(receipt["archiveSHA256"] == sha256(archive), "Archive changed during test")
        print("OK first-run preparation, three launches, exact read and execute rights", flush=True)
        report = {"date": datetime.now(timezone.utc).isoformat(), "ok": True,
                  "archiveSHA256": receipt["archiveSHA256"], "receiptSHA256": receipt["receiptSHA256"],
                  "guideSHA256": sha256(guide),
                  "profiles": profiles, "newRules": actual, "existingRules": 0, "pathWithSpaces": True,
                  "sources": {n: sha256(ROOT / "tests" / n) for n in
                              ("windows-archive.py", "windows-launch.py", "service.py", "guide.mjs", "browser.mjs")}}
    target = ROOT / "artifacts/windows-archive.json"
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--package", type=Path, default=ROOT / "release/Orla")
    parser.add_argument("--archive", type=Path, default=ROOT / "release/Orla-Windows-x64.zip")
    args = parser.parse_args()
    run(args.package.resolve(), args.archive.resolve())
