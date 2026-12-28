"""Check CredUI cancellation on a disposable Windows desktop. No real credential, host registration or API request."""
import argparse
import ctypes as ct
import ctypes.wintypes as wt
import hashlib
import json
import msvcrt
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]


class StartupInfo(ct.Structure):
    _fields_ = [
        ("cb",wt.DWORD), ("reserved",wt.LPWSTR), ("desktop",wt.LPWSTR), ("title",wt.LPWSTR),
        ("dims",wt.DWORD*7), ("flags",wt.DWORD), ("show",wt.WORD),
        ("reserved2",wt.WORD), ("data",ct.c_void_p), ("handles",wt.HANDLE*3)
    ]


class ProcessInfo(ct.Structure):
    _fields_ = [("process",wt.HANDLE), ("thread",wt.HANDLE), ("pid",wt.DWORD), ("tid",wt.DWORD)]


def run(exe):
    ui = ct.WinDLL("user32",use_last_error=True)
    kernel = ct.WinDLL("kernel32",use_last_error=True)
    callback = ct.WINFUNCTYPE(wt.BOOL,wt.HWND,wt.LPARAM)
    ui.CreateDesktopW.restype = wt.HANDLE
    ui.EnumDesktopWindows.argtypes = [wt.HANDLE,callback,wt.LPARAM]
    ui.CloseDesktop.argtypes = [wt.HANDLE]
    ui.IsWindowVisible.argtypes = [wt.HWND]
    ui.GetWindowThreadProcessId.argtypes = [wt.HWND,ct.POINTER(wt.DWORD)]
    ui.PostMessageW.argtypes = [wt.HWND,wt.UINT,wt.WPARAM,wt.LPARAM]
    kernel.WaitForSingleObject.argtypes = [wt.HANDLE,wt.DWORD]
    kernel.CloseHandle.argtypes = [wt.HANDLE]
    kernel.TerminateProcess.argtypes = [wt.HANDLE,wt.UINT]
    proc = ProcessInfo()
    name = "OrlaMuseQA" + str(os.getpid())
    desktop = ui.CreateDesktopW(name,None,None,0,0x01ff,None)
    if not desktop:
        raise ct.WinError(ct.get_last_error())
    seen = set()

    @callback
    def stop(hwnd, _):
        pid = wt.DWORD()
        ui.GetWindowThreadProcessId(hwnd,ct.byref(pid))
        if pid.value == proc.pid and ui.IsWindowVisible(hwnd) and hwnd not in seen:
            if ui.PostMessageW(hwnd,0x0010,0,0):
                seen.add(hwnd)
        return True

    try:
        with tempfile.TemporaryFile() as src, tempfile.TemporaryFile() as dst, open(os.devnull,"wb") as null:
            msg = b'{"op":"connect"}'
            src.write(struct.pack("<I",len(msg)) + msg)
            src.seek(0)
            startup = StartupInfo()
            startup.cb = ct.sizeof(startup)
            startup.desktop = "WinSta0\\"+name
            startup.flags = 0x100
            for i,f in enumerate((src,dst,null)):
                os.set_inheritable(f.fileno(),True)
                startup.handles[i] = msvcrt.get_osfhandle(f.fileno())
            origin = json.loads((ROOT/"extensions/identity.json").read_text())["id"]
            cmd = ct.create_unicode_buffer(subprocess.list2cmdline([str(exe),"chrome-extension://"+origin+"/","--parent-window=0"]))
            if not kernel.CreateProcessW(str(exe),cmd,None,None,True,0x08000000,None,str(exe.parent),ct.byref(startup),ct.byref(proc)):
                raise ct.WinError(ct.get_last_error())
            kernel.CloseHandle(proc.thread)
            try:
                end = time.monotonic()+18
                while kernel.WaitForSingleObject(proc.process,100) != 0:
                    if time.monotonic() > end:
                        raise TimeoutError("Prompt did not close")
                    ui.EnumDesktopWindows(desktop,stop,0)
            finally:
                if kernel.WaitForSingleObject(proc.process,100) != 0:
                    kernel.TerminateProcess(proc.process,1)
                    kernel.WaitForSingleObject(proc.process,5000)
                kernel.CloseHandle(proc.process)
            dst.seek(0)
            data = dst.read()
            assert len(data)>4 and struct.unpack("<I",data[:4])[0] == len(data)-4
            result = json.loads(data[4:])
            assert result == {"type":"error","code":"cancelled"} and seen, result
    finally:
        ui.CloseDesktop(desktop)
    report={"os":"windows","helperSHA256":hashlib.sha256(exe.read_bytes()).hexdigest(),
            "dialogCancelled":True,"request":"connect only","ok":True}
    (ROOT/"artifacts").mkdir(exist_ok=True)
    (ROOT/"artifacts/muse-prompt.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf8")
    print("OK Native credential prompt cancelled without a key or external request.")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--package",type=Path,default=ROOT/"target/release")
    run((parser.parse_args().package/"orla-muse.exe").resolve(strict=True))
