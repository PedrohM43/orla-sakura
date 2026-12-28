"""Check Win32 icons on the packaged application's own test window only."""
import ctypes as c
from ctypes import wintypes as w
from pathlib import Path
from PIL import Image, ImageChops, ImageStat


def rendered(hicon, size):
    ui = c.WinDLL("user32", use_last_error=True)
    gdi = c.WinDLL("gdi32", use_last_error=True)
    gdi.CreateCompatibleDC.restype = w.HDC
    gdi.CreateBitmap.restype = w.HBITMAP
    gdi.SelectObject.restype = w.HANDLE
    dc = w.HDC(gdi.CreateCompatibleDC(None))
    bitmap = w.HBITMAP(gdi.CreateBitmap(size, size, 1, 32, None))
    old = w.HANDLE(gdi.SelectObject(dc, bitmap))
    try:
        assert gdi.PatBlt(dc, 0, 0, size, size, 0x00000042)
        assert ui.DrawIconEx(dc, 0, 0, w.HICON(hicon), size, size, 0, None, 3)
        buf = c.create_string_buffer(size * size * 4)
        assert gdi.GetBitmapBits(bitmap, len(buf), buf)
        return Image.frombytes("RGB", (size, size), buf.raw, "raw", "BGRX")
    finally:
        gdi.SelectObject(dc, old)
        gdi.DeleteObject(bitmap)
        gdi.DeleteDC(dc)


def check_window_icon(handle, root, save_to=None):
    ui = c.WinDLL("user32", use_last_error=True)
    ui.SendMessageTimeoutW.argtypes = [w.HWND, w.UINT, w.WPARAM, w.LPARAM, w.UINT, w.UINT, c.POINTER(c.c_size_t)]
    ui.GetClassLongPtrW.argtypes = [w.HWND, c.c_int]
    ui.GetClassLongPtrW.restype = c.c_size_t
    shell = c.WinDLL("shell32", use_last_error=True)
    shell.ExtractIconExW.argtypes = [w.LPCWSTR, c.c_int, c.POINTER(w.HICON), c.POINTER(w.HICON), w.UINT]
    errors = {}
    for size, kind, key in [(32, 1, -14), (16, 0, -34)]:
        reference = Image.open(root / "extension" / f"icon{size}.png").convert("RGBA")
        target = Image.new("RGB", (size, size))
        target.paste(reference, mask=reference.getchannel("A"))
        def compare(icon, name):
            result = rendered(icon, size)
            if save_to:
                result.save(Path(save_to) / f"orla-icon-{name}-{size}.png")
            errors[f"{name}-{size}"] = round(sum(ImageStat.Stat(ImageChops.difference(result, target)).mean) / 3, 2)
        for file, name in [(root / "Orla.exe", "launcher"), (root / "runtime/chrome.exe", "browser")]:
            large, small = w.HICON(), w.HICON()
            assert shell.ExtractIconExW(str(file), 0, c.byref(large), c.byref(small), 1) in (1, 2) and large and small
            try:
                compare(large.value if size == 32 else small.value, name)
            finally:
                ui.DestroyIcon(large)
                ui.DestroyIcon(small)
        msg = c.c_size_t()
        assert ui.SendMessageTimeoutW(handle, 0x7F, kind, 0, 2, 2500, c.byref(msg))
        displayed = msg.value or ui.GetClassLongPtrW(handle, key)
        if displayed:
            compare(displayed, "window")
    print("Orla icon mean pixel error", errors, flush=True)
    assert all(error < 14 for error in errors.values()), errors
    return errors
