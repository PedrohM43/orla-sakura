"""Capture the Orla test windows in their actual screen positions.

A non-interactive test desktop is not composited by DWM. Print each owned
window into a memory DC in native Z order, never read the live desktop.
"""
from ctypes import wintypes as w
import ctypes as c
from PIL import Image


def capture_pair(handles, filename):
    ui = c.WinDLL("user32", use_last_error=True)
    gdi = c.WinDLL("gdi32", use_last_error=True)
    ui.GetDC.restype = w.HDC
    gdi.CreateCompatibleDC.restype = w.HDC
    gdi.CreateCompatibleBitmap.restype = w.HBITMAP
    gdi.SelectObject.restype = w.HANDLE
    assert len(handles) in (2, 4)
    boxes = []
    for hwnd in reversed(handles):
        box = w.RECT()
        assert ui.GetWindowRect(w.HWND(hwnd), c.byref(box))
        boxes.append((w.HWND(hwnd), box))
    left = min(box.left for _, box in boxes)
    top = min(box.top for _, box in boxes)
    width = max(box.right for _, box in boxes) - left
    height = max(box.bottom for _, box in boxes) - top
    assert 0 < width < 5000 and 0 < height < 5000
    source = w.HDC(ui.GetDC(boxes[0][0]))

    def create(width, height):
        dc = w.HDC(gdi.CreateCompatibleDC(source))
        bitmap = w.HBITMAP(gdi.CreateCompatibleBitmap(source, width, height))
        return dc, bitmap, w.HANDLE(gdi.SelectObject(dc, bitmap))

    def release(dc, bitmap, old):
        gdi.SelectObject(dc, old)
        gdi.DeleteObject(bitmap)
        gdi.DeleteDC(dc)

    canvas, frame, previous = create(width, height)
    try:
        assert gdi.PatBlt(canvas, 0, 0, width, height, 0x00000042)
        for hwnd, box in boxes:
            dx, dy = box.right - box.left, box.bottom - box.top
            dc, bmp, old = create(dx, dy)
            try:
                assert ui.PrintWindow(hwnd, dc, 2)
                assert gdi.BitBlt(canvas, box.left - left, box.top - top, dx, dy, dc, 0, 0, 0x00CC0020)
            finally:
                release(dc, bmp, old)
        buf = c.create_string_buffer(width * height * 4)
        assert gdi.GetBitmapBits(frame, len(buf), buf)
        Image.frombytes("RGB", (width, height), buf.raw, "raw", "BGRX").save(filename)
    finally:
        release(canvas, frame, previous)
        ui.ReleaseDC(boxes[0][0], source)
