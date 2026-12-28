"""Create a disposable Linux network for local HTTP, HTTPS and DNS checks."""
from contextlib import ExitStack
import os
from pathlib import Path
import socket
import subprocess
import sys

DNS = "192.0.2.53"
WEB = "192.0.2.80"


def need(condition, message):
    if not condition:
        raise RuntimeError(message)


def namespace(kind):
    return os.readlink("/proc/self/ns/" + kind)


def private_network(tmp):
    # Use only fresh, unprivileged namespaces created by this test. No host
    # resolver configuration, network device or route is modified.
    need(os.getuid() != 0, "Use a regular Linux user")
    need(os.getpid() == 1, "Tests must own a private PID namespace")
    for kind in ("user", "net", "mnt", "pid"):
        inherited = os.environ["ORLA_OUTER_" + kind]
        descriptor = int(os.environ["ORLA_FD_" + kind])
        need(inherited == os.readlink(f"/proc/self/fd/{descriptor}") and
             namespace(kind) != inherited, "Missing private " + kind + " namespace")
        os.close(descriptor)
    uid = str(os.getuid())
    need(Path("/proc/self/uid_map").read_text().split() == [uid, uid, "1"], "Invalid user mapping")
    need([name for _, name in socket.if_nameindex()] == ["lo"], "Unexpected interface")
    need(not any(" shared:" in l or " master:" in l for l in
                 Path("/proc/self/mountinfo").read_text().splitlines()), "Mount propagation")

    def command(*args):
        subprocess.run(args, check=True)

    command("ip", "link", "set", "lo", "up")
    command("ip", "link", "add", "orlatest", "type", "dummy")
    for host in (DNS, WEB):
        command("ip", "address", "add", host + "/32", "dev", "orlatest")
    command("ip", "link", "set", "orlatest", "up")
    for proto in ("-4", "-6"):
        need(not subprocess.check_output(["ip", proto, "route", "show", "default"]), "Unexpected route")
    for name, lines in (("resolv.conf", ["nameserver " + DNS, "options attempts:1 timeout:1"]),
                        ("nsswitch.conf", ["passwd: files", "group: files", "hosts: files dns",
                                          "networks: files", "services: files", "protocols: files"])):
        copy = tmp / name
        copy.write_text("\n".join(lines) + "\n")
        dest = (Path("/etc") / name).resolve(strict=True)
        command("mount", "--bind", str(copy), str(dest))
        need(dest.read_bytes() == copy.read_bytes(), "Private DNS setup")


def enter():
    env = dict(os.environ, PATH=os.environ["PATH"] + ":/usr/sbin:/sbin")
    # The short-lived Python supervisor becomes PID 1 in this namespace.
    # If a test times out, its browser children cannot outlive the supervisor.
    command = ["unshare", "--user", "--map-current-user", "--mount", "--net", "--keep-caps",
               "--pid", "--fork", "--mount-proc", "--kill-child",
               "--propagation", "private", "--", sys.executable, sys.argv[0], *sys.argv[1:], "--private"]
    with ExitStack() as stack:
        descriptors = []
        for kind in ("user", "net", "mnt", "pid"):
            fd = os.open("/proc/self/ns/" + kind, os.O_RDONLY)
            stack.callback(os.close, fd)
            descriptors.append(fd)
            env["ORLA_FD_" + kind] = str(fd)
            env["ORLA_OUTER_" + kind] = namespace(kind)
        return subprocess.run(command, env=env, pass_fds=tuple(descriptors)).returncode
