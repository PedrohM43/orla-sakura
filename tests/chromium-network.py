"""Exercise Chromium's upstream resolver and storage-key suites in a private Linux network."""
import argparse
from collections import Counter
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import runpy
import socket
import subprocess
import sys
import tempfile

from netlog import sha256

ROOT = Path(__file__).resolve().parents[1]
TESTS = ROOT / "tests"
# Include parameterized suites. The first wildcard covers the instantiation prefix.
GROUPS = ("HostResolverManager*", "HostResolverServiceEndpointRequest*", "HostResolverDnsTask*",
          "HostResolverCacheTest", "HostResolverInternalResultTest", "HostCacheTest",
          "ContextHostResolver*", "DnsAliasUtilityTest", "IPAddressTest", "IPAddressBytesTest",
          "NetworkAnonymizationKey*", "NetworkIsolationKeyTest", "HttpCacheGenerateCacheKeyTest",
          "HttpCacheTestSplitCacheFeature*", "HttpSplitCacheKeyTest")
FILTER = ":".join("*" + group + ".*" for group in GROUPS)


def require(check, message):
    if not check:
        raise RuntimeError(message)


def verify_lab():
    require(sys.platform == "linux" and os.getuid() != 0, "Use a regular Linux account")
    require([name for _, name in socket.if_nameindex()] == ["lo", "orlatest"],
            "Expected loopback and an isolated dummy interface")
    status = Path("/proc/self/status").read_text()
    require(re.search(r"^CapEff:\s+0+$", status, re.M), "Drop capabilities before testing")
    # A loopback-only machine triggers HOST_RESOLVER_LOOPBACK_ONLY asynchronously,
    # changing pending resolver flags in test fixtures that expect a stable host.
    # Use an inert local documentation address. No real interface or gateway.
    def ip(*args):
        return json.loads(subprocess.check_output(["ip", "-j", *args]))
    lab, = ip("-d", "link", "show", "dev", "orlatest")
    require("UP" in lab["flags"] and lab["linkinfo"]["info_kind"] == "dummy", "Wrong network device")
    addresses, = ip("-4", "addr", "show", "dev", "orlatest")
    require([(a["local"], a["prefixlen"]) for a in addresses["addr_info"]] == [("192.0.2.80", 32)],
            "Unexpected test interface address")
    loop, = ip("link", "show", "dev", "lo")
    require("UP" in loop["flags"] and "LOOPBACK" in loop["flags"], "Loopback is down")
    for af, address in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
        with socket.socket(af) as s:
            s.bind((address, 0))
    for af in ("-4", "-6"):
        require(not ip(af, "route", "show", "default"), "Network has a default route")


def run(src):
    verify_lab()
    verify = runpy.run_path(str(TESTS / "native-objects.py"))["verify"]
    build = verify(src)
    out = src / "out/Orla"
    package = ROOT / "release/Orla-fork"
    receipt = package / "BUILD.json"
    meta = json.loads(receipt.read_bytes())
    binary = out / "net_unittests"
    require(meta["engine"] == "Chromium + Orla" and sha256(out / "chrome") == meta["engineHash"]
            == sha256(package / "runtime/chrome"), "Use the same output tree as the package")
    require(build["args"] == (ROOT / "core/args.gn").read_text().splitlines(), "GN mismatch")
    object_hashes = {name: row["sha256"] for name, row in build["objects"].items()
                     if name.startswith("obj/net/")}
    require(len(object_hashes) >= 4, "Missing Chromium network objects")
    program = sha256(binary)
    link = [line.split("\t")[4] for line in (out / ".ninja_log").read_text().splitlines()
            if len(line.split("\t")) >= 5 and line.split("\t")[3] == "net_unittests"]
    require(link and link[-1], "No recorded test binary link")
    started = datetime.now(timezone.utc).isoformat()
    with tempfile.TemporaryDirectory(prefix="orla-net-tests-") as directory:
        home = Path(directory)
        summary = home / "results.json"
        env = {"HOME": directory, "PATH": os.environ["PATH"], "LANG": "C.UTF-8",
               "TMPDIR": directory, "DBUS_SESSION_BUS_ADDRESS": "disabled:"}
        cmd = [str(binary), "--gtest_filter=" + FILTER, "--gtest_color=no",
               "--test-launcher-summary-output=" + str(summary), "--test-launcher-jobs=2",
               "--test-launcher-retry-limit=0", "--test-launcher-print-test-stdio=auto"]
        status = subprocess.run(cmd, cwd=out, env=env, timeout=2400).returncode
        raw = json.loads(summary.read_bytes())
    require(len(raw["per_iteration_data"]) == 1, "Expected exactly one iteration")
    cases = raw["per_iteration_data"][0]
    require(all(len(rows) == 1 for rows in cases.values()), "Unexpected retries")
    outcomes = {name: runs[0]["status"] for name, runs in sorted(cases.items())}
    require(all(re.fullmatch(r"[a-zA-Z0-9_/]+\.[a-zA-Z0-9_/]+", name) for name in outcomes),
            "Unexpected test name")
    groups = Counter(n.split(".")[0].split("/")[-1] for n in outcomes)
    require(len(cases) == 827 and len(groups) == 30 and groups["HostResolverManagerTest"] == 114
            and groups["HostResolverServiceEndpointRequestTest"] == 52
            and sum(v for k, v in groups.items() if k.startswith("HostResolverServiceEndpointRequest")) == 83
            and groups["IPAddressTest"] >= 30 and groups["NetworkIsolationKeyTest"] >= 10,
            "Missing network test suites")
    require(verify(src) == build and sha256(binary) == program, "Changed build")
    counts = dict(Counter(outcomes.values()))
    ok = status == 0 and set(counts) == {"SUCCESS"}
    sources = {p: sha256(TESTS / p) for p in ("chromium-network.py", "netlog.py", "native-objects.py")}
    result = dict(ok=ok, date=datetime.now(timezone.utc).isoformat(), started=started,
                  version=build["chromium"], patches=build["patches"], engineHash=meta["engineHash"],
                  receiptSHA256=sha256(receipt), testExecutableSHA256=program, commandHash=link[-1],
                  networkObjects=object_hashes, filter=FILTER, groups=dict(groups), counts=counts,
                  outcomes=outcomes, retryLimit=0, interfaces=["lo", "orlatest"], sources=sources)
    target = ROOT / "artifacts/linux-fork/chromium-network.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(result, indent=2) + "\n")
    print("Upstream network tests", counts, len(groups), "groups", flush=True)
    require(ok, "Review upstream results")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("src", type=Path)
    run(parser.parse_args().src.resolve())
