"""Apply Orla's primary icon to the verified unsigned Windows distribution.

Use the resource compiler API only on our fresh staging copy. Never run on
the installed browser, the original archive or an arbitrary engine build.
"""
import ctypes as c
from ctypes import wintypes as w
import hashlib
import json
from pathlib import Path
import struct
import sys

UPSTREAM = {
    "chrome.exe": ("360e46e0f5808ca6b47d072883c485b964a632cc4031bdff412be46a18ab21f3", c.c_wchar_p("IDR_MAINFRAME")),
    "chrome.dll": ("a01b0f915cc40a118cd246354c604e6d8d3c09ffac5981128906d8adcdc717f1", c.c_void_p(101)),
}
ROOT = Path(__file__).resolve().parent.parent


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def apply_icon(staging):
    staging = staging.resolve(strict=True)
    if staging.parent != ROOT / "release" or not staging.name.startswith(".pack-"):
        raise ValueError("Expected a new Windows staging directory")
    pinned = json.loads((ROOT / "core/windows-network.json").read_bytes())
    # Explorer reads the executable. Chromium sets the active window icon
    # separately, using the equivalent icon group in its resource library.
    for filename, (expected, group_name) in UPSTREAM.items():
        image = staging / "runtime" / filename
        if (image.resolve(strict=True) != image or image.stat().st_nlink != 1
                or digest(image) != expected):
            raise ValueError("Unrecognized Windows runtime")
        update_resources(image, group_name)
        actual = digest(image)
        if actual != pinned[filename]:
            raise ValueError(f"Recheck the branded {filename} digest: {actual}")


def update_resources(image, group_name):
    # In both pinned images the browser group uses RT_ICONs 1–7 (en-US).
    # Keep document icons and the incognito indicator separate.
    icon = (ROOT / "assets/orla.ico").read_bytes()
    if struct.unpack_from("<HHH", icon) != (0, 1, 5):
        raise ValueError("Expected the five Orla icon sizes")
    group = bytearray(icon[:6])
    entries = []
    for i, size in enumerate((16, 32, 48, 128, 256)):
        pos = 6 + 16 * i
        width, height, _, _, _, depth, length, start = struct.unpack_from("<BBBBHHII", icon, pos)
        if (width or 256) != size or width != height or depth != 32 or start + length > len(icon):
            raise ValueError("Invalid Orla icon")
        payload = icon[start:start + length]
        group.extend(icon[pos:pos + 12] + struct.pack("<H", i + 1))
        entries.append((3, c.c_void_p(i + 1), payload))
    entries.append((14, group_name, bytes(group)))
    lib = c.WinDLL("kernel32", use_last_error=True)
    lib.BeginUpdateResourceW.argtypes = [w.LPCWSTR, w.BOOL]
    lib.BeginUpdateResourceW.restype = w.HANDLE
    lib.UpdateResourceW.argtypes = [w.HANDLE, w.LPVOID, w.LPVOID, w.WORD, w.LPVOID, w.DWORD]
    lib.EndUpdateResourceW.argtypes = [w.HANDLE, w.BOOL]
    handle = lib.BeginUpdateResourceW(str(image), False)
    if not handle:
        raise c.WinError(c.get_last_error())
    try:
        for kind, name, payload in entries:
            if not lib.UpdateResourceW(handle, kind, name, 1033, payload, len(payload)):
                raise c.WinError(c.get_last_error())
    except BaseException:
        lib.EndUpdateResourceW(handle, True)
        raise
    if not lib.EndUpdateResourceW(handle, False):
        raise c.WinError(c.get_last_error())


if __name__ == "__main__":
    apply_icon(Path(sys.argv[1]))
