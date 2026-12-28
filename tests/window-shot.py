"""Capture only the Orla test client on a dedicated Xvfb display. No desktop capture."""
import ctypes as c
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path


def owned(profile):
    display = re.fullmatch(r":(\d+)", os.environ.get("DISPLAY", ""))
    assert display and os.getuid() != 0
    server = Path("/proc") / Path("/tmp/.X" + display[1] + "-lock").read_text().strip()
    assert server.stat().st_uid == os.getuid() and (server / "comm").read_text().strip() == "Xvfb"
    assert profile.parent == Path(tempfile.gettempdir()).resolve() and profile.name.startswith("orla-side-window-")
    assert profile.stat().st_uid == os.getuid() and profile.is_dir()
    xid = int(subprocess.check_output(["xdotool", "getwindowfocus"], timeout=8))
    raw = subprocess.check_output(["xprop", "-id", str(xid), "_NET_WM_PID"], text=True, timeout=8)
    owner = Path("/proc") / str(int(raw.split("=")[-1]))
    assert owner.stat().st_uid == os.getuid()
    assert (owner / "exe").resolve() == Path(os.environ["ORLA_ENGINE"]).resolve()
    # Chromium on Linux can expose a single space-separated process title.
    # Profile names here come from mkdtemp and have no spaces.
    args = b" " + (owner / "cmdline").read_bytes().replace(b"\0", b" ") + b" "
    assert b" " + os.fsencode("--user-data-dir=" + str(profile)) + b" " in args
    assert b" --host-resolver-rules=MAP * ~NOTFOUND " in args
    return xid


def capture(profile, name):
    if not __debug__:
        raise RuntimeError("Enable Python assertions")
    if name not in {"leitura", "previa", "aplicativos", "divisao", "nativa"}:
        raise ValueError("Unexpected preview")
    xid = owned(profile)
    gdk = c.CDLL("libgdk-3.so.0")
    pix = c.CDLL("libgdk_pixbuf-2.0.so.0")

    def fn(lib, func, result, *args):
        method = getattr(lib, func)
        method.restype = result
        method.argtypes = list(args)
        return method

    ptr, num, text = c.c_void_p, c.c_int, c.c_char_p
    assert fn(gdk, "gdk_init_check", num, ptr, ptr)(None, None)
    display = fn(gdk, "gdk_display_get_default", ptr)()
    assert display
    window = fn(gdk, "gdk_x11_window_foreign_new_for_display", ptr, ptr, c.c_ulong)(display, xid)
    assert window
    width = fn(gdk, "gdk_window_get_width", num, ptr)(window)
    height = fn(gdk, "gdk_window_get_height", num, ptr)(window)
    assert 1100 <= width <= 1900 and 700 <= height <= 1150
    assert xid == owned(profile)
    frame = fn(gdk, "gdk_pixbuf_get_from_window", ptr, ptr, num, num, num, num)(window, 0, 0, width, height)
    assert frame
    out = Path("artifacts") / ("janela-" + name + ".png")
    assert not out.is_symlink()
    save = fn(pix, "gdk_pixbuf_savev", num, ptr, text, text, ptr, ptr, ptr)
    if not save(frame, os.fsencode(out), b"png", None, None, None):
        raise RuntimeError("Could not save the test window")
    print("OK", out.name, width, height)


if __name__ == "__main__":
    capture(Path(sys.argv[1]).resolve(), sys.argv[2])
