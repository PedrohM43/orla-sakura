"""Use the packaged Windows UI on a disposable desktop. No desktop switching,
global hotkeys, real sites, user profiles, clipboard or API keys."""
import ctypes as c
from ctypes import wintypes as w
import json
import os
from pathlib import Path
import re
import runpy
import subprocess
import tempfile
import time

import psutil
from PIL import Image
from netlog import inventory, sha256

launch = runpy.run_path(str(Path(__file__).with_name("windows-launch.py")))
ui, callback = launch["ui"], launch["callback"]
root = launch["root"]
binary = root / "runtime/chrome.exe"
kernel = c.WinDLL("kernel32", use_last_error=True)
ui.CreateDesktopW.restype = w.HANDLE
ui.EnumDesktopWindows.argtypes = [w.HANDLE, callback, w.LPARAM]
ui.CloseDesktop.argtypes = [w.HANDLE]
ui.IsWindowVisible.argtypes = [w.HWND]
views = ("adicionar", "painel", "muse", "divisao")


class Startup(c.Structure):
    _fields_ = [
        ("cb", w.DWORD), ("reserved", w.LPWSTR), ("desktop", w.LPWSTR),
        ("title", w.LPWSTR), ("dimensions", w.DWORD * 7), ("flags", w.DWORD),
        ("show", w.WORD), ("length", w.WORD), ("data", w.LPVOID), ("handles", w.HANDLE * 3),
    ]


class ProcessInfo(c.Structure):
    _fields_ = [("process", w.HANDLE), ("thread", w.HANDLE), ("pid", w.DWORD), ("tid", w.DWORD)]


def windows(desktop, pid, notice=False):
    found = []

    @callback
    def collect(handle, _):
        actual = w.DWORD()
        ui.GetWindowThreadProcessId(handle, c.byref(actual))
        if actual.value == pid and ui.IsWindowVisible(handle):
            title = c.create_unicode_buffer(400)
            ui.GetWindowTextW(handle, title, len(title))
            if (title.value == "Você quis modificar esta página?" if notice
                    else title.value.endswith(" - Chromium")):
                found.append(handle)
        return True

    ui.EnumDesktopWindows(desktop, collect, 0)
    return found


def session(temp, name, desktop):
    profile = temp / "profile"
    (profile / "Default").mkdir(parents=True)
    for dest, source in [("Default/Preferences", "preferences.json"), ("Local State", "local-state.json")]:
        (profile / dest).write_bytes((Path("core") / source).read_bytes())
    switches = json.loads(Path("core/flags.json").read_bytes())
    assert "--no-sandbox" not in switches and "--site-per-process" in switches
    args = [str(binary), "--user-data-dir=" + str(profile), "--load-extension=" + str(root / "extension"),
            *switches, "--host-resolver-rules=MAP * ~NOTFOUND", "--remote-debugging-address=127.0.0.1",
            "--remote-debugging-port=0", "--window-size=1440,925", "--window-position=0,0",
            "--force-device-scale-factor=1", "chrome://newtab/"]
    si = Startup(cb=c.sizeof(Startup), desktop="WinSta0\\" + name)
    pi = ProcessInfo()
    command = c.create_unicode_buffer(subprocess.list2cmdline(args))
    if not kernel.CreateProcessW(str(binary), command, None, None, False, 0, None, str(binary.parent),
                                 c.byref(si), c.byref(pi)):
        raise c.WinError(c.get_last_error())
    kernel.CloseHandle(w.HANDLE(pi.thread))
    handle = w.HANDLE(pi.process)
    try:
        browser = psutil.Process(pi.pid)
        assert Path(browser.exe()) == binary and args[1] in browser.cmdline()
        # Only accept the ephemeral endpoint created by this specific process.
        portfile = profile / "DevToolsActivePort"
        for _ in range(240):
            assert kernel.WaitForSingleObject(handle, 0) == 258
            if portfile.is_file() and len(portfile.read_bytes().splitlines()) == 2 and windows(desktop, pi.pid):
                break
            time.sleep(.1)
        else:
            raise RuntimeError("Isolated test window did not become ready")
        port, endpoint = portfile.read_text(encoding="ascii").splitlines()
        assert port.isdecimal() and re.fullmatch(r"/devtools/browser/[a-f0-9-]{36}", endpoint)
        sockets = {s.laddr.ip for s in browser.net_connections(kind="tcp")
                   if s.status == psutil.CONN_LISTEN and s.laddr.port == int(port)}
        assert sockets == {"127.0.0.1"}
        env = dict(os.environ, ORLA_ENGINE=str(binary), ORLA_EXTENSION=str(root / "extension"))
        with subprocess.Popen(["node", "tests/windows-panel.mjs"], stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE, text=True, encoding="utf8", env=env,
                              creationflags=subprocess.CREATE_NO_WINDOW) as driver:
            try:
                # The temporary browser endpoint never goes on a command line or in evidence.
                print("ws://127.0.0.1:" + port + endpoint, file=driver.stdin, flush=True)
                if driver.stdout.readline().strip() != "ready":
                    raise RuntimeError("The test extension did not load")
                # Chromium can open a modal about the new tab in this fresh profile.
                # Dismiss only that notice in our own process. Never send a global key.
                assert kernel.WaitForSingleObject(handle, 0) == 258
                prompts = windows(desktop, pi.pid, notice=True)
                assert len(prompts) <= 1
                if prompts:
                    assert ui.PostMessageW(prompts[0], 0x10, 0, 0)
                    for _ in range(40):
                        if not windows(desktop, pi.pid, notice=True):
                            break
                        time.sleep(.1)
                    else:
                        raise RuntimeError("New tab notice still open")
                print("ok", file=driver.stdin, flush=True)
                hashes = {}
                for view in views:
                    label = driver.stdout.readline().strip()
                    if label != view:
                        raise RuntimeError("Expected Windows panel view " + view)
                    assert kernel.WaitForSingleObject(handle, 0) == 258
                    hwnd, = windows(desktop, pi.pid)
                    image = temp / ("janela-" + view + ".png")
                    assert launch["snapshot"](hwnd, image), "The client area did not paint"
                    hashes[view] = sha256(image)
                    with Image.open(image) as frame:
                        assert max(channel[1] for channel in frame.getextrema()) > 220, "Window still dimmed"
                    print("OK", view, flush=True)
                    print("ok", file=driver.stdin, flush=True)
                summary = driver.stdout.readline()
                if not summary:
                    raise RuntimeError("Windows panel validation did not finish")
                report = json.loads(summary)
                assert driver.wait(timeout=15) == 0 and report["ok"] and len(set(hashes.values())) == len(views)
                report["images"] = hashes
                report["dismissedNewTabPrompt"] = bool(prompts)
                return report
            finally:
                if driver.poll() is None:
                    driver.kill()
    finally:
        try:
            for hwnd in windows(desktop, pi.pid):
                ui.PostMessageW(hwnd, 0x10, 0, 0)
            if kernel.WaitForSingleObject(handle, 16000) != 0:
                # The handle belongs exclusively to our disposable browser process.
                kernel.TerminateProcess(handle, 1)
                kernel.WaitForSingleObject(handle, 5000)
                raise RuntimeError("Test browser did not exit cleanly")
        finally:
            kernel.CloseHandle(handle)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without Python optimization")
    before = inventory(root)
    with tempfile.TemporaryDirectory(prefix="orla-gallery-") as directory:
        folder = Path(directory)
        session_name = "OrlaPreview" + os.urandom(16).hex()
        desktop = launch["create_test_desktop"](session_name)
        if not desktop:
            raise c.WinError(c.get_last_error())
        try:
            report = session(folder, session_name, desktop)
        finally:
            ui.CloseDesktop(desktop)
        assert before == inventory(root)
        assert report["receiptSHA256"] == sha256(root / "BUILD.json")
        report["scripts"] = {name: sha256(Path("tests") / name) for name in
                             ("windows-panel.py", "windows-panel.mjs", "windows-launch.py", "article.mjs", "netlog.py")}
        out = Path("artifacts")
        out.mkdir(exist_ok=True)
        for view in views:
            image = folder / ("janela-" + view + ".png")
            (out / image.name).write_bytes(image.read_bytes())
        (out / "windows-panel.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
        print("OK four Windows views, test browser closed and package inventory verified")
