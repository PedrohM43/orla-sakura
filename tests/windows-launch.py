"""Start the packaged launcher with a fresh temporary profile, check its window, close that instance only."""
import ctypes
from ctypes import wintypes as wt
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
import sys
from netlog import summarize, seconds, inventory
import psutil
import service
from PIL import Image
def snapshot(handle, filename, *, validate=None, menu=None):
    # Capture the client area of this test's Chromium window, never the desktop.
    gdi=ctypes.WinDLL("gdi32",use_last_error=True)
    gdi.CreateCompatibleDC.restype=wt.HDC
    gdi.CreateCompatibleBitmap.restype=wt.HBITMAP
    gdi.SelectObject.restype=wt.HANDLE
    ui.GetDC.restype=wt.HDC
    rect=wt.RECT()
    ui.GetClientRect(wt.HWND(handle),ctypes.byref(rect))
    width=rect.right
    height=rect.bottom
    assert 0<width<=8192 and 0<height<=8192
    source=wt.HDC(ui.GetDC(wt.HWND(handle)))
    dest=wt.HDC(gdi.CreateCompatibleDC(source))
    bitmap=wt.HBITMAP(gdi.CreateCompatibleBitmap(source,width,height))
    prev=gdi.SelectObject(dest,bitmap)
    try:
        if not ui.PrintWindow(wt.HWND(handle),dest,3):raise RuntimeError('PrintWindow failed')
        if menu:
            # Chromium and its native child have separate paint surfaces.
            # Print the toolbar at its actual client offset in the same DC.
            box=wt.RECT()
            assert ui.GetWindowRect(wt.HWND(menu),ctypes.byref(box))
            origin=wt.POINT(box.left,box.top)
            assert ui.ScreenToClient(wt.HWND(handle),ctypes.byref(origin))
            state=gdi.SaveDC(dest)
            assert state
            try:
                assert gdi.SetViewportOrgEx(dest,origin.x,origin.y,None)
                assert ui.PrintWindow(wt.HWND(menu),dest,0)
            finally:
                gdi.RestoreDC(dest,state)
        mem=ctypes.create_string_buffer(width*height*4)
        gdi.GetBitmapBits(bitmap,len(mem),mem)
        img=Image.frombytes("RGB",(width,height),mem.raw,"raw","BGRX")
        img.thumbnail((1440,1000))
        if not (validate(img) if validate else img.entropy() >= 4):return False
        img.save(filename)
        return True
    finally:
        gdi.SelectObject(dest,wt.HANDLE(prev))
        gdi.DeleteObject(bitmap)
        gdi.DeleteDC(dest)
        ui.ReleaseDC(wt.HWND(handle),source)

root=Path("release/Orla-Windows-x64" if "--distribution" in sys.argv else "release/Orla-Sakura" if "--sakura" in sys.argv else "release/Orla").resolve()
exe=root/"Orla.exe"
ui=ctypes.WinDLL("user32",use_last_error=True)
callback=ctypes.WINFUNCTYPE(wt.BOOL,wt.HWND,wt.LPARAM)
ui.GetWindowThreadProcessId.argtypes=[wt.HWND,ctypes.POINTER(wt.DWORD)]
ui.GetWindowTextW.argtypes=[wt.HWND,wt.LPWSTR,ctypes.c_int]
ui.PostMessageW.argtypes=[wt.HWND,wt.UINT,wt.WPARAM,wt.LPARAM]
ui.EnumWindows.argtypes=[callback,wt.LPARAM]

def create_test_desktop(name):
    # A null SECURITY_ATTRIBUTES inherits the window station's DACL, which
    # can exclude AppContainer. Reuse only the access policy of this thread's
    # desktop at creation. No changes are made to the interactive desktop.
    class SecurityAttributes(ctypes.Structure):
        _fields_ = [("length",wt.DWORD),("descriptor",wt.LPVOID),("inherit",wt.BOOL)]
    ui.GetThreadDesktop.argtypes=[wt.DWORD]
    ui.GetThreadDesktop.restype=wt.HANDLE
    ui.GetUserObjectSecurity.argtypes=[wt.HANDLE,ctypes.POINTER(wt.DWORD),wt.LPVOID,wt.DWORD,ctypes.POINTER(wt.DWORD)]
    ui.CreateDesktopW.argtypes=[wt.LPCWSTR,wt.LPCWSTR,wt.LPVOID,wt.DWORD,wt.DWORD,ctypes.POINTER(SecurityAttributes)]
    kernel=ctypes.WinDLL("kernel32",use_last_error=True)
    src=ui.GetThreadDesktop(kernel.GetCurrentThreadId())
    if not src:raise ctypes.WinError(ctypes.get_last_error())
    field=wt.DWORD(4) # DACL_SECURITY_INFORMATION
    length=wt.DWORD()
    ui.GetUserObjectSecurity(src,ctypes.byref(field),None,0,ctypes.byref(length))
    if not 20<=length.value<=1048576:raise ctypes.WinError(ctypes.get_last_error())
    data=ctypes.create_string_buffer(length.value)
    if not ui.GetUserObjectSecurity(src,ctypes.byref(field),data,len(data),ctypes.byref(length)):
        raise ctypes.WinError(ctypes.get_last_error())
    attrs=SecurityAttributes(ctypes.sizeof(SecurityAttributes),ctypes.cast(data,wt.LPVOID),False)
    return ui.CreateDesktopW(name,None,None,0,0x01FF,ctypes.byref(attrs))

def check(home,profile,desk,name,output=Path("artifacts")):
    spaces = '--spaces' in sys.argv
    folder=home/('Orla-Cenas-080' if spaces else 'Orla')/profile
    title_prefix = 'Pessoal · Orla' if spaces else 'Nova aba · Orla'
    pref=folder/'Default'/'Preferences'
    audit='--audit' in sys.argv
    inspect='--verify-network' in sys.argv
    network=[]
    duration=seconds() if audit else 0
    command=[str(exe),profile]
    if spaces and profile == "pessoal" and "--spaces-launcher" in sys.argv:
        # The preview's own script registers only the dedicated preview host.
        # Use a fixed filename and the repo as cwd, with no user-provided args.
        command=[os.environ["COMSPEC"],"/d","/c","Abrir-Orla-Espacos.cmd"]
    # PrintWindow may return a white GPU surface on a hidden Windows desktop.
    # Only seed disposable test profiles, never change the packaged defaults.
    if (not audit and os.environ.get("ORLA_QA_SOFTWARE_PAINT") == "1"
            and not (folder / "Local State").exists()):
        state=json.loads((Path(__file__).resolve().parents[1]/"core/local-state.json").read_bytes())
        state["hardware_acceleration_mode"]={"enabled":False}
        folder.mkdir(parents=True, exist_ok=True)
        (folder/"Local State").write_text(json.dumps(state),encoding="utf8")
        print("QA: software rendering on disposable desktop",flush=True)
    if audit:
        before = inventory(root)
        pref.parent.mkdir(parents=True)
        pref.write_bytes(Path("core/preferences.json").read_bytes())
        (folder/'Local State').write_bytes(Path("core/local-state.json").read_bytes())
        netlog=home/'netlog.json'
        command=[str(root/'runtime'/'chrome.exe'),'--user-data-dir='+str(folder),'--load-extension='+str(root/'extension'),
          *json.loads(Path("core/flags.json").read_text()),'--log-net-log='+str(netlog)]
    class StartupInfo(ctypes.Structure):
        _fields_=[('cb',wt.DWORD),('lpReserved',wt.LPWSTR),('lpDesktop',wt.LPWSTR),('lpTitle',wt.LPWSTR),
                  ('dims',wt.DWORD*7),('dwFlags',wt.DWORD),('wShowWindow',wt.WORD),
                  ('cbReserved2',wt.WORD),('lpReserved2',ctypes.c_void_p),('handles',wt.HANDLE*3)]
    class ProcessInfo(ctypes.Structure):
        _fields_=[('process',wt.HANDLE),('thread',wt.HANDLE),('pid',wt.DWORD),('tid',wt.DWORD)]
    kernel=ctypes.WinDLL('kernel32',use_last_error=True)
    startup=StartupInfo()
    startup.cb=ctypes.sizeof(StartupInfo)
    startup.lpDesktop="WinSta0\\"+name
    pi=ProcessInfo()
    env=dict(os.environ,LOCALAPPDATA=str(home))
    environment=ctypes.create_unicode_buffer('\0'.join(key+'='+value for key,value in sorted(env.items()))+'\0')
    args=ctypes.create_unicode_buffer(subprocess.list2cmdline(command))
    cwd = root/"runtime" if audit else root
    if not audit and spaces and "--spaces-launcher" in sys.argv and profile == "pessoal":
        cwd = Path(__file__).resolve().parents[1]
    if not kernel.CreateProcessW(command[0],args,None,None,False,0x400,environment,str(cwd),ctypes.byref(startup),ctypes.byref(pi)):
        raise ctypes.WinError(ctypes.get_last_error())
    kernel.CloseHandle(wt.HANDLE(pi.thread))
    try:
        # Creating two independent extension inventories concurrently can
        # take longer than a warm launch on a disk with active scanning.
        if not audit:
            timeout = 90000 if profile != 'pessoal' else 30000
            assert kernel.WaitForSingleObject(wt.HANDLE(pi.process),timeout)==0, profile
    finally:
        kernel.CloseHandle(wt.HANDLE(pi.process))
    assert pref.exists()
    p=None
    for _ in range(45):
        for item in psutil.process_iter(['name','cmdline','exe']):
            if item.info['name']!='chrome.exe' or not item.info['exe']:continue
            if Path(item.info['exe'])!=root/'runtime'/'chrome.exe':continue
            args=item.info["cmdline"] or []
            if '--user-data-dir='+str(folder) in args and not any(x.startswith('--type=') for x in args):
                p=item
                break
        if p:break
        time.sleep(.25)
    assert p is not None,'Launcher did not start the expected browser process'
    started=p.create_time()
    assert '--no-sandbox' not in p.cmdline()
    assert '--site-per-process' in p.cmdline()
    if not audit:
        assert not any(a.startswith(('--remote-debugging', '--headless', '--enable-automation'))
                       for a in p.cmdline()), 'A janela interativa herdou opções de configuração'
    handles={}
    @callback
    def collect(hwnd,_):
        pid=wt.DWORD()
        ui.GetWindowThreadProcessId(hwnd,ctypes.byref(pid))
        if pid.value==p.pid:
            buf=ctypes.create_unicode_buffer(1024)
            ui.GetWindowTextW(hwnd,buf,len(buf))
            if buf.value:handles[hwnd]=buf.value
        return True
    extension_error = None
    try:
        start=time.monotonic()
        while time.monotonic()-start<45:
            handles.clear()
            ui.EnumDesktopWindows(desk,collect,0)
            ui.EnumWindows(collect,0)
            extension_error=next((h for h,t in handles.items()
                                  if t in ("Erro ao carregar extensão", "Error Loading Extension")),None)
            if extension_error:
                raise AssertionError(f"Chromium could not load an extension for {profile}")
            if time.monotonic()-start>=4 and any(title_prefix in title for title in handles.values()):break
            time.sleep(.25)
        print(profile,list(handles.values()),flush=True)
        window=next((h for h,t in handles.items() if title_prefix in t), None)
        assert window is not None, f"Missing {title_prefix} for {profile}"
        if '--private-start' in sys.argv and not audit:
            assert (folder/'Orla-private-components-v1').is_file(), 'Preparo incompleto'
            def component_flags():
                stores = json.loads((folder/'Default'/'Secure Preferences').read_bytes())
                settings = stores.get('extensions',{}).get('settings',{})
                return [{k:v for k,v in settings.get(json.loads((component/'identity.json').read_bytes())['id'],{}).items()
                         if k in ('incognito','location','disable_reasons')}
                        for component in (Path('extensions'),Path('extensions/ublock'))]
            print('antes da guia anônima',component_flags(),flush=True)
            # Ask the existing, isolated process for a native private window.
            # No extension settings, supplied URL, CDP, global keys or real desktop.
            # IDC_NEW_INCOGNITO_WINDOW in the pinned chrome_command_ids.h,
            # the same browser command used by Ctrl+Shift+N.
            assert ui.PostMessageW(window, 0x111, 34001, 0)
            private = None
            deadline = time.monotonic()+20
            while time.monotonic()<deadline:
                handles.clear()
                ui.EnumDesktopWindows(desk,collect,0)
                private=next((h for h,t in handles.items() if 'Guia anônima · Orla' in t),None)
                if private and window in handles:break
                time.sleep(.15)
            assert private and window in handles, (list(handles.values()),component_flags())
            for attempt in range(14):
                if snapshot(private,output/('private-window-'+profile+'.png')):break
                time.sleep(.35)
            else:raise RuntimeError('A guia anônima do Orla não foi pintada')
            print('OK guia nativa sem ativação manual',profile,flush=True)
        if spaces:
            assert not (home / 'Orla' / profile / 'Default' / 'Preferences').exists()
        if "--verify-icon" in sys.argv:
            from window_icon import check_window_icon
            check_window_icon(window, root, output)
        if inspect:
            assert any(arg.startswith('--enable-features=') and 'NetworkServiceSandbox' in arg.split('=',1)[1].split(',')
                       for arg in p.cmdline())
            network.append(service.check(p.pid))
        if audit:
            time.sleep(duration)
            assert p.is_running() and p.create_time()==started
            if inspect:network.append(service.check(p.pid))
        else:
            for attempt in range(15):
                if snapshot(window,output/('window-'+profile+'.png')):break
                time.sleep(.5)
            else:raise RuntimeError('The new tab did not paint')
    finally:
        for h,title in handles.items():
            if h==extension_error or 'Chromium' in title or 'Orla' in title or 'anônima' in title:
                ui.PostMessageW(h,0x10,0,0)
        try:p.wait(timeout=15)
        except psutil.TimeoutExpired:
            if p.is_running() and '--user-data-dir='+str(folder) in p.cmdline():p.terminate()
            raise
    if audit:
        summary=summarize(netlog,"Windows",handles[window],root,duration,before)
        if inspect:service.attach(summary,network,duration,root,__file__)
    settings=json.loads(pref.read_text(encoding='utf-8'))
    if '--private-start' in sys.argv and not audit:
        secured=json.loads((folder/'Default'/'Secure Preferences').read_bytes())
        for component in (Path('extensions'),Path('extensions/ublock')):
            key=json.loads((component/'identity.json').read_bytes())['id']
            entry=secured['extensions']['settings'][key]
            assert entry.get('incognito') is True and not entry.get('disable_reasons')
            assert entry['location']==8
    result=dict(profile=profile,title=handles[window],vertical=settings.get('vertical_tabs',{}).get('enabled',False),https=settings.get('https_only_mode_enabled'),preload=settings.get('net',{}).get('network_prediction_options'),colorScheme=settings.get('browser',{}).get('theme',{}).get('color_scheme2'))
    assert result['vertical']==(profile=='trabalho') and result['https'] and result['preload']==2,result
    if inspect:result["service"]=network[0]
    return result

if __name__=='__main__':
    Path('artifacts').mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='orla-gui-',ignore_cleanup_errors=True) as d:
        name="OrlaQA"+os.urandom(16).hex()
        ui.CreateDesktopW.restype=wt.HANDLE
        ui.EnumDesktopWindows.argtypes=[wt.HANDLE,callback,wt.LPARAM]
        ui.CloseDesktop.argtypes=[wt.HANDLE]
        desktop=create_test_desktop(name)
        if not desktop:raise ctypes.WinError(ctypes.get_last_error())
        try:
            result=[check(Path(d),item,desktop,name) for item in (['pessoal'] if '--audit' in sys.argv else ['pessoal','trabalho','estudo'])]
        finally:ui.CloseDesktop(desktop)
        if '--audit' not in sys.argv:Path('artifacts/launcher.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
        print(result)
