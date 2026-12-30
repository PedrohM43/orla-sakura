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
import sys
import tempfile
import time

import psutil
from PIL import Image
from netlog import inventory, sha256

launch = runpy.run_path(str(Path(__file__).with_name("windows-launch.py")))
ui, callback = launch["ui"], launch["callback"]
root = launch["root"]
binary = root / "runtime/chrome.exe"
panel_binary = root / "painel/Orla.Painel.exe"
kernel = c.WinDLL("kernel32", use_last_error=True)
ui.CreateDesktopW.restype = w.HANDLE
ui.EnumDesktopWindows.argtypes = [w.HANDLE, callback, w.LPARAM]
ui.CloseDesktop.argtypes = [w.HANDLE]
ui.IsWindowVisible.argtypes = [w.HWND]
dev = "--development" in sys.argv
extension = Path("dist").resolve() if dev else root / "extension"
integrated = "--integrated" in sys.argv
spaces = "--spaces" in sys.argv
views = ("adicionar", "painel", "muse", "compacta", "oculta", "esquerda", "direita", "divisao", "quatro")
if integrated:
    views = ("flutuante", "muse", "app-direita", "app-esquerda", "barra-direita",
             "barra-direita-invertida", "sobreposto", "recolhido", "sakura", "divisao", "troca")
if spaces:
    if not integrated:
        raise RuntimeError("Use --integrated with --spaces")
    views = ("pessoal", "grade", "unica", "restaurada", "modal", "ajuste",
             "controle", "sem-controle", "direita", "esquerda",
             "outra-aba", "retorno", "duas", "remover", "trocar", "inicio")
ui.EnumChildWindows.argtypes = [w.HWND, callback, w.LPARAM]
ui.GetWindowRect.argtypes = [w.HWND, c.POINTER(w.RECT)]
ui.ClientToScreen.argtypes = [w.HWND, c.POINTER(w.POINT)]
ui.GetParent.argtypes = [w.HWND]
ui.GetParent.restype = w.HWND
ui.ChildWindowFromPointEx.argtypes = [w.HWND, w.POINT, w.UINT]
ui.ChildWindowFromPointEx.restype = w.HWND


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
                    else title.value.endswith(" - Chromium") or any(t in title.value for t in
                        ("Minha estante","Notas de viagem","Minha agenda",".orla.test"))):
                found.append(handle)
        return True

    ui.EnumDesktopWindows(desktop, collect, 0)
    return found


def dismiss_test_notice(desktop, pid):
    # Only the fresh test process's "Você quis modificar esta página?".
    # The notice sometimes appears on the first return to the new tab.
    prompts = windows(desktop, pid, notice=True)
    assert len(prompts) <= 1
    if not prompts:
        return False
    assert ui.PostMessageW(prompts[0], 0x10, 0, 0)
    for _ in range(40):
        if not windows(desktop, pid, notice=True):
            time.sleep(.4)
            return True
        time.sleep(.1)
    raise RuntimeError("New tab notice still open")


def find_control(parent, label):
    """Only direct, visible descendants of our test host are controls."""
    found = []
    @callback
    def collect(hwnd, _):
        if ui.GetParent(hwnd) != parent or not ui.IsWindowVisible(hwnd):
            return True
        buf = c.create_unicode_buffer(160)
        ui.GetWindowTextW(hwnd, buf, len(buf))
        if buf.value != label:
            return True
        pid = w.DWORD()
        ui.GetWindowThreadProcessId(hwnd, c.byref(pid))
        try:
            if Path(psutil.Process(pid.value).exe()) == panel_binary:
                found.append(hwnd)
        except psutil.Error:
            pass
        return True
    ui.EnumChildWindows(parent, collect, 0)
    assert len(found) <= 1
    return found[0] if found else None


def toolbar_button(desktop, pid, command):
    for _ in range(85):
        for parent in windows(desktop, pid):
            menu = find_control(parent, "Orla · Barra de aplicativos")
            control = menu and find_control(menu, command["name"])
            if not control:
                continue
            box, origin = w.RECT(), w.POINT()
            assert ui.GetWindowRect(control, c.byref(box))
            assert ui.ClientToScreen(parent, c.byref(origin))
            # BM_CLICK alone also works on an obscured control. Verify
            # the menu really occupies this point over the renderer.
            center = w.POINT((box.left+box.right)//2-origin.x, (box.top+box.bottom)//2-origin.y)
            if ui.ChildWindowFromPointEx(parent, center, 1) != menu:
                continue
            if command["click"]:
                assert ui.PostMessageW(control, 0xF5, 0, 0)  # BM_CLICK
            return dict(x=box.left-origin.x, y=box.top-origin.y,
                        width=box.right-box.left, height=box.bottom-box.top, toolbar=menu)
        time.sleep(.075)
    raise AssertionError("Missing native toolbar control: " + command["name"])


def driver_result(driver, desktop, pid):
    while True:
        data = driver.stdout.readline().strip()
        if not integrated or not data.startswith("toolbar "):
            return data
        result = toolbar_button(desktop, pid, json.loads(data[8:]))
        print(json.dumps(result), file=driver.stdin, flush=True)


def assert_panel(window, target):
    """Compare the visible native child with the expected CSS slot in physical pixels."""
    rect = w.RECT()
    origin = w.POINT()
    assert ui.GetClientRect(w.HWND(window), c.byref(rect))
    assert ui.ClientToScreen(window, c.byref(origin))
    for _ in range(45):
        children = []
        @callback
        def visit(hwnd, _):
            if not ui.IsWindowVisible(hwnd) or ui.GetParent(hwnd) != window:
                return True
            label = c.create_unicode_buffer(160)
            ui.GetWindowTextW(hwnd, label, len(label))
            if label.value == "Orla · Barra de aplicativos":
                return True
            pid = w.DWORD()
            ui.GetWindowThreadProcessId(hwnd, c.byref(pid))
            try:
                if Path(psutil.Process(pid.value).exe()) != panel_binary:
                    return True
            except psutil.Error:
                return True
            r = w.RECT()
            if ui.GetWindowRect(hwnd, c.byref(r)):
                children.append((r.left-origin.x,r.top-origin.y,r.right-r.left,r.bottom-r.top))
            return True
        ui.EnumChildWindows(window, visit, 0)
        if not target and not children:
            return []
        if target:
            if "boxes" in target:
                expected = [(b["x"], rect.bottom-target["height"]+b["y"], b["w"], b["h"])
                            for b in target["boxes"]]
                remaining = children[:]
                for box in expected:
                    match = next((r for r in remaining if all(abs(a-b) <= 3 for a,b in zip(r,box))), None)
                    if match is None:
                        break
                    remaining.remove(match)
                else:
                    if not remaining:
                        return children
                time.sleep(.08)
                continue
            expected = [target["x"], rect.bottom-target["height"]+target["y"], target["w"], target["h"]]
            if len(children) == 1 and all(abs(a-b) <= 8 for a,b in zip(children[0],expected)):
                return children[0]
        time.sleep(.08)
    raise AssertionError(("Panel bounds",children,expected if target else []))


def session(temp, name, desktop):
    profile = temp / "profile"
    (profile / "Default").mkdir(parents=True)
    for dest, source in [("Default/Preferences", "preferences.json"), ("Local State", "local-state.json")]:
        (profile / dest).write_bytes((Path("core") / source).read_bytes())
    switches = json.loads(Path("core/flags.json").read_bytes())
    assert "--no-sandbox" not in switches and "--site-per-process" in switches
    if integrated:
        # PrintWindow can paint the buttons even when the GPU surface
        # covers them on screen. Keep the verified Windows composition mode.
        assert "--disable-direct-composition" in switches, "Window menu composition"
        assert not {"--disable-gpu", "--disable-gpu-compositing"}.intersection(switches)
    # There is no active display on this disposable desktop. With DirectComposition
    # off, PrintWindow otherwise returns a white page for the GPU surface. Limit
    # software compositing to these image captures and identify it in the report.
    if "--disable-direct-composition" in switches:
        switches.append("--disable-gpu-compositing")
    extensions = str(extension)
    if integrated and (extension / "ublock" / "manifest.json").is_file():
        extensions += "," + str(extension / "ublock")
    if integrated:
        frame = profile / "Orla-Sakura-Frame"
        frame.mkdir()
        (frame / "manifest.json").write_bytes(Path("assets/sakura-frame.json").read_bytes())
        extensions += "," + str(frame)
    args = [str(binary), "--user-data-dir=" + str(profile), "--load-extension=" + extensions,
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
        env = dict(os.environ, ORLA_ENGINE=str(binary), ORLA_EXTENSION=str(extension))
        script = "tests/windows-integrated.mjs" if integrated else "tests/windows-panel.mjs"
        if spaces:
            script = "tests/windows-spaces.mjs"
        with subprocess.Popen(["node", script], stdin=subprocess.PIPE,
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
                dismissed = dismiss_test_notice(desktop, pi.pid)
                print("ok", file=driver.stdin, flush=True)
                hashes = {}
                layouts = {}
                for view in views:
                    label = driver_result(driver, desktop, pi.pid)
                    target = None
                    if integrated and label.startswith("{"):
                        target = json.loads(label)
                        label = target["name"]
                    if label != view:
                        raise RuntimeError("Expected Windows panel view " + view)
                    assert kernel.WaitForSingleObject(handle, 0) == 258
                    # Visiting another page and returning to the new tab during
                    # the navigation check can trigger the same first-run notice.
                    if integrated and view in ("flutuante", "sakura", "pessoal"):
                        dismissed |= dismiss_test_notice(desktop, pi.pid)
                    handles = windows(desktop, pi.pid)
                    expected = 1 if integrated else 4 if view == "quatro" else 2 if view in ("esquerda", "direita", "divisao") else 1
                    if len(handles)!=expected and dev:
                        @callback
                        def titles(handle, _):
                            actual = w.DWORD()
                            ui.GetWindowThreadProcessId(handle, c.byref(actual))
                            if actual.value == pi.pid and ui.IsWindowVisible(handle):
                                title = c.create_unicode_buffer(220)
                                ui.GetWindowTextW(handle, title, len(title))
                                print("Test window:", title.value)
                            return True
                        ui.EnumDesktopWindows(desktop, titles, 0)
                    assert len(handles) == expected, (view, len(handles), expected)
                    if integrated and (target or view == "recolhido"):
                        layouts[view] = assert_panel(handles[0], target)
                        print("OK", view, layouts[view], flush=True)
                        print("ok", file=driver.stdin, flush=True)
                        continue
                    image = temp / ("janela-" + view + ".png")
                    if len(handles) == 1:
                        def floating_video(img):
                            # The reader is mostly blank paper. Check the sunset,
                            # violet ridge and bright sun in the actual corner.
                            width = img.width
                            corner = img.crop((width-365,105,width-30,292))
                            colors = corner.getcolors(corner.width*corner.height)
                            return (corner.entropy() >= 4 and
                                    sum(n for n,(r,g,b) in colors if r>234 and g>213 and 135<b<214) > 500 and
                                    sum(n for n,(r,g,b) in colors if b>r+15 and r>45 and g<100) > 800)
                        validate = floating_video if integrated and view == "flutuante" else None
                        menu = find_control(handles[0], "Orla · Barra de aplicativos") if integrated else None
                        if integrated:
                            assert menu, ("Missing window menu", view)
                            if view in ("divisao", "troca"):
                                rect, origin = w.RECT(), w.POINT()
                                assert ui.GetWindowRect(menu, c.byref(rect))
                                assert ui.ClientToScreen(handles[0], c.byref(origin))
                                assert 0 <= rect.left - origin.x <= 30, ("Menu at split divider", view, rect.left - origin.x)
                        assert launch["snapshot"](handles[0], image, validate=validate, menu=menu), "The client area did not paint"
                    else:
                        from window_pair import capture_pair
                        capture_pair(handles, image)
                    hashes[view] = sha256(image)
                    with Image.open(image) as frame:
                        assert max(channel[1] for channel in frame.getextrema()) > 220, "Window still dimmed"
                        if integrated:
                            # The tab strip and toolbar should use the same
                            # base as the default rail on this fresh profile.
                            assert frame.getpixel((11, 48)) == (16, 11, 24), ("Toolbar color", view)
                            assert frame.getpixel((frame.width - 240, 6)) == (16, 11, 24), ("Frame color", view)
                    print("OK", view, flush=True)
                    print("ok", file=driver.stdin, flush=True)
                summary = driver_result(driver, desktop, pi.pid)
                if not summary:
                    raise RuntimeError("Windows panel validation did not finish")
                report = json.loads(summary)
                assert driver.wait(timeout=15) == 0 and report["ok"] and len(set(hashes.values())) + len(layouts) == len(views)
                if integrated:
                    assert len(layouts) == (len(views) - 1 if spaces else 6)
                    report["layouts"] = layouts
                report["images"] = hashes
                report["captureMode"] = ("isolated-software-compositing"
                                         if "--disable-gpu-compositing" in switches else "isolated")
                report["dismissedNewTabPrompt"] = dismissed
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
    with tempfile.TemporaryDirectory(prefix="orla-gallery-", ignore_cleanup_errors=True) as directory:
        folder = Path(directory)
        if integrated:
            os.environ["WEBVIEW2_USER_DATA_FOLDER"] = str(folder / "webview")
            os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = '--disable-background-networking --host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"'
        session_name = "OrlaPreview" + os.urandom(16).hex()
        desktop = launch["create_test_desktop"](session_name)
        if not desktop:
            raise c.WinError(c.get_last_error())
        ui.GetThreadDesktop.restype = w.HANDLE
        original = ui.GetThreadDesktop(kernel.GetCurrentThreadId())
        try:
            # PrintWindow for a child control needs the caller attached
            # to its desktop. This never switches the interactive desktop.
            if integrated:
                assert original and ui.SetThreadDesktop(w.HANDLE(desktop))
            report = session(folder, session_name, desktop)
        finally:
            if integrated and original:
                ui.SetThreadDesktop(w.HANDLE(original))
            ui.CloseDesktop(desktop)
        assert before == inventory(root)
        if not dev:
            assert report["receiptSHA256"] == sha256(root / "BUILD.json")
        report["scripts"] = {name: sha256(Path("tests") / name) for name in
                             ("windows-panel.py", "windows-panel.mjs", "windows-launch.py", "article.mjs", "netlog.py", "pane-controls.mjs", "window_pair.py")}
        out = Path("artifacts") / ("preview" if dev else "windows-panes")
        if integrated:
            out = Path("artifacts") / ("integrated-dev" if dev else "integrated")
            report["scripts"].update({name: sha256(Path("tests") / name) for name in
                                      ("windows-integrated.mjs", "player.mjs", "workspace.mjs")})
        if spaces:
            out = Path("artifacts") / ("spaces-dev" if dev else "spaces-windows")
            report["scripts"]["windows-spaces.mjs"] = sha256(Path("tests/windows-spaces.mjs"))
        out.mkdir(exist_ok=True, parents=True)
        for view in report["images"]:
            image = folder / ("janela-" + view + ".png")
            (out / image.name).write_bytes(image.read_bytes())
        (out / "windows-panel.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
        print("OK", len(views), "Windows checks, test browser closed and package inventory verified")
