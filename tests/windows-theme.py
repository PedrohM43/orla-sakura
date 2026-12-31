"""Verify tab and toolbar colours in the actual Windows renderer on a private desktop."""
import ctypes as c
from ctypes import wintypes as w
import json
import os
from pathlib import Path
import runpy
import subprocess
import tempfile
import time
from PIL import Image

panel=runpy.run_path(str(Path(__file__).with_name("windows-panel.py")))
ui,kernel=panel["ui"],panel["kernel"]
launch=panel["launch"]
binary=panel["binary"]


def capture(folder, name, desktop):
    profile=folder / "profile"
    frame=profile / "Orla-Sakura-Frame"
    frame.mkdir(parents=True)
    (frame/"manifest.json").write_bytes(Path("assets/sakura-frame.json").read_bytes())
    (frame/"tab.png").write_bytes(Path("assets/sakura-tab.png").read_bytes())
    pages=[]
    for number in range(3):
        file=folder / f"demo{number}.html"
        file.write_text(f"<!doctype html><title>Orla · {number}</title><h1>Página {number}</h1>",encoding="utf8")
        pages.append(file.as_uri())
    args=[str(binary),"--user-data-dir="+str(profile),"--load-extension="+str(frame),
          *json.loads(Path("core/flags.json").read_text()),
          "--disable-gpu-compositing","--window-size=1200,700","--force-device-scale-factor=1",
          *pages]
    si=panel["Startup"](cb=c.sizeof(panel["Startup"]),desktop="WinSta0\\"+name)
    pi=panel["ProcessInfo"]()
    command=c.create_unicode_buffer(subprocess.list2cmdline(args))
    if not kernel.CreateProcessW(str(binary), command, None, None, False, 0, None, str(binary.parent),
                                 c.byref(si), c.byref(pi)):
        raise c.WinError(c.get_last_error())
    kernel.CloseHandle(w.HANDLE(pi.thread))
    handle=w.HANDLE(pi.process)
    try:
        for _ in range(150):
            time.sleep(.1)
            windows=panel["windows"](desktop,pi.pid)
            if windows:
                break
        assert len(windows)==1
        time.sleep(1.4)
        dest=Path("artifacts/tab-indicator.png")
        dest.parent.mkdir(exist_ok=True)
        assert launch["snapshot"](windows[0],dest,validate=lambda img:img.width > 950)
        with Image.open(dest) as img:
            assert img.getpixel((11,48))==(16,11,24)
            assert img.getpixel((176,7))==(223,170,255)
            assert img.getpixel((176,20))[2]>90
            assert all(img.getpixel((x,7))==(24,17,34) for x in [401,620])
            print("OK faixa lilás na primeira aba, duas abas inativas e barra de ferramentas Sakura")
        # Send only to the disposable Chromium window on the test desktop.
        point = 389 | (19 << 16)
        for message, button in ((0x200, 0), (0x201, 1), (0x202, 0)):
            assert ui.PostMessageW(windows[0], message, button, point)
        other = dest.with_name("tab-indicator-selected.png")
        for _ in range(20):
            time.sleep(.12)
            if launch["snapshot"](windows[0], other,
                    validate=lambda img: img.width > 950 and img.getpixel((401,7)) == (223,170,255)):
                break
        else:
            raise AssertionError("A aba selecionada não mudou de cor")
        with Image.open(other) as img:
            assert img.getpixel((176,7)) == (24,17,34)
            assert img.getpixel((620,7)) == (24,17,34)
        print("OK faixa segue a aba selecionada no Chromium")
    finally:
        for window in panel["windows"](desktop,pi.pid):
            ui.PostMessageW(window,0x10,0,0)
        if kernel.WaitForSingleObject(handle,12000)!=0:
            kernel.TerminateProcess(handle,1)
            raise RuntimeError("Test browser did not exit cleanly")
        kernel.CloseHandle(handle)


if __name__=="__main__":
    with tempfile.TemporaryDirectory(prefix="orla-frame-",ignore_cleanup_errors=True) as tmp:
        name="OrlaFrame"+os.urandom(8).hex()
        desktop=launch["create_test_desktop"](name)
        assert desktop
        previous=ui.GetThreadDesktop(kernel.GetCurrentThreadId())
        try:
            assert previous and ui.SetThreadDesktop(w.HANDLE(desktop))
            capture(Path(tmp), name, desktop)
        finally:
            ui.SetThreadDesktop(w.HANDLE(previous))
            ui.CloseDesktop(desktop)
