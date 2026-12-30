"""Open all profiles together twice on a temporary non-interactive desktop.
Uses only per-run LOCALAPPDATA. Never touches the user's profile folders."""
from concurrent.futures import ThreadPoolExecutor
import ctypes
from ctypes import wintypes as wt
from hashlib import sha256
import json
import os
from pathlib import Path
import runpy
import sys
from tempfile import TemporaryDirectory

launch = runpy.run_path(str(Path(__file__).with_name("windows-launch.py")))
ui, root = launch["ui"], launch["root"]
ui.CreateDesktopW.restype = wt.HANDLE
ui.EnumDesktopWindows.argtypes = [wt.HANDLE, launch["callback"], wt.LPARAM]
ui.CloseDesktop.argtypes = [wt.HANDLE]
profiles = ("pessoal", "trabalho", "estudo")
receipt = json.loads((root / "BUILD.json").read_bytes())
output = Path("artifacts/windows-startup")
assert __debug__ and not {"--audit", "--verify-network"}.intersection(sys.argv)


def run(home, desktop, name, profile, attempt):
    folder = output / attempt / profile
    folder.mkdir(exist_ok=True, parents=True)
    result = launch["check"](home, profile, desktop, name, folder)
    app = "Orla-Espacos-060" if "--spaces" in sys.argv else "Orla"
    path = home / app / profile / "OrlaUI" / "extension"
    if profile == "pessoal":
        assert not path.exists()
        path = root / "extension"
    assert (path / "_metadata/generated_indexed_rulesets").is_dir()
    for file, expected in receipt["extensionFiles"].items():
        assert sha256((path / file).read_bytes()).hexdigest() == expected, file
    return result


if __name__ == "__main__":
    results = {"version": receipt["version"]}
    with TemporaryDirectory(prefix="orla-parallel-", ignore_cleanup_errors=True) as tmp:
        name = "OrlaLaunch" + os.urandom(12).hex()
        desktop = launch["create_test_desktop"](name)
        if not desktop:
            raise ctypes.WinError(ctypes.get_last_error())
        try:
            with ThreadPoolExecutor(max_workers=3) as pool:
                for attempt in ("first", "restart"):
                    work = [pool.submit(run, Path(tmp), desktop, name, profile, attempt)
                            for profile in profiles]
                    results[attempt] = [task.result() for task in work]
                    print("OK", attempt, *profiles, flush=True)
        finally:
            ui.CloseDesktop(desktop)
    (output / "profiles.json").write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
