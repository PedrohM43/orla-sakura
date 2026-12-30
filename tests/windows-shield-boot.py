"""Exercise the Windows extension loader without automation or debugging flags.

Use two ordinary, offline starts on the same throwaway profile. A background
runtime.reload() may change a command-line extension's installation type and
disable it when developer mode is off. Never touch a real browser profile.
"""
import ctypes as c
from ctypes import wintypes as w
import json
import os
from pathlib import Path
import runpy
import subprocess
import tempfile
import time

import psutil

panel = runpy.run_path(str(Path(__file__).with_name("windows-panel.py")))
ui, kernel = panel["ui"], panel["kernel"]
binary = Path(os.environ.get("ORLA_ENGINE", panel["binary"])).resolve(strict=True)
extension = Path(os.environ.get("ORLA_EXTENSION", panel["extension"])).resolve(strict=True)
ubo = Path(os.environ.get("ORLA_UBLOCK", extension / "ublock")).resolve(strict=True)
ids = {label: json.loads((Path("extensions") / folder / "identity.json").read_bytes())["id"]
       for label, folder in [("orla", "."), ("ublock", "ublock")]}
switches = json.loads(Path("core/flags.json").read_bytes())


def installed(profile):
    result = {}
    for filename in ("Preferences", "Secure Preferences"):
        path = profile / "Default" / filename
        if not path.is_file():
            continue
        settings = json.loads(path.read_bytes()).get("extensions", {}).get("settings", {})
        for label, key in ids.items():
            if key in settings:
                item = settings[key]
                result[label] = {"location": item.get("location"), "reasons": item.get("disable_reasons"),
                                 "incognito": item.get("incognito") is True}
    return result


def boot(profile, name, desktop):
    landing = extension if extension.name == "extension" else profile.parent / "extension"
    if landing != extension and not landing.exists():
        landing.mkdir()
        for file in ("inicio-orla.html", "inicio-orla.js", "inicio-orla.css", "icon32.png"):
            (landing / file).write_bytes((extension / file).read_bytes())
    url = str(landing / "inicio-orla.html")
    args = [str(binary), "--user-data-dir=" + str(profile), f"--load-extension={extension},{ubo}",
            *switches, "--host-resolver-rules=MAP * ~NOTFOUND", url]
    assert not any(a.startswith(("--enable-automation", "--remote-debugging", "--headless", "--no-sandbox"))
                   for a in args)
    si = panel["Startup"](cb=c.sizeof(panel["Startup"]), desktop="WinSta0\\" + name)
    pi = panel["ProcessInfo"]()
    command = c.create_unicode_buffer(subprocess.list2cmdline(args))
    if not kernel.CreateProcessW(str(binary), command, None, None, False, 0, None, str(binary.parent),
                                 c.byref(si), c.byref(pi)):
        raise c.WinError(c.get_last_error())
    kernel.CloseHandle(w.HANDLE(pi.thread))
    handle = w.HANDLE(pi.process)
    try:
        browser = psutil.Process(pi.pid)
        assert Path(browser.exe()) == binary and args[1] in browser.cmdline()
        for _ in range(160):
            assert kernel.WaitForSingleObject(handle, 0) == 258
            if panel["windows"](desktop, pi.pid):
                break
            time.sleep(.1)
        else:
            raise RuntimeError("Disposable Chromium window missing")
        # The first background initialization can reload the extension
        # shortly after the browser window appears.
        time.sleep(7)
        assert kernel.WaitForSingleObject(handle, 0) == 258
    finally:
        try:
            for hwnd in panel["windows"](desktop, pi.pid):
                ui.PostMessageW(hwnd, 0x10, 0, 0)
            if kernel.WaitForSingleObject(handle, 16000) != 0:
                kernel.TerminateProcess(handle, 1)
                kernel.WaitForSingleObject(handle, 5000)
                raise RuntimeError("Test browser did not exit cleanly")
        finally:
            kernel.CloseHandle(handle)
    return installed(profile)


def main():
    assert binary.name == "chrome.exe" and binary.is_file()
    assert all((p / "manifest.json").is_file() and "," not in str(p) for p in (extension, ubo))
    with tempfile.TemporaryDirectory(prefix="orla-shield-") as name:
        tmp = Path(name)
        profile = tmp / "profile"
        (profile / "Default").mkdir(parents=True)
        for dest, source in [("Default/Preferences", "preferences.json"), ("Local State", "local-state.json")]:
            (profile / dest).write_bytes((Path("core") / source).read_bytes())
        os.environ["WEBVIEW2_USER_DATA_FOLDER"] = str(tmp / "webview")
        os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = '--disable-background-networking --host-resolver-rules="MAP * ~NOTFOUND"'
        desk_name = "OrlaShield" + os.urandom(16).hex()
        desktop = panel["launch"]["create_test_desktop"](desk_name)
        if not desktop:
            raise c.WinError(c.get_last_error())
        ui.GetThreadDesktop.restype = w.HANDLE
        original = ui.GetThreadDesktop(kernel.GetCurrentThreadId())
        try:
            assert original and ui.SetThreadDesktop(w.HANDLE(desktop))
            for n in (1, 2):
                result = boot(profile, desk_name, desktop)
                print(json.dumps({"boot": n, "components": result}), flush=True)
                assert set(result) == set(ids)
                for item in result.values():
                    assert item["location"] == 8 and not item["reasons"] and not item["incognito"], result
        finally:
            if original:
                ui.SetThreadDesktop(w.HANDLE(original))
            ui.CloseDesktop(desktop)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without Python optimization")
    main()
