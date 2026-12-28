"""Observe the network utility of a single disposable browser process."""
from pathlib import Path
import json
import sys
import time

from netlog import sha256

NETWORK = "--utility-sub-type=network.mojom.NetworkService"
SANDBOX = "--service-sandbox-type=network"


def appcontainer(pid):
    import ctypes as c
    from ctypes import wintypes as w
    kernel = c.WinDLL("kernel32", use_last_error=True)
    adv = c.WinDLL("advapi32", use_last_error=True)
    kernel.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]
    kernel.OpenProcess.restype = w.HANDLE
    kernel.CloseHandle.argtypes = [w.HANDLE]
    adv.OpenProcessToken.argtypes = [w.HANDLE, w.DWORD, c.POINTER(w.HANDLE)]
    adv.GetTokenInformation.argtypes = [w.HANDLE, c.c_int, w.LPVOID, w.DWORD, c.POINTER(w.DWORD)]
    proc = kernel.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not proc:
        raise c.WinError(c.get_last_error())
    token = w.HANDLE()
    try:
        if not adv.OpenProcessToken(proc, 8, c.byref(token)):  # TOKEN_QUERY
            raise c.WinError(c.get_last_error())
        value, count = w.DWORD(), w.DWORD()
        # TokenIsAppContainer, on the primary token of the tested utility.
        if not adv.GetTokenInformation(token, 29, c.byref(value), c.sizeof(value), c.byref(count)):
            raise c.WinError(c.get_last_error())
        return count.value == c.sizeof(value) and value.value == 1
    finally:
        if token:
            kernel.CloseHandle(token)
        kernel.CloseHandle(proc)


def windows(pid):
    import psutil
    for child in psutil.Process(pid).children():
        try:
            args = child.cmdline()
            if NETWORK in args:
                return {"networkType": SANDBOX in args, "appContainer": appcontainer(child.pid)}
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue


def linux(pid):
    # A sandboxed utility can be a zygote child. Visit only descendants of the
    # temporary browser. Chromium may rewrite its argv into a single string.
    queue, visited = [pid], set()
    while queue and len(visited) < 500:
        current = queue.pop()
        if current in visited:
            continue
        visited.add(current)
        folder = Path("/proc") / str(current)
        try:
            cmd = (folder / "cmdline").read_bytes().decode(errors="replace").replace("\0", " ").split()
            if NETWORK in cmd:
                fields = dict(line.split(":", 1) for line in (folder / "status").read_text().splitlines()
                              if ":" in line)
                return {"networkType": SANDBOX in cmd, "seccomp": fields["Seccomp"].strip() == "2",
                        "noNewPrivileges": fields["NoNewPrivs"].strip() == "1"}
            for listing in (folder / "task").glob("*/children"):
                try:
                    queue.extend(int(p) for p in listing.read_text().split())
                except (FileNotFoundError, ProcessLookupError, PermissionError):
                    pass
        except (FileNotFoundError, ProcessLookupError, PermissionError):
            pass


def check(pid):
    start = time.monotonic()
    while time.monotonic() - start < 15:
        found = windows(pid) if sys.platform == "win32" else linux(pid)
        if found:
            print("Network Service", found, flush=True)
            if not all(found.values()):
                raise RuntimeError("Network service is missing its sandbox")
            return found
        time.sleep(.25)
    raise RuntimeError("Network service was not visible in the temporary browser")


def attach(report, snapshots, duration, root, script):
    # Preserve a failed observation in the original NetLog if another check failed.
    name = "network-gui" + (f"-{duration}s" if duration != 60 else "") + ".json"
    target = Path("artifacts") / name
    report.update(service=snapshots, receiptSHA256=sha256(root / "BUILD.json"),
                  sources={p.name: sha256(p) for p in [Path(__file__), Path(script), Path(__file__).with_name("netlog.py")]})
    target.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf8")
