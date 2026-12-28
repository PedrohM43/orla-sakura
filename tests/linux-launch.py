"""Only run in an isolated Xvfb server. Close just the windows of the temporary test profile."""
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from netlog import summarize, seconds, inventory
import service

def run(profile, app):
    with tempfile.TemporaryDirectory(prefix='orla-window-',ignore_cleanup_errors=True) as home:
        runtime = Path(home) / 'xdg'
        runtime.mkdir(mode=0o700)
        env = {**os.environ, 'HOME':home, 'XDG_RUNTIME_DIR':str(runtime),
               'XDG_CONFIG_HOME':home+'/.config', 'XDG_CACHE_HOME':home+'/.cache', 'LANG':'C.UTF-8'}
        folder = Path(home) / '.config/orla' / profile
        with tempfile.TemporaryFile() as log:
            audit = "--audit" in sys.argv
            inspect = "--verify-network" in sys.argv
            network = []
            duration = seconds() if audit else 0
            if audit:
                before = inventory(app.parent)
                (folder/'Default').mkdir(parents=True)
                (folder/'Default/Preferences').write_bytes(Path("core/preferences.json").read_bytes())
                (folder/'Local State').write_bytes(Path("core/local-state.json").read_bytes())
                netlog = Path(home)/"netlog.json"
                args = [str(app.parent/'runtime/chrome'), '--user-data-dir='+str(folder),
                        '--load-extension='+str(app.parent/'extension'), *json.loads(Path('core/flags.json').read_text()),
                        '--log-net-log='+str(netlog)]
                engine = subprocess.Popen(args, env=env, stdin=subprocess.DEVNULL, stdout=log, stderr=log)
            else:
                subprocess.run([app, profile], env=env, stdin=subprocess.DEVNULL, stdout=log, stderr=log, check=True)
            match = None
            for _ in range(160):
                # X11 can drop a short-lived surface between QueryTree and
                # GetGeometry. Retry that snapshot, within the existing limit.
                listing = subprocess.run(['xwininfo','-root','-tree'],text=True,
                                         capture_output=True,timeout=10)
                if listing.returncode:
                    if 'Bad Window' in listing.stderr or 'Bad Drawable' in listing.stderr:
                        time.sleep(.2)
                        continue
                    raise RuntimeError(listing.stderr[-250:])
                tree = listing.stdout
                for potential in re.finditer(r'(0x[0-9a-f]+) "(Nova aba · Orla[^"]*)"', tree):
                    wid, title = potential.groups()
                    try:
                        raw = subprocess.check_output(['xprop','-id',wid,'_NET_WM_PID'],text=True,stderr=subprocess.DEVNULL)
                        pid = int(raw.split('=')[-1])
                        proc = Path('/proc') / str(pid)
                        cmd = (proc/'cmdline').read_bytes().decode().replace(chr(0),' ').split()
                    except (OSError,ValueError,subprocess.CalledProcessError):
                        continue
                    if '--user-data-dir='+str(folder) in cmd and '--site-per-process' in cmd:
                        match=potential
                        break
                if match:break
                time.sleep(.4)
            if not match:
                if audit and engine.poll() is None:engine.terminate()
                log.seek(0)
                print(log.read().decode(errors='replace')[-2000:], file=sys.stderr)
                raise RuntimeError('O Xvfb não achou a janela do Orla')
            assert '--user-data-dir='+str(folder) in cmd and '--site-per-process' in cmd
            assert '--no-sandbox' not in cmd
            print(profile,title,flush=True)
            if inspect:
                try:
                    assert any(arg.startswith('--enable-features=') and 'NetworkServiceSandbox' in arg.split('=',1)[1].split(',')
                               for arg in cmd)
                    network.append(service.check(pid))
                except BaseException:
                    if audit:
                        engine.terminate()
                        engine.wait(timeout=10)
                    else:os.kill(pid,15)
                    raise
            if audit:
                assert engine.pid == pid
                time.sleep(duration)
                assert engine.poll() is None
                if inspect:
                    try:network.append(service.check(pid))
                    except BaseException:
                        engine.terminate()
                        engine.wait(timeout=10)
                        raise
                # Let Chromium finish its NetLog writer before deleting the test profile.
                # Keyboard input is restricted to an isolated Xvfb display, never the user's desktop.
                display=re.fullmatch(r':([0-9]+)',env.get('DISPLAY',''))
                assert display
                xpid=int(Path('/tmp/.X'+display.group(1)+'-lock').read_text().strip())
                assert (Path('/proc')/str(xpid)/'comm').read_text().strip()=='Xvfb'
                assert '--user-data-dir='+str(folder) in (proc/'cmdline').read_bytes().decode().replace(chr(0),' ').split()
                subprocess.run(['xdotool','windowfocus','--sync',wid],check=True,timeout=30)
                assert int(subprocess.check_output(['xdotool','getwindowfocus'],timeout=30))==int(wid,16)
                subprocess.run(['xdotool','key','--clearmodifiers','ctrl+shift+w'],check=True,timeout=30)
            else:
                os.kill(pid,15)
            for _ in range(80):
                try:
                    if ') Z' in (proc/'stat').read_text():break
                except FileNotFoundError:break
                time.sleep(.2)
            if audit:
                # A long-lived renderer may need to page back in before it can
                # close normally and flush the end of the network log.
                try:
                    status = engine.wait(timeout=120)
                except subprocess.TimeoutExpired:
                    engine.terminate()
                    engine.wait(timeout=60)
                    raise
                if status != 0:
                    raise RuntimeError(f"Chromium exited with status {status} during the audit")
                summary=summarize(netlog,"Linux Xvfb",title,app.parent,duration,before)
                if inspect:service.attach(summary,network,duration,app.parent,__file__)
            prefs = json.loads((folder/'Default/Preferences').read_text())
            result = dict(profile=profile,title=title,vertical=prefs.get('vertical_tabs',{}).get('enabled',False),colorScheme=prefs.get('browser',{}).get('theme',{}).get('color_scheme2'),
                          https=prefs['https_only_mode_enabled'],preload=prefs['net']['network_prediction_options'])
            assert result['vertical']==(profile=='trabalho') and result['https'] and result['preload']==2,result
            if inspect:result["service"]=network[0]
            return result

if __name__ == '__main__':
    exe = Path(sys.argv[1] if len(sys.argv)>1 else 'release/Orla-Debian/Orla').resolve()
    if not exe.is_file() or not os.environ.get('DISPLAY') or os.getuid()==0:
        sys.exit('Use xvfb-run -a dbus-run-session -- python3 tests/linux-launch.py como usuário comum.')
    Path('artifacts').mkdir(exist_ok=True)
    if '--audit' in sys.argv:
        run('pessoal',exe)
        sys.exit(0)
    results = [run(p,exe) for p in ('pessoal','trabalho','estudo')]
    Path('artifacts/launcher.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
