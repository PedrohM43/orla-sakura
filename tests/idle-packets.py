"""Measure a packaged Linux launch with kernel counters in a disposable network."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile
import time

from localnet import DNS, enter, need, private_network
from netlog import inventory, sha256
from service import check

HERE = Path(__file__).resolve().parent
IDLE = 90
PROBES = ("192.0.2.17", "2001:db8::17")


def counters():
    # /proc/net is scoped to the calling process's network namespace.
    rows = {}
    for line in Path("/proc/net/dev").read_text().splitlines()[2:]:
        name, stats = line.strip().split(":", 1)
        fields = [int(s) for s in stats.split()]
        rows[name] = {"rxPackets": fields[1], "txPackets": fields[9],
                      "rxBytes": fields[0], "txBytes": fields[8]}
    need(set(rows) == {"lo", "orlatest"}, "Unexpected network device")
    return rows


def delta(start):
    end = counters()
    diff = {name: {k: v - start[name][k] for k, v in fields.items()}
            for name, fields in end.items()}
    need(all(x >= 0 for row in diff.values() for x in row.values()), "Counters reset")
    return diff


def control():
    # Positive controls on both interfaces. Local address and two dummy routes
    # exist only in our fresh namespace. Data cannot reach the host network.
    start = counters()
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as local:
        local.bind((DNS, 0))
        local.settimeout(2)
        local.sendto(b"test", local.getsockname())
        need(local.recv(4) == b"test", "Missing local control")
    for proto, dest in zip((socket.AF_INET, socket.AF_INET6), PROBES):
        with socket.socket(proto, socket.SOCK_DGRAM) as probe:
            need(probe.sendto(b"test", (dest, 9999)) == 4, "Failed dummy send")
    diff = delta(start)
    need(diff["lo"]["txPackets"] == diff["lo"]["rxPackets"] == 1 and
         diff["orlatest"]["txPackets"] == 2 and diff["orlatest"]["rxPackets"] == 0,
         "Kernel counters did not record exactly the three control packets")
    return diff


def xdo(*args):
    return subprocess.run(["xdotool", *args], check=True, capture_output=True,
                          text=True, timeout=20).stdout.strip()


def find_window(home, package):
    deadline = time.monotonic() + 150
    expected = str(home / ".config/orla/pessoal")
    while time.monotonic() < deadline:
        time.sleep(.4)
        try:
            win = xdo("search", "--onlyvisible", "--name", "^Nova aba · Orla").splitlines()
            if len(win) != 1:
                continue
            pid = int(xdo("getwindowpid", win[0]))
            proc = Path("/proc") / str(pid)
            cmd = (proc / "cmdline").read_bytes().decode().replace("\0", " ").split()
            if "--user-data-dir=" + expected not in cmd:
                continue
            need((proc / "exe").resolve() == (package / "runtime/chrome").resolve(),
                 "Window does not belong to the expected browser")
            need("--site-per-process" in cmd and "--no-sandbox" not in cmd and
                 not any(s.startswith(("--log-net-log", "--remote-debugging")) for s in cmd),
                 "Unexpected browser flags")
            return pid, win[0]
        except (FileNotFoundError, ProcessLookupError, subprocess.CalledProcessError):
            continue
    raise RuntimeError("Orla did not open its packaged new tab")


def desktop(package):
    home = Path.home()
    need(os.environ.get("ORLA_OUTER_net") != os.readlink("/proc/self/ns/net")
         and os.environ.get("ORLA_OUTER_net") and home.name.startswith("orla-packets-")
         and re.search(r"^CapEff:\s+0+$", Path("/proc/self/status").read_text(), re.M),
         "The desktop must run without capabilities in a private namespace")
    display = re.fullmatch(r":(\d+)", os.environ.get("DISPLAY", ""))
    need(display, "Missing private Xvfb")
    xpid = int(Path("/tmp/.X" + display[1] + "-lock").read_text())
    need(Path(f"/proc/{xpid}/comm").read_text().strip() == "Xvfb", "Not the test display")
    devices = json.loads(subprocess.check_output(["ip", "-j", "-d", "link", "show", "orlatest"]))
    need(len(devices) == 1 and devices[0]["linkinfo"]["info_kind"] == "dummy", "Not the test network")
    baseline = counters()
    time.sleep(10)
    quiet = delta(baseline)
    need(all(not any(row.values()) for row in quiet.values()), "Traffic before the control")
    first = control()
    start = counters()
    with tempfile.TemporaryFile() as stderr:
        subprocess.run([package / "Orla", "pessoal"], stdout=stderr, stderr=stderr,
                       stdin=subprocess.DEVNULL, check=True, timeout=90)
        pid, win = find_window(home, package)
        services = [check(pid)]
        time.sleep(IDLE)
        services.append(check(pid))
        need(xdo("getwindowpid", win) == str(pid) and xdo("getwindowname", win).startswith("Nova aba · Orla"),
             "Unexpected window at end of measurement")
        xdo("windowfocus", "--sync", win)
        need(xdo("getwindowfocus") == win, "Focus changed in Xvfb")
        xdo("key", "--clearmodifiers", "ctrl+shift+w")
        stat = Path("/proc") / str(pid) / "stat"
        deadline = time.monotonic() + 120
        while time.monotonic() < deadline:
            try:
                if ") Z" in stat.read_text():
                    break
            except FileNotFoundError:
                break
            time.sleep(.25)
        else:
            raise RuntimeError("The test browser did not close normally")
        time.sleep(2)
    observed = delta(start)
    last = control()
    result = dict(idleSeconds=IDLE, services=services, before=first, after=last, observed=observed,
                  baselineSeconds=10, baseline=quiet)
    print("Interface counters", observed, flush=True)
    (home / "counters.json").write_text(json.dumps(result), encoding="utf8")


def run(home, package):
    private_network(home)
    # Suppress automatic link-local address setup on this dummy only, so the
    # kernel does not emit neighbor discovery packets after the control.
    for args in (("down",), ("addrgenmode", "none"), ("up",)):
        subprocess.run(["ip", "link", "set", "dev", "orlatest", *args], check=True)
    # The only default routes end in a throwaway kernel dummy device.
    for args in (("-6", "addr", "add", "2001:db8::80/128", "dev", "orlatest", "nodad"),
                 ("-4", "route", "add", "default", "dev", "orlatest"),
                 ("-6", "route", "add", "default", "dev", "orlatest")):
        subprocess.run(["ip", *args], check=True)
    for dest in PROBES:
        path = json.loads(subprocess.check_output(["ip", "-j", "route", "get", dest]))
        need(len(path) == 1 and path[0]["dev"] == "orlatest", "Control must use the dummy device")
    initial = inventory(package)
    receipt = package / "BUILD.json"
    before = sha256(receipt)
    launcher = package / "Orla"
    binary = sha256(launcher)
    need(binary == json.loads(receipt.read_bytes())["exeHash"], "Different launcher")
    (home / "runtime").mkdir(mode=0o700)
    env = dict(PATH=os.environ["PATH"], LANG="C.UTF-8", HOME=str(home),
               XDG_CONFIG_HOME=str(home / ".config"), XDG_RUNTIME_DIR=str(home / "runtime"),
               XDG_DATA_HOME=str(home / "data"), XDG_CACHE_HOME=str(home / "cache"),
               ORLA_OUTER_net=os.environ["ORLA_OUTER_net"])
    subprocess.run(["setpriv", "--bounding-set=-all", "--inh-caps=-all", "--ambient-caps=-all",
                    "--", "xvfb-run", "-a", "-s", "-screen 0 1680x1050x24 -noreset -nolisten tcp",
                    "dbus-run-session", "--", sys.executable, __file__, str(package), "--desktop"],
                   env=env, check=True, timeout=IDLE + 420)
    report = json.loads((home / "counters.json").read_bytes())
    unchanged = (inventory(package) == initial and sha256(receipt) == before and sha256(launcher) == binary)
    ok = unchanged and all(not any(row.values()) for row in report["observed"].values())
    report.update(ok=ok, date=datetime.now(timezone.utc).isoformat(), receiptSHA256=before,
                  engineHash=initial["engineHash"], launcherHash=binary, unchangedInventory=unchanged,
                  sources={f: sha256(HERE / f) for f in ("idle-packets.py", "localnet.py", "netlog.py", "service.py")})
    folder = Path("artifacts")
    if json.loads(receipt.read_bytes())["engine"] == "Chromium + Orla":
        folder /= "linux-fork"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "idle-packets.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    need(ok, "Packets observed during launch, idle or shutdown, or package changed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("package", type=Path)
    parser.add_argument("--private", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--desktop", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    need(sys.platform == "linux" and os.getuid() != 0, "Use an ordinary Linux user")
    if args.desktop:
        desktop(args.package.resolve())
    elif args.private:
        with tempfile.TemporaryDirectory(prefix="orla-packets-") as home:
            run(Path(home), args.package.resolve())
    else:
        sys.exit(enter())
