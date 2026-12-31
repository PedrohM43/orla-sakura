"""Use the packaged Windows UI on a disposable desktop. No desktop switching,
global hotkeys, real sites, user profiles, clipboard or API keys."""
import ctypes as c
from ctypes import wintypes as w
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import winreg
from contextlib import contextmanager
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
isolated_host = "--isolated-host" in sys.argv
dev = "--development" in sys.argv or isolated_host
extension = Path("dist").resolve() if "--development" in sys.argv else root / "extension"
integrated = "--integrated" in sys.argv
keyboard = "--keyboard" in sys.argv
spaces = "--spaces" in sys.argv
scenes = "--scenes" in sys.argv
views = ("adicionar", "painel", "muse", "compacta", "oculta", "esquerda", "direita", "divisao", "quatro")
if integrated:
    views = ("flutuante", "muse", "app-direita", "foco-pagina", "foco-player", "foco-app", "app-esquerda", "barra-direita",
             "barra-direita-invertida", "sobreposto", "recolhido", "sakura", "divisao", "troca")
if scenes:
    if not integrated or spaces:
        raise RuntimeError("Use --integrated --scenes")
    views = ("pastas", "trabalho", "cinema", "app-cena", "app-invertido", "recolhido")
if keyboard:
    if not integrated or spaces or scenes:
        raise RuntimeError("Use --integrated --keyboard")
    views = ()
if spaces:
    if not integrated:
        raise RuntimeError("Use --integrated with --spaces")
    views = ("pessoal", "tres", "grade", "unica", "restaurada", "modal", "ajuste",
             "controle", "sem-controle", "direita", "esquerda",
             "outra-aba", "retorno", "leitura", "retomar", "assimetrica", "duas", "remover", "trocar",
             "conversa", "editar-apps", "cinema", "editar-sites", "aba-anterior", "inicio")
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


@contextmanager
def test_registration(folder):
    """Use the packaged native executable without replacing the user's binding."""
    global extension
    if not isolated_host:
        yield
        return
    original = extension
    copy = folder / "dist"
    shutil.copytree(original, copy)
    name = "org.orla.painel.qa" + os.urandom(12).hex()
    manifest = json.loads((panel_binary.parent / "org.orla.painel.json").read_bytes())
    assert manifest["name"] == "org.orla.painel" and manifest["path"] == panel_binary.name
    for file in ("worker.js", "app.js"):
        js = copy / file
        src = js.read_bytes()
        assert b'"org.orla.painel"' in src
        js.write_bytes(src.replace(b'"org.orla.painel"', b'"' + name.encode("ascii") + b'"'))
    manifest.update(name=name, path=str(panel_binary))
    config = folder / (name + ".json")
    config.write_text(json.dumps(manifest), encoding="utf8")
    key = "SOFTWARE\\Chromium\\NativeMessagingHosts\\" + name
    hive, view = winreg.HKEY_CURRENT_USER, winreg.KEY_WOW64_64KEY
    try:
        with winreg.OpenKey(hive, key, 0, view | winreg.KEY_READ):
            raise FileExistsError(key)
    except FileNotFoundError:
        pass
    with winreg.CreateKeyEx(hive, key, 0, view | winreg.KEY_SET_VALUE) as handle:
        winreg.SetValueEx(handle, "", 0, winreg.REG_SZ, str(config))
    try:
        extension = copy
        yield
    finally:
        extension = original
        with winreg.OpenKey(hive, key, 0, view | winreg.KEY_READ) as handle:
            assert winreg.QueryValueEx(handle, "") == (str(config), winreg.REG_SZ)
            assert winreg.QueryInfoKey(handle)[:2] == (0, 1)
        winreg.DeleteKeyEx(hive, key, view)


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
            if scenes and command.get("drop"):
                # Send input only to the matched child in this isolated test
                # window. No desktop switch, cursor motion, global key or hook.
                target = find_control(menu, command["drop"])
                if not target:
                    continue
                end = w.RECT()
                assert ui.GetWindowRect(target, c.byref(end))
                x = (box.right - box.left) // 2
                y = (box.bottom - box.top) // 2
                finish = (end.top + end.bottom) // 2 - box.top
                for msg, flags, row in [(0x201, 1, y), (0x200, 1, (finish + y) // 2),
                                        (0x200, 1, finish), (0x202, 0, finish)]:
                    assert ui.PostMessageW(control, msg, flags, x | ((row & 0xffff) << 16))
                    time.sleep(.035)
            elif command["click"] == "right":
                pos = ((box.right-box.left)//2) | (((box.bottom-box.top)//2) << 16)
                assert ui.PostMessageW(control, 0x204, 2, pos)
                assert ui.PostMessageW(control, 0x205, 0, pos)
            elif command["click"]:
                assert ui.PostMessageW(control, 0xF5, 0, 0)  # BM_CLICK
            return dict(x=box.left-origin.x, y=box.top-origin.y,
                        width=box.right-box.left, height=box.bottom-box.top, toolbar=menu)
        time.sleep(.075)
    raise AssertionError("Missing native toolbar control: " + command["name"])


class ThreadFocus(c.Structure):
    _fields_ = [("size", w.DWORD), ("flags", w.DWORD), ("active", w.HWND),
                ("focus", w.HWND), ("other", w.HWND * 4), ("caret", w.RECT)]


def keyboard_action(desktop, pid, action):
    # Only a WS_CHILD of our disposable window on our hidden desktop.
    # No global input, desktop switch, attachment to the user's GUI or keyboard hook.
    assert keyboard and Path(psutil.Process(pid).exe()) == binary
    root_window, = windows(desktop, pid)
    owner = w.DWORD()
    tid = ui.GetWindowThreadProcessId(root_window, c.byref(owner))
    assert tid and owner.value == pid and root_window in windows(desktop, pid)
    child = find_control(root_window, "Orla · Painel")
    assert child and ui.GetParent(child) == root_window
    ui.GetGUIThreadInfo.argtypes = [w.DWORD, c.POINTER(ThreadFocus)]
    ui.SetFocus.argtypes = [w.HWND]
    ui.SetFocus.restype = w.HWND
    ui.GetForegroundWindow.restype = w.HWND
    def read():
        state = ThreadFocus(size=c.sizeof(ThreadFocus))
        assert ui.GetGUIThreadInfo(tid, c.byref(state))
        return state
    if action == "assign":
        thread = kernel.GetCurrentThreadId()
        assert ui.GetThreadDesktop(thread) == desktop
        assert ui.AttachThreadInput(thread, tid, True)
        try:
            ui.SetFocus(child)
            assert read().focus == child
        finally:
            assert ui.AttachThreadInput(thread, tid, False)
        time.sleep(.08)
        state = read()
        assert state.focus == child, "Native test did not start focused in the app"
    else:
        assert action == "type"
        for _ in range(75):
            state = read()
            if state.focus == root_window:
                break
            time.sleep(.025)
        assert state.focus == root_window, ("Keyboard stuck in panel", state.focus == child,
                                            state.active == root_window, ui.GetForegroundWindow() == root_window,
                                            not ui.GetForegroundWindow())
        # The key is routed to the actual focus as reported by Windows.
        vk = ord("Q")
        scan = ui.MapVirtualKeyW(vk, 0) << 16
        assert ui.PostMessageW(state.focus, 0x100, vk, scan | 1)
        assert ui.PostMessageW(state.focus, 0x101, vk, scan | 0xC0000001)
    return {"ok": True}


def driver_result(driver, desktop, pid):
    while True:
        data = driver.stdout.readline().strip()
        if keyboard and data.startswith("keyboard "):
            result = keyboard_action(desktop, pid, data[9:])
            print(json.dumps(result), file=driver.stdin, flush=True)
            continue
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


def assert_omnibox(window, pid, desktop, expected, *, columns, resize=False):
    """Type only into the disposable browser. Check the OS paint/input region
    of the actual WebView parents, including the uncovered part of each tile."""
    assert window in windows(desktop, pid) and Path(psutil.Process(pid).exe()) == binary
    gdi = c.WinDLL("gdi32", use_last_error=True)
    gdi.CreateRectRgn.restype = w.HANDLE
    gdi.PtInRegion.argtypes = [w.HANDLE, c.c_int, c.c_int]
    gdi.DeleteObject.argtypes = [w.HANDLE]
    ui.GetWindowRgn.argtypes = [w.HWND, w.HANDLE]
    ui.GetClassNameW.argtypes = [w.HWND, w.LPWSTR, c.c_int]

    def children():
        tiles, renderers = {}, {}
        @callback
        def collect(handle, _):
            if not ui.IsWindowVisible(handle) or ui.GetParent(handle) != window:
                return True
            owner, r, label = w.DWORD(), w.RECT(), c.create_unicode_buffer(120)
            ui.GetWindowThreadProcessId(handle, c.byref(owner))
            if not ui.GetWindowRect(handle, c.byref(r)):
                return True
            box = (r.left, r.top, r.right, r.bottom)
            if owner.value == pid:
                ui.GetClassNameW(handle, label, len(label))
                if label.value == "Chrome_RenderWidgetHostHWND":
                    renderers[handle] = box
            else:
                ui.GetWindowTextW(handle, label, len(label))
                if label.value == "Orla · Painel":
                    tiles[handle] = box
            return True
        ui.EnumChildWindows(window, collect, 0)
        return tiles, renderers

    def key(vk):
        scan = ui.MapVirtualKeyW(vk, 0) << 16
        assert ui.PostMessageW(window, 0x100, vk, scan | 1)
        assert ui.PostMessageW(window, 0x101, vk, scan | 0xC0000001)

    before, page = children()
    assert len(before) == expected and page
    pt = 490 | (59 << 16)  # Address field at the fixture's fixed DPI.
    assert ui.PostMessageW(window, 0x201, 1, pt)
    assert ui.PostMessageW(window, 0x202, 0, pt)
    time.sleep(.12)
    # Depending on focus the caret may be in the middle of the 70-character
    # fixture URL or its previous inline completion. Clear either, with no
    # clipboard access or global input.
    key(0x23)  # End
    for _ in range(80):
        key(0x08)
    time.sleep(.08)
    for char in "TWITCH":
        key(ord(char))
        time.sleep(.06)
    region = gdi.CreateRectRgn(0, 0, 0, 0)
    assert region
    try:
        for _ in range(65):
            tiles, visible = children()
            assert tiles == before, "The address list changed a WebView or its bounds"
            popups = [box for handle, box in visible.items() if handle not in page]
            covered, clear = 0, 0
            if len(popups) == 1:
                left, top, right, bottom = popups[0]
                for handle, (x, y, x2, y2) in tiles.items():
                    masked = ui.GetWindowRgn(handle, region)
                    a, b = max(x, left), max(y, top)
                    u, v = min(x2, right), min(y2, bottom)
                    if u > a and v > b:
                        covered += 1
                        if (masked and not gdi.PtInRegion(region, (a+u)//2-x, (b+v)//2-y)
                                and gdi.PtInRegion(region, 10, y2-y-10)
                                and (right >= x2 or gdi.PtInRegion(region, x2-x-1, 8))
                                and (left <= x or gdi.PtInRegion(region, 0, 8))):
                            clear += 1
                    else:
                        assert not masked, "Unaffected tile was clipped"
                if covered == clear == columns:
                    break
            time.sleep(.03)
        else:
            raise AssertionError(("Address suggestions obscured", popups, covered, clear))
        if resize:
            # Narrow the results to one line, then restore them without
            # dismissing the popup. The former cutout must not remain blank.
            key(ord("Z"))
            for _ in range(65):
                tiles, visible = children()
                assert tiles == before
                short = [rect for h, rect in visible.items() if h not in page]
                if (len(short) == 1 and short[0][3] <= min(box[1] for box in tiles.values())
                        and all(not ui.GetWindowRgn(h, region) for h in tiles)):
                    break
                time.sleep(.03)
            else:
                raise AssertionError("A shorter address list left a cutout")
            key(0x08)
            for _ in range(65):
                tiles, visible = children()
                assert tiles == before
                if (visible.keys() - page.keys() and
                        sum(bool(ui.GetWindowRgn(h, region)) for h in tiles) == covered):
                    break
                time.sleep(.03)
            else:
                raise AssertionError("Expanding the address list did not restore its cutout")
        key(0x1B)
        for _ in range(65):
            tiles, visible = children()
            if tiles == before and not (visible.keys() - page.keys()) and all(
                    not ui.GetWindowRgn(h, region) for h in tiles):
                return {"covered": covered, "restored": len(tiles), "resized": resize}
            time.sleep(.03)
        raise AssertionError("Escape did not restore the full WebViews")
    finally:
        gdi.DeleteObject(region)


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
        (frame / "tab.png").write_bytes(Path("assets/sakura-tab.png").read_bytes())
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
        if keyboard:
            script = "tests/windows-keyboard.mjs"
        if spaces:
            script = "tests/windows-spaces.mjs"
        with subprocess.Popen(["node", script] + (["--scenes"] if scenes else []), stdin=subprocess.PIPE,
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
                omnibox = {}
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
                        if spaces and view in ("grade", "unica", "direita", "duas","assimetrica","cinema","conversa"):
                            # The new equal-width layout has three panels directly
                            # below the address field, unlike the stacked layout.
                            columns = 3 if view in ("cinema","conversa") else min(2, len(target["boxes"]))
                            top = min(b["y"] for b in target["boxes"])
                            assert sum(b["y"] == top for b in target["boxes"]) == columns
                            omnibox[view] = assert_omnibox(
                                handles[0], pi.pid, desktop, len(target["boxes"]), columns=columns, resize=view == "grade")
                            print("OK sugestões de endereço", view, omnibox[view], flush=True)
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
                if integrated and not keyboard:
                    assert len(layouts) == (3 if scenes else len(views) - 1 if spaces else 9)
                    report["layouts"] = layouts
                report["images"] = hashes
                if spaces:
                    assert set(omnibox) == {"grade", "unica", "direita", "duas","assimetrica","cinema","conversa"}
                    report["omnibox"] = omnibox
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
            with test_registration(folder):
                report = session(folder, session_name, desktop)
                if isolated_host:
                    report["temporaryHostName"] = True
                    report["nativeHostSHA256"] = sha256(panel_binary)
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
                                      ("windows-integrated.mjs", "player.mjs", "movie-fixture.mjs", "workspace.mjs")})
        if spaces:
            out = Path("artifacts") / ("spaces-dev" if dev else "spaces-windows")
            report["scripts"]["windows-spaces.mjs"] = sha256(Path("tests/windows-spaces.mjs"))
        if scenes:
            out = Path("artifacts") / ("cenas-dev" if dev else "cenas-windows")
            report["scripts"]["windows-scenes.mjs"] = sha256(Path("tests/windows-scenes.mjs"))
        if keyboard:
            out=Path("artifacts") / ("keyboard-dev" if dev else "keyboard-windows")
            report["scripts"]["windows-keyboard.mjs"] = sha256(Path("tests/windows-keyboard.mjs"))
        out.mkdir(exist_ok=True, parents=True)
        for view in report["images"]:
            image = folder / ("janela-" + view + ".png")
            (out / image.name).write_bytes(image.read_bytes())
        (out / "windows-panel.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
        count = len(report["inputs"]) if keyboard else len(views)
        print("OK", count, "Windows checks, test browser closed and package inventory verified")
