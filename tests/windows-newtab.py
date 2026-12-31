"""Exercise the real Chromium new-tab notice on a private Win32 test desktop.
Only the test's newly created profile can receive input. No copied preferences,
registry changes, global keystrokes, writes to Secure Preferences or CDP.
"""
import ctypes as c
from ctypes import wintypes as w
from hashlib import sha256
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import tempfile
import time

import psutil

if not __debug__:
    raise RuntimeError("Run the Windows checks without -O")
fixture = runpy.run_path(str(Path(__file__).with_name("windows-panel.py")))
ui, kernel = fixture["ui"], fixture["kernel"]
Startup, ProcessInfo = fixture["Startup"], fixture["ProcessInfo"]
windows, launch = fixture["windows"], fixture["launch"]
package = Path(os.environ.get("ORLA_TEST_PACKAGE", "release/Orla")).resolve()
binary = package / "runtime/chrome.exe"
identity = json.loads(Path("extensions/identity.json").read_bytes())
app = identity["id"]
current = json.loads((package / "extension/manifest.json").read_bytes())
preview = any((package / "painel").glob("org.orla.painel.*.json"))
# Deliberately fixed: this is the user's original data location, independent
# of the candidate's marketing name or version.
channel = "Orla-Cenas-080" if preview else "Orla"


def record(profile):
    prefs = json.loads((profile / "Default/Secure Preferences").read_bytes())
    return prefs["extensions"]["settings"][app]


def title(hwnd):
    buf = c.create_unicode_buffer(256)
    ui.GetWindowTextW(hwnd, buf, len(buf))
    return buf.value


def start(args, name, home):
    si = Startup(cb=c.sizeof(Startup), desktop="WinSta0\\" + name)
    pi = ProcessInfo()
    command = c.create_unicode_buffer(subprocess.list2cmdline(args))
    env = dict(os.environ, LOCALAPPDATA=str(home))
    block = c.create_unicode_buffer("\0".join(k + "=" + v for k, v in sorted(env.items())) + "\0")
    if not kernel.CreateProcessW(args[0], command, None, None, False, 0x400, block,
                                 str(Path(args[0]).parent), c.byref(si), c.byref(pi)):
        raise c.WinError(c.get_last_error())
    kernel.CloseHandle(w.HANDLE(pi.thread))
    handle = w.HANDLE(pi.process)
    try:
        if Path(args[0]) == binary:
            return psutil.Process(pi.pid)
        assert kernel.WaitForSingleObject(handle, 60000) == 0, "Launcher timed out"
    finally:
        kernel.CloseHandle(handle)
    for _ in range(60):
        for p in psutil.process_iter(["name", "exe", "cmdline"]):
            if p.info["name"] != "chrome.exe" or not p.info["exe"]:
                continue
            if Path(p.info["exe"]) != binary:
                continue
            cmd = p.info["cmdline"] or []
            if ("--user-data-dir=" + str(home / channel / "pessoal") in cmd
                    and not any(a.startswith("--type=") for a in cmd)):
                return p
        time.sleep(.1)
    raise AssertionError("The candidate did not reuse the expected data directory")


def exercise(desktop, name, home, step, action, addon=None):
    profile = home / channel / "pessoal"
    if addon:
        flags = json.loads(Path("core/flags.json").read_bytes())
        args = [str(binary), "--user-data-dir=" + str(profile), "--load-extension=" + str(addon),
                *flags, "--host-resolver-rules=MAP * ~NOTFOUND", "--disable-gpu-compositing",
                "--window-size=1440,925", "--window-position=0,0", "--force-device-scale-factor=1",
                "chrome://newtab/"]
    else:
        args = [str(package / "Orla.exe"), "pessoal"]
    proc = start(args, name, home)
    assert Path(proc.exe()) == binary and "--user-data-dir=" + str(profile) in proc.cmdline()

    def click(hwnd, x, y, notice=False):
        assert proc.is_running() and hwnd in windows(desktop, proc.pid, notice)
        assert "--user-data-dir=" + str(profile) in proc.cmdline()
        pt = x | (y << 16)
        assert ui.PostMessageW(hwnd, 0x201, 1, pt)
        assert ui.PostMessageW(hwnd, 0x202, 0, pt)

    try:
        opened = False
        asked = False
        ready = None
        restored = step == "restored"
        expected = ("Nova guia", "Nova aba - Chromium") if restored else ("Nova aba · Orla", "Pessoal · Orla")
        if restored:
            assert not any(a.endswith("inicio-orla.html") for a in proc.cmdline())
        deadline = time.monotonic() + 32
        while time.monotonic() < deadline:
            assert proc.is_running()
            notices = windows(desktop, proc.pid, notice=True)
            pages = windows(desktop, proc.pid)
            if notices:
                assert len(notices) == 1 and action in ("keep", "restore", "dismiss"), step
                asked = True
                time.sleep(.5)
                popup = notices[0]
                rect = w.RECT()
                assert ui.GetClientRect(w.HWND(popup), c.byref(rect))
                assert (rect.right, rect.bottom) == (462, 160), (rect.right, rect.bottom)
                assert windows(desktop, proc.pid, notice=True) == [popup]
                if action == "dismiss":
                    assert ui.PostMessageW(popup, 0x10, 0, 0)
                else:
                    # Only the QA window titled "Você quis modificar esta página?".
                    click(popup, 380 if action == "keep" else 198, 113, True)
                time.sleep(1.2)
                assert not windows(desktop, proc.pid, notice=True)
                break
            if len(pages) == 1 and title(pages[0]).startswith(expected):
                ready = ready or time.monotonic()
                if not opened and time.monotonic() - ready > 1.8:
                    click(pages[0], 290, 20)
                    opened = True
                if opened and time.monotonic() - ready >= 6:
                    if not restored:
                        assert title(pages[0]).startswith("Nova aba · Orla"), title(pages[0])
                    break
            time.sleep(.1)
        else:
            raise AssertionError((step, [title(h) for h in windows(desktop, proc.pid)]))
        assert asked == bool(action), (step, action, asked)
    finally:
        for win in windows(desktop, proc.pid):
            ui.PostMessageW(win, 0x10, 0, 0)
        proc.wait(timeout=22)
    entry = record(profile)
    confirmed = entry.get("ack_ntp_bubble") is True
    off = bool(entry.get("disable_reasons"))
    print(step, "aviso", asked, "confirmado", confirmed, "desativado", off, flush=True)
    assert confirmed == (step in ("keep", "upgrade", "restart"))
    assert off == (step in ("restore", "restored"))
    if not addon:
        assert Path(entry["path"]) == package / "extension"
    return dict(step=step, asked=asked, confirmed=confirmed, disabled=off)


def fresh(home):
    profile = home / channel / "pessoal"
    (profile / "Default").mkdir(parents=True)
    (profile / "Default/Preferences").write_bytes(Path("core/preferences.json").read_bytes())
    state = json.loads(Path("core/local-state.json").read_bytes())
    state["hardware_acceleration_mode"] = {"enabled": False}
    (profile / "Local State").write_text(json.dumps(state), encoding="utf8")


def run():
    results = []
    original = Path(os.environ["ORLA_PREVIOUS_EXTENSION"]).resolve()
    previous = json.loads((original / "manifest.json").read_bytes())
    assert identity["key"] == current["key"] == previous["key"]
    assert current["version"] != previous["version"]
    assert current["chrome_url_overrides"]["newtab"] == previous["chrome_url_overrides"]["newtab"]
    with tempfile.TemporaryDirectory(prefix="orla-qa-ntp-") as folder:
        base = Path(folder).resolve()
        previous_copy = base / "previous/extension"
        shutil.copytree(original, previous_copy, ignore=shutil.ignore_patterns("_metadata", "ublock"))
        name = "OrlaNewTab" + os.urandom(16).hex()
        desktop = launch["create_test_desktop"](name)
        if not desktop:
            raise c.WinError(c.get_last_error())
        try:
            keep, undo = base / "keep", base / "revert"
            fresh(keep)
            fresh(undo)
            for home, step, action in [
                (keep, "dismiss", "dismiss"),
                (keep, "keep", "keep"),
                (keep, "upgrade", None),
                (keep, "restart", None),
                (undo, "restore", "restore"),
                (undo, "restored", None),
            ]:
                results.append(exercise(desktop, name, home, step, action, previous_copy if action else None))
        finally:
            ui.CloseDesktop(desktop)
    proof = dict(ok=True, channel=channel, previous=previous["version"], candidate=current["version"],
                 receipt=sha256((package / "BUILD.json").read_bytes()).hexdigest(), results=results)
    Path("artifacts").mkdir(exist_ok=True)
    Path("artifacts/windows-newtab.json").write_text(json.dumps(proof, indent=2) + "\n", encoding="utf8")
    print("OK escolhas do Chromium preservadas na atualização e na reabertura.")


if __name__ == "__main__":
    run()
