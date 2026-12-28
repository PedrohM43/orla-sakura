"""Compare two portable releases and their recorded browser tests without extraction."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import stat
from statistics import median
import sys
import tarfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from distribute import reference_files, sha256, source_files

REQUIRED = {"app.js", "manifest.json", "worker.js", "panel.html", "index.html", "rail.html",
            "luar.png", "sakura.png", "rules/summary.json"}


def ensure(ok, label):
    if not ok:
        raise ValueError(label)


def sha(stream):
    h = hashlib.sha256()
    for piece in iter(lambda: stream.read(1024 * 1024), b""):
        h.update(piece)
    return h.hexdigest()


def inspect(archive, windows, prefix="Orla", *, current_docs=False):
    suffix = ".exe" if windows else ""
    binaries = {"Orla" + suffix: "exeHash", "runtime/chrome" + suffix: "engineHash",
                "orla-update" + suffix: "updaterHash", "orla-muse" + suffix: "museHash"}
    fields, assets, runtime, panel, names = {}, {}, {}, {}, set()
    others = reference_files(windows)
    size = 0
    receipt = receipt_digest = portable_manifest = None

    def visit(full_name, length, mode, stream):
        nonlocal size, receipt, receipt_digest, portable_manifest
        path = PurePosixPath(full_name)
        ensure(len(path.parts) > 1 and path.parts[0] == prefix and ".." not in path.parts
               and path.as_posix() == full_name and "\\" not in full_name, "Path: " + full_name)
        rel = path.relative_to(prefix).as_posix()
        ensure(rel.casefold() not in names, "Repeated file: " + rel)
        ensure(not {"Default", "_metadata", "updates", "User Data", "Local State"}.intersection(path.parts),
               "Local profile or generated metadata: " + rel)
        names.add(rel.casefold())
        size += length
        ensure(0 <= length <= 1024**3 and size <= 3 * 1024**3 and len(names) <= 12000, "Too large")
        if rel == "BUILD.json":
            ensure(length < 512000, "Receipt size")
            content = stream.read()
            receipt_digest = hashlib.sha256(content).hexdigest()
            receipt = json.loads(content)
        elif rel in binaries:
            ensure(windows or mode & 0o111, "No executable bit: " + rel)
            if binaries[rel] == "exeHash":
                ensure(length <= 64 * 1024**2, "Launcher size")
                image = stream.read()
                configs = ["flags", "preferences", "local-state"] + (["windows-network"] if windows else [])
                for name in configs:
                    payload = (ROOT / "core" / (name + ".json")).read_bytes()
                    ensure(payload and payload in image, "Stale launcher input: " + name)
                fields["exeHash"] = hashlib.sha256(image).hexdigest()
            else:
                fields[binaries[rel]] = sha(stream)
            if rel.startswith("runtime/"):
                runtime[rel.removeprefix("runtime/")] = fields[binaries[rel]]
        elif rel.startswith("runtime/"):
            runtime[rel.removeprefix("runtime/")] = sha(stream)
        elif rel == "extension/manifest.json":
            ensure(length < 512000, "Manifest size")
            content = stream.read()
            assets["manifest.json"] = hashlib.sha256(content).hexdigest()
            manifest = json.loads(content)
            required, optional = manifest["permissions"], manifest["optional_permissions"]
            # The WebView2 helper ships only on Windows. Normalize this one
            # platform difference after verifying it, keeping the raw digest.
            ensure(required.count("nativeMessaging") == int(windows)
                   and optional.count("nativeMessaging") == int(not windows),
                   "Unexpected nativeMessaging permission")
            (required if windows else optional).remove("nativeMessaging")
            portable_manifest = hashlib.sha256(json.dumps(
                manifest, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        elif rel.startswith("extension/"):
            assets[rel.removeprefix("extension/")] = sha(stream)
        elif windows and rel.startswith("painel/"):
            panel[rel.removeprefix("painel/")] = sha(stream)
        else:
            expected = others.pop(rel, None)
            ensure(expected is not None, "Unexpected distribution file: " + rel)
            actual = sha(stream)
            if current_docs or not rel.endswith(".md"):
                ensure(expected == actual, "Modified distribution file: " + rel)
            if not windows and rel in ("orla-trabalho", "orla-estudo"):
                ensure(mode & 0o111, "Profile launcher is not executable: " + rel)

    with archive.open("rb") as stream:
        archive_hash = sha(stream)
    if windows:
        with zipfile.ZipFile(archive) as z:
            for entry in z.infolist():
                mode = entry.external_attr >> 16
                ensure(not entry.is_dir() and (not stat.S_IFMT(mode) or stat.S_ISREG(mode)),
                       "Unexpected link, directory or special file")
                with z.open(entry) as stream:
                    visit(entry.filename, entry.file_size, mode, stream)
    else:
        with tarfile.open(archive, "r|gz") as source:
            for entry in source:
                ensure(entry.isfile() and entry.mode in (0o644, 0o755), "Unexpected type or mode: " + entry.name)
                with source.extractfile(entry) as stream:
                    visit(entry.name, entry.size, entry.mode, stream)
    ensure(not others, "Missing distribution files: " + ", ".join(sorted(others)))
    ensure(isinstance(receipt, dict) and len(fields) == len(binaries), "Missing receipt or binary")
    for key, value in fields.items():
        ensure(value == receipt[key], "Binary digest " + key)
    ensure(REQUIRED.issubset(assets) and assets == receipt["extensionFiles"], "Extension file digests")
    ensure(runtime and runtime == receipt["runtimeFiles"], "Runtime file digests")
    if windows:
        ensure(panel and panel == receipt.get("panelFiles"), "Windows panel file digests")
        ensure({"Orla.Painel.exe", "Orla.Painel.dll", "org.orla.painel.json", "WebView2Loader.dll",
                "WebView2-LICENSE.txt", "WebView2-NOTICE.txt"} <= panel.keys(), "Incomplete panel")
    runtime_digest = hashlib.sha256(json.dumps(runtime, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    ensure(assets["manifest.json"] == receipt["manifestHash"], "Manifest digest")
    return {
        "archive": archive.name, "archiveSHA256": archive_hash, "bytes": archive.stat().st_size,
        "engine": receipt["engine"], "version": receipt["version"], "files": len(names),
        "receiptSHA256": receipt_digest, "revision": receipt.get("revision"),
        "runtimeCount": len(runtime), "runtimeInventoryHash": runtime_digest,
        "extensionFiles": assets, "panelCount": len(panel),
        "portableManifestSHA256": portable_manifest, **fields,
    }


def check_sources(archive):
    """Read the source package without extracting or executing its contents."""
    expected = {"Orla/" + p.relative_to(ROOT).as_posix(): p for p in source_files()}
    count = len(expected)
    with zipfile.ZipFile(archive) as z:
        for info in z.infolist():
            ref = expected.pop(info.filename, None)
            mode = info.external_attr >> 16
            ensure(ref and stat.S_ISREG(mode) and info.file_size == ref.stat().st_size and
                   (ref.suffix != ".sh" or mode & 0o111), "Source entry: " + info.filename)
            with z.open(info) as stream:
                ensure(sha(stream) == sha256(ref), "Source mismatch: " + info.filename)
    ensure(count > 0 and not expected, "Incomplete source archive")
    return {"archive": archive.name, "sha256": sha256(archive), "files": count}


def link_rebuild(result, source, folder, system):
    data = json.loads((folder / "source-rebuild.json").read_bytes())
    ensure(data["platform"] == system and data["ok"] and data["identicalBinaries"] and
           data["binaryReference"] == "BUILD.json" and
           all(data[k] == source[k] for k in ("archive", "sha256", "files")) and
           data["extensionFiles"] == result["extensionFiles"], "Different clean rebuild: " + system)
    suffix = ".exe" if system == "win32" else ""
    binaries = {"Orla": "exeHash", "orla-muse": "museHash", "orla-update": "updaterHash"}
    ensure(len(data["binaries"]) == len(binaries), "Rebuilt binaries: " + system)
    for name, field in binaries.items():
        item = data["binaries"][name + suffix]
        ensure(item["identical"] and item["sha256"] == item["expected"] == result[field],
               "Rebuilt executable differs: " + name)
    result["rebuild"] = {"finished": data["finished"], "tools": data["tools"],
                         "offline": data["offline"], "executables": len(binaries)}


def link_network_service(result, folder, system, seconds):
    windows = system == "win32"
    state = {"networkType": True, **({"appContainer": True} if windows else
                                   {"seccomp": True, "noNewPrivileges": True})}
    profiles = json.loads((folder / "launcher.json").read_bytes())
    ensure(sorted(row["profile"] for row in profiles) == ["estudo", "pessoal", "trabalho"] and
           all(row.get("service") == state and row["https"] and row["preload"] == 2 and
               row["vertical"] == (row["profile"] == "trabalho") for row in profiles),
           "Launcher did not verify all three profiles and the network service")
    diag = json.loads((folder / "network-sandbox.json").read_bytes())
    ensure(diag["platform"] == system and diag["ok"] and diag["isolated"] and
           not diag["probe"] and diag["requested"] and diag["engineHash"] == result["engineHash"] and
           diag["flagsHash"] == sha256(ROOT / "core/flags.json") and
           diag["scriptHash"] == sha256(ROOT / "tests/network-sandbox.mjs") and
           diag["feature"] == {"enabled": True, "disabled": False} and
           diag["httpResponses"] == 2 and diag["cookieRead"], "Network sandbox diagnostic")
    if windows:
        service = diag["windows"]
        ensure(service["count"] > 0 and service["sandbox"] == ["Network"] * service["count"],
               "AppContainer not confirmed")
        renderer = json.loads((folder / "sandbox.json").read_bytes())
        ensure(renderer["rendererChecksPassed"] and renderer["windows"]["network"] == "Network",
               "Inconsistent Windows sandbox diagnostic")
    else:
        ensure(diag["linux"] and all(r == {"typed": True, "seccomp": True, "noNewPrivs": True}
                                     for r in diag["linux"]), "Seccomp not confirmed")
    if seconds:
        name = "network-gui" + (f"-{seconds}s" if seconds != 60 else "") + ".json"
        audit = json.loads((folder / name).read_bytes())
        script = "windows-launch.py" if windows else "linux-launch.py"
        ensure(audit.get("receiptSHA256") == result["receiptSHA256"] and
               audit.get("service") == [state, state] and audit["unchangedInventory"] and
               audit["runtimeInventoryHash"] == result["runtimeInventoryHash"] and
               audit["sources"] == {n: sha256(ROOT / "tests" / n) for n in
                                    ("netlog.py", "service.py", script)}, "Network service during idle test")
    result["networkSandbox"] = {"samples": 2 if seconds else 0, "profiles": 3, **state}


def link_archive_run(result, folder, system):
    windows = system == "win32"
    prefix = "windows" if windows else "linux"
    data = json.loads((folder / (prefix + "-archive.json")).read_bytes())
    ensure(data["ok"] and data["pathWithSpaces"] and
           all(data[k] == result[k] for k in ("receiptSHA256", "archiveSHA256")),
           "The extraction test ran a different archive")
    tests = (prefix + "-archive.py", prefix + "-launch.py", "service.py", "guide.mjs", "browser.mjs")
    ensure(data["guideSHA256"] == reference_files(windows)["COMECE-AQUI.html"], "Different offline guide")
    ensure(data["sources"] == {n: sha256(ROOT / "tests" / n) for n in tests}, "Archive test changed")
    profiles = data["profiles"]
    state = {"networkType": True, **({"appContainer": True} if windows else
                                   {"seccomp": True, "noNewPrivileges": True})}
    ensure(sorted(p["profile"] for p in profiles) == ["estudo", "pessoal", "trabalho"] and
           all(p["service"] == state and p["https"] and p["preload"] == 2 and
               p["vertical"] == (p["profile"] == "trabalho") for p in profiles),
           "Unexpected profile settings in extracted archive")
    if windows:
        rules = {"runtime": [0, 0x1200A9]}
        for name in json.loads((ROOT / "core/windows-network.json").read_bytes()):
            rules["runtime/" + name] = [0, 0x1200A9 if name.endswith((".exe", ".dll")) else 0x120089]
        ensure(data["newRules"] == rules and data["existingRules"] == 0, "Unexpected Windows permissions")
    else:
        ensure(data["files"] == result["files"] and data["archive"] == result["archive"],
               "Unexpected Linux files")
    result["extractionTest"] = {"date": data["date"], "profiles": len(profiles), "pathWithSpaces": True,
                                "guideSHA256": data["guideSHA256"]}


def link_tests(result, folder, system, *, portable=True):
    report = json.loads((folder / "integration.json").read_text(encoding="utf-8"))
    ensure(report.get("museSHA256") == result["museHash"], "Tested Muse executable differs: " + system)
    tested = report["installed"]
    ensure(tested and tested["engineHash"] == result["engineHash"] and
           tested["receiptSHA256"] == result["receiptSHA256"] and
           tested["runtimeCount"] == result["runtimeCount"] and
           tested["extensionCount"] == len(result["extensionFiles"]), "Different integration package")
    for key, name in (("harnessSHA256", "integration.mjs"), ("browserSHA256", "browser.mjs"),
                      ("inventorySHA256", "inventory.mjs"),
                      ("sampleSHA256", "public-sample.mjs")):
        ensure(report[key] == hashlib.sha256((ROOT / "tests" / name).read_bytes()).hexdigest(),
               "Different integration launcher: " + name)
    checks = report["checks"]
    ensure(report["platform"] == system and report["ok"] and len(checks) >= 17 and
           all(row["passed"] is True for row in checks), "Integration failed: " + system)
    for item, label in [("manifest.json", "manifest"), ("app.js", "app"), ("worker.js", "worker")]:
        ensure(result["extensionFiles"][item] == report[label + "SHA256"],
               "Tested code differs from the release: " + system + " " + item)
    sources = {r["name"]: r["sourceSHA256"] for r in checks}
    ensure(len(sources) == len(checks), "Repeated suite")
    ensure({"smoke", "dock", "apps", "muse", "customize", "features", "exceptions",
            "permissions", "processes", "transfer", "restart", "bounce", "fingerprint",
            "protection", "isolation", "translation", "compat"} <= set(sources),
           "Required integration suite missing")
    scoped = json.loads((folder / "exceptions.json").read_text(encoding="utf-8"))
    visits = scoped["visits"]
    ensure(scoped.get("ok") and scoped["threatWon"] and scoped["liveReconfiguration"] and
           len(visits) == 32 and sum(row["frame"] is True for row in visits) == 2 and
           sum(row["expected"] is True for row in visits) == 21 and
           all(row["hits"] == row["executed"] == int(row["expected"]) for row in visits),
           "Top-level domain exception regression: " + system)
    layouts = json.loads((folder / "customize.json").read_text(encoding="utf-8"))
    dock = json.loads((folder / "dock.json").read_bytes())
    ensure(dock["ok"] and dock["compactKeyboard"] is True,
           "Compact sidebar or keyboard regression: " + system)
    ensure(layouts.get("ok") and layouts["shortcutCanvasWidth"] > 800 and
           {x["width"] for x in layouts["layouts"]} == {390, 800, 1440} and
           all(x["gap"] == "21px" and x["visible"] for x in layouts["layouts"]),
           "Responsive shortcut spacing regression: " + system)
    for name, digest in sources.items():
        ensure(name.replace("-", "").isalnum() and
               digest == hashlib.sha256((ROOT / "tests" / (name + ".mjs")).read_bytes()).hexdigest(),
               "Test file differs: " + name)
    surface = json.loads((folder / "fingerprint.json").read_bytes())
    ensure(surface["ok"] and all(name in surface for name in ("standard", "strict", "aggressive", "off")),
           "Incomplete local privacy test")
    standard = ("cpuFour", "ramFour", "audioQuantized", "highEntropyEmpty", "genericWebGL")
    stronger = ("arbitraryFontCheckRejected", "intlUtc", "offsetZero")
    for mode in ("standard", "strict", "aggressive"):
        item = surface[mode]
        ensure(all(item[key] is True for key in standard[:3]) and
               all(item[key] is None or item[key] is True for key in standard[3:]) and
               item["child"]["cpuFour"] and item["child"]["ramFour"] and item["explicitZonePreserved"],
               "Fingerprint regression: " + mode)
        if mode != "standard":
            ensure(all(item[key] is True for key in stronger) and
                   all(item["child"][key] for key in ("utc", "offsetZero", "unknownFontRejected")),
                   "Strict setting regression: " + mode)
        if not portable:
            ensure(item["workerCpu"] is True and item["workerRam"] is True, "Fork worker regression")
    result["fingerprint"] = {
        "standardChanges": [name for name in standard
                            if surface["off"][name] is False and surface["standard"][name] is True],
        "strictChanges": [name for name in stronger
                          if surface["standard"][name] is False and surface["strict"][name] is True],
        "workerFour": surface["standard"]["workerCpu"] and surface["standard"]["workerRam"],
    }
    result["tested"] = report["finished"]
    build = json.loads((folder / "components.json").read_text(encoding="utf-8"))
    payload = build["fullPayload"]
    required_tests = ("component-checks.py", "updater.rs", "package-inputs.py", "evidence-privacy.py")
    ensure(build["sources"] == {n: sha256(ROOT / "tests" / n) for n in required_tests}
           and build["launcherInputs"] and build["evidencePrivacy"] and build["typecheck"]
           and build["typescriptPassed"] >= 20 and build["rustPassed"] >= 21, "Component tests differ")
    ensure(build["ok"] and build["platform"] == system and payload["installerTest"] and
           payload["receiptSHA256"] == result["receiptSHA256"] and
           payload["engineHash"] == result["engineHash"] and
           payload["runtimeInventoryHash"] == result["runtimeInventoryHash"] and
           payload["builderSHA256"] == hashlib.sha256((ROOT / "scripts/release.py").read_bytes()).hexdigest() and
           payload["extensionFiles"] == result["extensionFiles"], "Tested payload differs from the release")
    result["installerTest"] = build["finished"]
    return sources


def link_dns(result, folder, *, control):
    targets = ["direto", "alias", "semelhante", "medicao", "cadeia", "indisponivel"]
    sources = ("dns-local.py", "dns-session.mjs", "localnet.py", "localtls.py", "netlog.py")
    for kind in ("dns", "doh"):
        secure = kind == "doh"
        name = kind + ("-control" if control else "") + ".json"
        data = json.loads((folder / name).read_bytes())
        ensure(data["ok"] and data["control"] is control and data["secure"] is secure and
               data["dnsTransactions"] > 0 and data["receiptSHA256"] == result["receiptSHA256"] and
               data["engineHash"] == result["engineHash"], "Different DNS build: " + kind)
        ensure(data["sources"] == {name: sha256(ROOT / "tests" / name) for name in sources},
               "DNS test changed")
        samples = data["probes"]
        ensure([p["host"] for p in samples] == [name + ".orla.test" for name in targets] and
               [p["aliases"] for p in samples] == [0, 1, 1, 1, 2, 0], "Missing DNS probes")
        for i, probe in enumerate(samples):
            denied = not control and i in (3, 4)
            unavailable = secure and i == 5
            codes = set(probe["resolverCodes"])
            ensure(probe["passed"] and probe["aQueries"] > 0 and
                   set(probe["resolverModes"]) == ({2} if secure else {0}) and
                   (probe["plainQueries"] == 0 if secure else probe["plainQueries"] >= probe["aQueries"]),
                   "Wrong transport or plaintext fallback: " + probe["host"])
            if unavailable:
                ensure(codes == {-800}, "DoH unavailable")
            else:
                ensure(codes == ({-20} if denied else {0}), "Wrong resolver result")
            expected = (0, 0, "net::ERR_NAME_NOT_RESOLVED") if denied or unavailable else (1, 200, "")
            ensure((probe["documents"], probe["status"], probe["error"]) == expected,
                   "Unexpected DNS result: " + probe["host"])
        result[kind] = {"control": control, "date": data["date"], "samples": len(samples),
                        "blocked": sum(-20 in p["resolverCodes"] for p in samples),
                        "plainQueries": sum(p["plainQueries"] for p in samples),
                        "outage": secure and samples[-1]["documents"] == 0}


def link_https(result, folder):
    data = json.loads((folder / "https.json").read_bytes())
    ensure(data["receiptSHA256"] == result["receiptSHA256"] and data["engineHash"] == result["engineHash"],
           "Different HTTPS build")
    for key, name in (("flagsHash", "flags.json"), ("preferencesHash", "preferences.json"),
                      ("localStateHash", "local-state.json")):
        ensure(data[key] == sha256(ROOT / "core" / name), "Different HTTPS settings: " + name)
    sources = ("https-local.py", "https-session.mjs", "localnet.py", "browser.mjs", "netlog.py", "until.mjs", "localtls.py")
    ensure(data["sources"] == {name: sha256(ROOT / "tests" / name) for name in sources}, "HTTPS test changed")
    checks = ("ok", "httpControl", "trustedDocument", "secureScript", "mixedBlocked", "upgraded",
              "unmatchedCertificateRejected", "fallbackBlocked", "warningBeforeFallback")
    ensure(all(data.get(check) is True for check in checks) and data["http"] == {} and
           data["https"] == {"/start": 1, "/ok.js": 1, "/upgrade": 1} and
           data["failedUpgradeAttempts"] > 0 and data["warningEvents"] == 1 and data["proceedEvents"] == 0,
           "Unexpected HTTPS result")
    allowed = {"Sec-CH-UA-Platform-Version", "Sec-CH-UA-Arch", "Sec-CH-Device-Memory",
               "Sec-CH-UA-Model", "Sec-CH-UA-Bitness", "Sec-CH-UA-Full-Version-List"}
    samples = data["clientHints"]
    ensure(data["clientHintsFiltered"] and list(samples) == [
        f"/hints/{mode}/{phase}" for mode in ("standard", "strict", "aggressive", "restored")
        for phase in ("page", "fetch")], "Missing HTTPS header probes")
    baseline = {}
    for phase in ("page", "fetch"):
        normal = samples[f"/hints/standard/{phase}"]
        ensure(len(normal) == 1 and len(normal[0]) == len(set(normal[0])) and set(normal[0]) and
               set(normal[0]) <= allowed and normal == samples[f"/hints/restored/{phase}"] and
               samples[f"/hints/strict/{phase}"] == samples[f"/hints/aggressive/{phase}"] == [[]],
               "Client hint filtering or mode restoration failed")
        baseline[phase] = len(normal[0])
    result["https"] = {"date": data["date"], "upgraded": True, "mixedBlocked": True,
                       "standardHints": baseline, "strictHints": 0, "aggressiveHints": 0, "restored": True,
                       "httpRequests": 0, "warningBeforeFallback": True, "unmatchedCertificateRejected": True}


def link_packets(result, folder):
    data = json.loads((folder / "idle-packets.json").read_bytes())
    names = ("idle-packets.py", "localnet.py", "netlog.py", "service.py")
    ensure(data["ok"] and data["unchangedInventory"] and data["idleSeconds"] >= 90
           and data["baselineSeconds"] >= 10 and data["receiptSHA256"] == result["receiptSHA256"]
           and data["engineHash"] == result["engineHash"] and data["launcherHash"] == result["exeHash"]
           and data["sources"] == {n: sha256(ROOT / "tests" / n) for n in names},
           "Independent network check does not match the package or test")
    zero = {device: dict(rxBytes=0, txBytes=0, rxPackets=0, txPackets=0) for device in ("lo", "orlatest")}
    ensure(data["baseline"] == data["observed"] == zero, "Traffic during the independent network check")
    ensure(data["services"] == [dict(networkType=True, seccomp=True, noNewPrivileges=True)] * 2,
           "Missing network sandbox in independent network check")
    for phase in ("before", "after"):
        local = data[phase]["lo"]
        dummy = data[phase]["orlatest"]
        ensure(set(data[phase]) == set(zero) and local["rxPackets"] == local["txPackets"] == 1
               and local["rxBytes"] == local["txBytes"] > 0 and dummy["txPackets"] == 2
               and dummy["txBytes"] > 0 and dummy["rxBytes"] == dummy["rxPackets"] == 0,
               "Invalid private network controls")
    result["kernelPackets"] = {"date": data["date"], "seconds": data["idleSeconds"],
                               "controls": 2, "observed": 0}


def link_cold_starts(result, folder):
    data = json.loads((folder / "repeated-newtab.json").read_bytes())
    names = ("linux-launch.py", "netlog.py", "service.py", "repeated-newtab.py")
    ensure(data["ok"] and data["sources"] == {n: sha256(ROOT / "tests" / n) for n in names}
           and all(data[k] == result[k] for k in ("receiptSHA256", "engineHash", "extensionFiles",
                                                   "runtimeInventoryHash", "runtimeCount"))
           and data["flagsHash"] == sha256(ROOT / "core/flags.json")
           and data["localStateHash"] == sha256(ROOT / "core/local-state.json")
           and data["preferencesHash"] == sha256(ROOT / "core/preferences.json"),
           "Different cold-start package or test")
    rows = data["trials"]
    ensure(len(rows) == 6, "Missing cold starts")
    last = None
    for i, row in enumerate(rows, start=1):
        start, end = (datetime.fromisoformat(row[k]) for k in ("started", "date"))
        ensure(row["ordinal"] == i and (not last or start > last)
               and (end - start).total_seconds() >= row["seconds"] == 45
               and row["events"] > 0 and row["service"] ==
               [dict(networkType=True, seccomp=True, noNewPrivileges=True)] * 2
               and all(row[k] == [] for k in ("urls", "hosts", "externalTCP", "externalUDP"))
               and row["counts"] == {}, "Unexpected activity or incomplete cold start")
        last = end
    result["coldStarts"] = {"trials": len(rows), "seconds": 45, "webOrigins": 0}


def link_loopback(result, folder):
    data = json.loads((folder / "loopback.json").read_bytes())
    names = ("loopback-local.py", "loopback-session.mjs", "browser.mjs", "localnet.py",
             "rejected_probes.py", "netlog.py")
    ensure(data["ok"] and data["receiptSHA256"] == result["receiptSHA256"]
           and data["engineHash"] == result["engineHash"]
           and data["flagsHash"] == sha256(ROOT / "core/flags.json")
           and data["preferencesHash"] == sha256(ROOT / "core/preferences.json")
           and data["localStateHash"] == sha256(ROOT / "core/local-state.json")
           and data["sources"] == {n: sha256(ROOT / "tests" / n) for n in names},
           "Loopback trial provenance")
    rows = data["trials"]
    ensure([row["host"] for row in rows] == ["127.0.0.1", "127.0.0.2", "::1", "192.0.2.80"]
           and all(row["dns"] == 0 and row["tcpAttempts"] > 0 and row["events"] > 0 for row in rows)
           and all(row["outcome"] == "HTTP 200" and row["requests"] > 0 and row["probes"] == 0
                   for row in rows[:-1])
           and rows[-1]["outcome"] == "ERR_CONNECTION_REFUSED" and rows[-1]["probes"] > 0
           and rows[-1]["requests"] == 0, "Loopback routes or missing positive control")
    result["loopback"] = {"date": data["date"], "local": 3, "probes": 0,
                          "controlProbes": rows[-1]["probes"]}


def link_chromium_network(result, folder, run):
    path = folder / "chromium-network.json"
    if not path.is_file():
        return
    data = json.loads(path.read_bytes())
    names = ("chromium-network.py", "netlog.py", "native-objects.py")
    objects = {key: value["sha256"] for key, value in run["objects"].items() if key.startswith("obj/net/")}
    ensure(data["ok"] and data["engineHash"] == result["engineHash"]
           and data["receiptSHA256"] == result["receiptSHA256"] and data["patches"] == run["patches"]
           and data["version"] == run["version"] and len(objects) >= 4 and data["networkObjects"] == objects
           and data["sources"] == {name: sha256(ROOT / "tests" / name) for name in names}
           and re.fullmatch("[0-9a-f]{64}", data["testExecutableSHA256"])
           and data["commandHash"] and data["interfaces"] == ["lo", "orlatest"] and data["retryLimit"] == 0,
           "Upstream network test provenance")
    groups = {}
    tests = data["outcomes"]
    for case, status in tests.items():
        ensure(re.fullmatch(r"[a-zA-Z0-9_/]+\.[a-zA-Z0-9_/]+", case) and status == "SUCCESS",
               "Unexpected upstream network test result")
        group = case.split(".")[0].split("/")[-1]
        groups[group] = groups.get(group, 0) + 1
    ensure(groups == data["groups"] and len(tests) == 827 and len(groups) == 30 and data["counts"] == {"SUCCESS": len(tests)}
           and groups.get("HostResolverManagerTest", 0) == 114
           and groups.get("HostResolverServiceEndpointRequestTest", 0) == 52
           and sum(v for k, v in groups.items() if k.startswith("HostResolverServiceEndpointRequest")) == 83
           and groups.get("IPAddressTest", 0) >= 30 and groups.get("NetworkIsolationKeyTest", 0) >= 10,
           "Upstream network coverage")
    result["chromiumNetwork"] = {"date": data["date"], "passed": len(tests), "groups": len(groups)}
    old_file = folder / "chromium-network-before-completion.json"
    if old_file.is_file():
        old = json.loads(old_file.read_bytes())
        pilot = json.loads((folder / "chromium-network-loopback.json").read_bytes())
        initial = json.loads((folder / "initial-fork.json").read_bytes())
        for earlier in (old, pilot):
            ensure(not earlier["ok"] and earlier["engineHash"] == initial["engineHash"] != run["engineHash"]
                   and earlier["receiptSHA256"] == initial["receiptSHA256"]
                   and earlier["testExecutableSHA256"] == old["testExecutableSHA256"] != data["testExecutableSHA256"]
                   and earlier["retryLimit"] == 0 and earlier["outcomes"].keys() == tests.keys(),
                   "Different upstream comparison samples")
            tally = {}
            for outcome in earlier["outcomes"].values():
                tally[outcome] = tally.get(outcome, 0) + 1
            ensure(earlier["counts"] == tally, "Incorrect previous test totals")
        case = "HostResolverServiceEndpointRequestTest.Ipv6GloballyReachableCheckAsyncIpLiteral"
        ensure(old["filter"] == data["filter"] and old["interfaces"] == data["interfaces"]
               and old["outcomes"][case] == "CRASH" and old["counts"] == {"SUCCESS": 817, "CRASH": 1, "NOTRUN": 9}
               and pilot["interfaces"] == ["lo"] and pilot["counts"]["SUCCESS"] == 722
               and {k for k in old["networkObjects"] if objects[k] != old["networkObjects"][k]}
               == {"obj/net/dns/dns/host_resolver_manager_service_endpoint_request_impl.o"},
               "The endpoint test, network change or its control does not match")
        result["chromiumNetwork"]["sameTests"] = True
    control_path = folder / "chromium-network-async.json"
    if control_path.is_file():
        fixed = json.loads(control_path.read_bytes())
        earlier = json.loads((folder / "graphics-fork.json").read_bytes())
        ensure(fixed["ok"] and fixed["engineHash"] == earlier["engineHash"] != data["engineHash"]
               and fixed["receiptSHA256"] == earlier["receiptSHA256"]
               and fixed["patches"] == earlier["patches"] and fixed["date"] < data["date"]
               and all(fixed[k] == data[k] for k in ("outcomes", "filter", "groups", "counts", "interfaces",
                                                      "retryLimit", "networkObjects", "version"))
               and all(fixed["sources"][name] == data["sources"][name] for name in ("chromium-network.py", "netlog.py")),
               "Regression in the previously fixed resolver selection")
        result["chromiumNetwork"]["confirmed"] = True


def previous_graphics_build(result, folder):
    receipt = (folder / "graphics-build.json").read_bytes()
    previous = json.loads(receipt)
    previous["receiptSHA256"] = hashlib.sha256(receipt).hexdigest()
    runtime = previous["runtimeFiles"]
    previous["runtimeCount"] = len(runtime)
    build = json.loads((folder / "graphics-fork.json").read_bytes())
    ensure(build["ok"] and all(k["passed"] for k in build["checks"])
           and len(build["patches"]) == 15 and len(build["objects"]) == 22
           and previous["engineHash"] == runtime["chrome"] == build["engineHash"] != result["engineHash"]
           and previous["receiptSHA256"] == build["receiptSHA256"] != result["receiptSHA256"]
           and previous["runtimeCount"] == result["runtimeCount"]
           and all(previous[k] == result[k] for k in ("extensionFiles", "exeHash", "updaterHash", "museHash",
                                                      "engine", "revision", "version")),
           "Unrelated historical engine or UI")
    updated = dict(runtime, chrome=result["engineHash"])
    inventory = json.dumps(updated, sort_keys=True, separators=(",", ":")).encode()
    ensure(hashlib.sha256(inventory).hexdigest() == result["runtimeInventoryHash"],
           "The browser comparison changed more than the engine")
    for report in ("network-gui-35s", "network-gui-300s", "active-network"):
        raw = (folder / ("graphics-" + report + ".json")).read_bytes()
        audit = json.loads(raw)
        ensure(audit["engineHash"] == previous["engineHash"] and audit["extensionFiles"] == previous["extensionFiles"]
               and audit["runtimeCount"] == previous["runtimeCount"]
               and not audit["externalTCP"] and not audit["externalUDP"]
               and (report == "network-gui-35s" or hashlib.sha256(raw).hexdigest() == build["evidence"][report + ".json"]),
               "Mismatched network control")
        if report == "active-network":
            ensure(audit["noExternalRequestsObserved"] and not audit["externalWeb"], "Earlier active audit")
        else:
            ensure(audit["unchangedInventory"] and audit["receiptSHA256"] == previous["receiptSHA256"]
                   and not audit["hosts"] and not audit["urls"]
                   and audit["seconds"] == (35 if report == "network-gui-35s" else 300), "Earlier idle audit")
    return previous


def link_presentation_trials(result, folder, run):
    previous = previous_graphics_build(result, folder)
    receipts = {previous["engineHash"], result["engineHash"]}
    patch = "0017-worker-idle.patch"
    fixed = dict(run["patches"])
    fixed.pop(patch)
    end = None
    for name, count in (("frames", 24), ("worker", 25)):
        prefix = name + "-trial-"
        receipt = (folder / (prefix + "build.json")).read_bytes()
        trial = json.loads(receipt)
        trial["receiptSHA256"] = hashlib.sha256(receipt).hexdigest()
        trial["runtimeCount"] = len(trial["runtimeFiles"])
        build = json.loads((folder / (prefix + "objects.json")).read_bytes())
        pilot = json.loads((folder / (prefix + "pilot.json")).read_bytes())
        check_website_inputs(trial, pilot, "linux")
        ensure(trial["engineHash"] not in receipts
               and trial["runtimeFiles"] == dict(previous["runtimeFiles"], chrome=trial["engineHash"])
               and all(trial[k] == previous[k] for k in ("extensionFiles", "engine", "exeHash", "museHash",
                                                        "updaterHash", "revision", "version")),
               "Unrelated pilot build")
        receipts.add(trial["engineHash"])
        patches = dict(build["patches"])
        if name == "worker":
            ensure(patches.pop(patch) == "cefa553c08e9127acece04da31de436ebc6199e3b75ea07a0364bc7257f2b623"
                   and build["patches"][patch] != run["patches"][patch], "Incorrect worker control")
        ensure(build["args"] == run["args"] and patches == fixed and len(build["objects"]) == count
               and all(row["sha256"] == run["objects"][k]["sha256"]
                       for k, row in build["objects"].items() if not k.endswith("/service_worker_event_queue.o")),
               "Unexpected build differences in control")
        ensure(pilot["ok"] and pilot["pilot"] and pilot["offline"] and pilot["display"] == "Xvfb"
               and pilot["sourceSHA256"] == sha256(ROOT / "tests/sidebar-window.mjs")
               and not (pilot["crashes"] or pilot["pageErrors"] or pilot["outsideRequests"])
               and pilot["loads"] == {"whatsapp": 1, "discord": 2, "article": 1}
               and [c["split"] for c in pilot["checkpoints"]] == [0, 0, 0, 2]
               and [c["controlSuspended"] for c in pilot["checkpoints"]] == [False, False, True, False]
               and all(c["draftReady"] for c in [*pilot["checkpoints"], pilot["final"]])
               and (not end or pilot["started"] > end), "Incomplete short graphical control")
        end = pilot["finished"]
    failed = json.loads((folder / "worker-trial-idle.json").read_bytes())
    check_website_inputs(trial, failed, "linux")
    ensure(failed["started"] > end and not failed["pilot"] and not failed["ok"]
           and failed["offline"] and failed["minutes"] == 30 and failed["crashes"] == 1
           and not failed["outsideRequests"] and len(failed["checkpoints"]) == 1
           and failed["diagnostic"] == {
               "source": "third_party/blink/renderer/modules/service_worker/service_worker_event_queue.cc",
               "line": 190, "check": "HasScheduledIdleCallback"}
           and failed["sources"] == {p: sha256(ROOT / p) for p in (
               "tests/sidebar-idle.mjs", "core/apps.ts", "core/settings.ts", "core/worker.ts", "core/content.ts")},
           "Different idle control")
    desktop = json.loads((folder / "worker-trial-window.json").read_bytes())
    check_website_inputs(trial, desktop, "linux")
    ensure(desktop["sourceSHA256"] == pilot["sourceSHA256"] and desktop["offline"]
           and not desktop["pilot"] and not desktop["ok"] and desktop["crashes"] == 1
           and desktop["diagnostic"] == failed["diagnostic"] and desktop["display"] == "Xvfb"
           and desktop["checkpoints"][-1]["seconds"] >= 1499
           and desktop["checkpoints"][-1]["draftReady"], "Unexpected prior desktop window trial")
    active = sidebar_run(trial, folder / "worker-trial-session.json", "linux")
    ensure(active["started"] > end and active["finished"] > desktop["finished"], "Different comparison session")
    audits = {}
    for label, build in (("graphics", previous), ("worker-trial", trial)):
        filename = label + "-network-gui-21600s.json"
        if not (folder / filename).is_file():
            continue
        observed = json.loads((folder / filename).read_bytes())
        state = {"networkType": True, "seccomp": True, "noNewPrivileges": True}
        ensure(observed["receiptSHA256"] == build["receiptSHA256"] and observed["service"] == [state, state]
               and observed["sources"] == {name: sha256(ROOT / "tests" / name) for name in
                                            ("service.py", "linux-launch.py", "netlog.py")},
               "Unrelated historical network session")
        runtime = json.dumps(build["runtimeFiles"], sort_keys=True, separators=(",", ":")).encode()
        control = dict(build, archive="Orla-Linux-fork-x64.tar.gz",
                       runtimeInventoryHash=hashlib.sha256(runtime).hexdigest())
        link_audit(control, folder, 21600, prefix=label + "-")
        audits[label] = control["idleNetwork"]
    result["presentationTrials"] = {"pilots": 2, "workerFailure": failed["diagnostic"]["check"],
                                    "activeCycles": active["cycles"], "audits": audits,
                                    "windowLastCheck": desktop["checkpoints"][-1]["seconds"],
                                    "finished": max(failed["finished"], desktop["finished"])}


def link_chromium_frames(result, folder, run):
    path = folder / "chromium-frames.json"
    if not path.is_file():
        return
    previous = previous_graphics_build(result, folder)
    link_presentation_trials(result, folder, run)
    old = json.loads((folder / "graphics-fork.json").read_bytes())
    before = json.loads((folder / "chromium-frames-before.json").read_bytes())
    after = json.loads(path.read_bytes())
    added = {"LayerTreeViewTest.DelayedPresentationsPreserveFrameOrder",
             "ServiceWorkerEventQueueTest.SetIdleDelayBeforeStart",
             "ServiceWorkerEventQueueTest.ZeroDelayBeforeStartKeepsQueuedEvent",
             "ServiceWorkerEventQueueTest.IdleDelayDuringSynchronousCompletion",
             "ServiceWorkerEventQueueTest.KeepAliveDefersIdleDelayChange",
             "ServiceWorkerEventQueueTest.ZeroDelayWaitsForKeepAliveRelease"}
    sources = {name: sha256(ROOT / "tests" / name) for name in
               ("blink-target.py", "chromium-frames.py", "chromium-network.py", "netlog.py")}
    objects = {"obj/third_party/blink/renderer/" + name + ".o" for name in (
        "platform/platform/layer_tree_view", "platform/platform/widget_base",
        "platform/blink_platform_unittests_sources/layer_tree_view_unittest",
        "modules/service_worker/service_worker/service_worker_event_queue",
        "modules/unit_tests/service_worker_event_queue_test")}
    targets = {"blink_platform_unittests": "platform", "blink_unittests": "controller"}
    startup = {"obj/third_party/blink/renderer/" + subdir + "/" + name + "_sources/run_all_tests.o"
               for name, subdir in targets.items()}
    rules = {"obj/third_party/blink/renderer/" + subdir + "/" + name + ".ninja"
             for name, subdir in targets.items()}
    initial = json.loads((folder / "chromium-frames-initial-runtime.json").read_bytes())
    stopped = {k for k, status in initial["outcomes"].items() if status == "CRASH"}
    ensure(initial["receiptSHA256"] == previous["receiptSHA256"] and initial["engineHash"] == previous["engineHash"]
           and initial["baseline"] and not initial["ok"] and initial["patches"] == old["patches"]
           and initial["retryLimit"] == 0 and initial["date"] < before["started"]
           and initial["filter"] == ":".join(before["filters"][key] for key in targets)
           and initial["outcomes"].keys() == before["outcomes"].keys()
           and initial["objects"] == {k: before["objects"][k] for k in objects}
           and initial["counts"] == {"SUCCESS": 26, "NOTRUN": 18, "CRASH": 2}
           and all(list(initial["outcomes"].values()).count(k) == v for k, v in initial["counts"].items())
           and stopped == {"ServiceWorkerEventQueueTest.IdleTimer", "ServiceWorkerEventQueueTest.AbortQueuedEventOnDestruction"},
           "Unexpected early Blink test startup results")
    objects.update(startup)
    ensure(old["patches"].items() <= run["patches"].items()
           and run["patches"].keys() - old["patches"].keys() ==
           {"0016-presentation-batches.patch", "0017-worker-idle.patch"}, "Unexpected patches in Blink comparison")
    for data, build, package, baseline in ((before, old, previous, True), (after, run, result, False)):
        tests = data["outcomes"]
        group_counts = {}
        for case, status in tests.items():
            ensure(re.fullmatch(r"[a-zA-Z0-9_/]+\.[a-zA-Z0-9_/]+", case) and status == "SUCCESS",
                   "Unexpected Blink result")
            group = case.split(".")[0]
            group_counts[group] = group_counts.get(group, 0) + 1
        ensure(data["baseline"] is baseline and data["ok"] and data["retryLimit"] == 0
               and data["started"] < data["date"] and data["sources"] == sources
               and data["objects"].keys() == objects and data["batchLimit"] == 1
               and data["sizes"] == {"blink_unittests": 12 if baseline else 17,
                                     "blink_platform_unittests": 34 if baseline else 35}
               and data["exitCodes"] == dict.fromkeys(targets, 0) and data["filters"].keys() == targets.keys()
               and data["testExecutables"].keys() == targets.keys() and sum(data["sizes"].values()) == len(tests)
               and data["engineHash"] == package["engineHash"] and data["receiptSHA256"] == package["receiptSHA256"]
               and data["version"] == build["version"] and data["patches"] == build["patches"]
               and data["commands"].keys() == objects | set(targets) and all(data["commands"].values())
               and set(data["rules"]) == rules and all(data["objects"][k] == before["objects"][k] for k in startup)
               # previous_graphics_build confirms every runtime file except chrome is unchanged.
               and data["snapshots"] == {k: previous["runtimeFiles"][k] for k in
                                         ("snapshot_blob.bin", "v8_context_snapshot.bin")}
               and all(re.fullmatch("[0-9a-f]{64}", h) for h in
                       [*data["objects"].values(), *data["rules"].values(), *data["testExecutables"].values()]),
               "Blink test provenance")
        ensure(data["counts"] == {"SUCCESS": len(tests)} and data["groups"] == group_counts
               and group_counts["ServiceWorkerEventQueueTest"] == (12 if baseline else 17)
               and "LayerTreeViewTest.RunPresentationCallbackOnSuccess" in tests
               and "ServiceWorkerEventQueueTest.IdleTimer" in tests and len(tests) >= 30, "Incomplete Blink tests")
    ensure(before["filters"] == after["filters"] and before["rules"] == after["rules"]
           and before["commands"] == after["commands"] and before["date"] < after["started"]
           and all(before["testExecutables"][name] != after["testExecutables"][name] for name in targets)
           and not added.intersection(before["outcomes"])
           and set(before["outcomes"]) | added == set(after["outcomes"]),
           "Missing Blink comparison or different filter")
    production = {name for name in objects - startup if not name.endswith(("_test.o", "_unittest.o"))}
    ensure(len(production) == 3 and all(after["objects"][name] == run["objects"][name]["sha256"]
                                       and after["commands"][name] == run["objects"][name]["commandHash"]
                                       for name in production), "Unexpected Blink object")
    result["chromiumFrames"] = {"passed": len(after["outcomes"]), "groups": len(after["groups"]),
                                "before": len(before["outcomes"]), "added": sorted(added),
                                "worker": after["groups"]["ServiceWorkerEventQueueTest"]}


def link_fork(result, folder, suites, seconds):
    def read(name):
        return json.loads((folder / (name + ".json")).read_bytes())

    rev = json.loads((ROOT / "core/revision.json").read_bytes())
    run = read("fork")
    ensure(run["ok"] and run["version"] == rev["version"] and
           rev["commit"] == run["revision"] == result["revision"] and
           result["engine"] == "Chromium + Orla" and run["engineHash"] == result["engineHash"] and
           run["receiptSHA256"] == result["receiptSHA256"] and run["link"]["commandHash"],
           "Fork provenance")
    ensure(run["args"] == (ROOT / "core/args.gn").read_text().splitlines() and
           len(run["objects"]) >= 25 and
           all(any(key.endswith("/" + name + ".o") for key in run["objects"])
               for name in ("component_updater_service", "network_time_tracker", "aim_eligibility_service_features",
                            "optimization_guide_on_device_model_installer", "soda_installer",
                            "logo_service_impl", "one_google_bar_loader_impl",
                            "spellcheck_hunspell_dictionary", "host_resolver_manager_request_impl",
                            "host_resolver_manager_service_endpoint_request_impl",
                            "layer_tree_view", "widget_base", "service_worker_event_queue")),
           "Fork build evidence")
    ensure(run["patches"] == {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                              for p in (ROOT / "patches").glob("*.patch")}, "Different patches")
    required = {"launcher", "native-pages", "native-canvas", "native-dock", "sandbox", "speech",
                "window-panel", "muse-linux", "integration", "vault-concurrency", "active-network",
                "network-sandbox", "dns", "doh", "https", "newtab", "dictionary"}
    if seconds:
        required.add("idle")
    ensure(required <= {row["name"] for row in run["checks"]} and
           all(r["passed"] for r in run["checks"]), "Missing fork checks")
    for row in run["checks"]:
        check = row["name"]
        name = {"launcher": "linux-launch.py", "idle": "linux-launch.py",
                "dns": "dns-local.py", "doh": "dns-local.py", "https": "https-local.py",
                "speech": "speech-local.py", "newtab": "newtab-local.py",
                "dictionary": "dictionary-local.py",
                "active-network": "active-audit.py"}.get(check, check + ".mjs")
        ensure(Path(name).name == name and
               row["sourceSHA256"] == hashlib.sha256((ROOT / "tests" / name).read_bytes()).hexdigest(),
               "Native test changed: " + check)
    names = {n + ".json" for n in required - {"idle"}}
    if seconds:
        names.add("network-gui" + (f"-{seconds}s" if seconds != 60 else "") + ".json")
    ensure(names <= run["evidence"].keys(), "Missing fork reports")
    for name, digest in run["evidence"].items():
        ensure(Path(name).name == name and name.endswith(".json") and
               hashlib.sha256((folder / name).read_bytes()).hexdigest() == digest, "Fork report: " + name)
    ensure(link_tests(result, folder, "linux", portable=False) == suites, "Fork integration sources")
    ensure(sorted(r["profile"] for r in read("launcher")) == ["estudo", "pessoal", "trabalho"],
           "Launcher profiles")
    ensure(read("native-pages")["ok"] and not read("native-pages")["control"] and
           read("native-pages")["normalized"] == {"page": True, "worker": True}, "Native pages")
    canvas = read("native-canvas")
    ensure(canvas["ok"] and not canvas["baselineOnly"] and
           [r["mode"] for r in canvas["modes"]] == ["default", "enabled", "disabled"], "Canvas trials")
    ensure(read("native-dock")["ok"] and "splitSites" in read("native-dock")["widths"] and
           read("window-panel")["ok"] and read("sandbox")["rendererChecksPassed"] and
           read("muse-linux")["ok"] and read("muse-linux")["opened"]
           and read("muse-linux")["helperSHA256"] == result["museHash"],
           "Native UI or sandbox")
    if seconds:
        link_audit(result, folder, seconds)
    link_session(result, folder, "linux")
    link_dns(result, folder, control=False)
    link_https(result, folder)
    link_packets(result, folder)
    link_cold_starts(result, folder)
    link_loopback(result, folder)
    link_chromium_network(result, folder, run)
    link_chromium_frames(result, folder, run)
    link_panel_workflow(result, folder, "linux")
    link_sidebar_session(result, folder, "linux")
    link_sidebar_window(result, folder)
    page = read("newtab")
    names = ("newtab-local.py", "newtab-session.mjs", "localnet.py", "browser.mjs", "netlog.py")
    ensure(page["ok"] and page["builtinTab"] and not page["extensionLoaded"] and page["unchangedInventory"]
           and page["idleSeconds"] >= 20 and page["events"] > 0
           and page["receiptSHA256"] == result["receiptSHA256"] and page["engineHash"] == result["engineHash"]
           and page["sources"] == {n: sha256(ROOT / "tests" / n) for n in names}
           and page["flagsHash"] == sha256(ROOT / "core/flags.json")
           and page["preferencesHash"] == sha256(ROOT / "core/preferences.json")
           and page["localStateHash"] == sha256(ROOT / "core/local-state.json")
           and page["hosts"] == page["destinations"] == page["webOrigins"] == 0
           and not page["counts"] and not page["googleBar"] and not page["logo"], "Built-in new tab")
    result["builtInTab"] = {"date": page["date"], "seconds": page["idleSeconds"], "webOrigins": 0}
    dictionary = read("dictionary")
    names = ("dictionary-local.py", "dictionary-session.mjs", "rejected_probes.py",
             "localnet.py", "browser.mjs", "netlog.py")
    ensure(dictionary["ok"] and dictionary["receiptSHA256"] == result["receiptSHA256"]
           and dictionary["engineHash"] == result["engineHash"]
           and dictionary["flagsHash"] == sha256(ROOT / "core/flags.json")
           and dictionary["sources"] == {n: sha256(ROOT / "tests" / n) for n in names},
           "Dictionary trial provenance")
    first, retry = dictionary["trials"]
    ensure(first["mode"] == "automatic" and not first["dictionary"]
           and first["origins"] == first["resolverHosts"] == first["rejectedIPv6Probes"] == 0
           and retry["mode"] == "retry" and retry["dictionary"] and retry["origins"] == 1
           and all(t["events"] > 0 and not t["sentEvents"] for t in (first, retry)),
           "Automatic dictionary download or no explicit retry")
    result["dictionary"] = {"date": dictionary["date"], "automatic": False, "retry": True}
    speech = read("speech")
    names = ("speech-local.py", "speech-session.mjs", "rejected_probes.py", "localnet.py", "browser.mjs", "netlog.py")
    ensure(speech["ok"] and speech["sources"] == {n: sha256(ROOT / "tests" / n) for n in names}
           and speech["receiptSHA256"] == result["receiptSHA256"]
           and speech["engineHash"] == result["engineHash"]
           and speech["flagsHash"] == sha256(ROOT / "core/flags.json"), "Speech control mismatch")
    off, on = speech["trials"]
    ensure(not off["captions"] and not off["origins"] and not off["updater"]
           and off["externalDestinations"] == off["rejectedIPv6Probes"] == 0
           and on["captions"] and on["updater"] and on["origins"] == 1
           and on["rejectedIPv6Probes"] >= 0
           and on["externalDestinations"] == int(on["rejectedIPv6Probes"] > 0)
           and all(t["events"] > 0 and not t["sentEvents"] for t in (off, on)),
           "Speech trial failed")
    result["speech"] = {"explicitRequest": True, "preemptive": False, "date": speech["date"],
                        "rejectedIPv6Probes": on["rejectedIPv6Probes"]}
    link_network_service(result, folder, "linux", seconds)
    for duration, field in ((35, "shortIdleNetwork"), (21600, "extendedIdleNetwork")):
        if seconds == duration or not (folder / f"network-gui-{duration}s.json").is_file():
            continue
        extra = result.copy()
        link_audit(extra, folder, duration)
        link_network_service(extra, folder, "linux", duration)
        result[field] = extra["idleNetwork"]
    result["nativeChecks"] = len(run["checks"])
    result["verifiedObjects"] = len(run["objects"])

def checked_resolver_hosts(observation, *, windows, local_page):
    """Accept only the fixture and the exact proxy-discovery name observed on Windows."""
    hosts = observation["hosts"]
    ensure(isinstance(hosts, list) and hosts == sorted(set(hosts)), "Invalid resolver observations")
    for entry in hosts:
        if windows and entry.lower() == "wpad:80":
            continue
        match = re.fullmatch(r"(?:http://)?(?:127\.0\.0\.1|localhost|\[::1\]):([0-9]{1,5})", entry)
        ensure(local_page and match and 0 < int(match.group(1)) <= 65535,
               "Unexpected resolver name during local test")
    return {"proxyDiscovery": any(x.lower() == "wpad:80" for x in hosts),
            "distinctNames": len(hosts)}


def link_audit(result, folder, seconds, *, prefix=""):
    name = prefix + "network-gui" + (f"-{seconds}s" if seconds != 60 else "") + ".json"
    audit = json.loads((folder / name).read_text(encoding="utf-8"))
    ensure(audit["seconds"]==seconds and audit["events"]>0, "Empty or shorter audit")
    ensure(audit["urls"] == [] and audit["externalTCP"] == [] and audit["externalUDP"] == [],
           "External activity in idle session")
    windows = result["archive"] == "Orla-Windows-x64.zip"
    expected_mode = "Windows GUI" if windows else "Linux Xvfb GUI"
    ensure(audit["mode"] == expected_mode + ", clean profile and launcher preferences, idle new tab, no DevTools",
           "Incorrect graphical test mode")
    names = checked_resolver_hosts(audit, windows=windows, local_page=False)
    ensure(not any(audit["counts"].values()), "Unexpected transport events in idle session")
    ensure(audit.get("extensionFiles")==result["extensionFiles"] and
           audit.get("engineHash")==result["engineHash"], "Network test used other assets")
    if audit.get("runtimeInventoryHash"):
        ensure(audit["runtimeInventoryHash"] == result["runtimeInventoryHash"] and
               audit["runtimeCount"] == result["runtimeCount"] and audit["unchangedInventory"],
               "Different network runtime")
    elif seconds >= 21600:
        raise ValueError("Missing runtime inventory in extended audit")
    for field, path in (("flagsHash","flags.json"),("preferencesHash","preferences.json"),("localStateHash","local-state.json")):
        ensure(audit.get(field)==hashlib.sha256((ROOT/"core"/path).read_bytes()).hexdigest(), "Other audit configuration: "+path)
    result["idleNetwork"] = {"date":audit["date"],"seconds":seconds, "resolver":names,
                             "events":audit["events"],"urls":len(audit["urls"]),
                             "externalTCP":len(audit["externalTCP"]),"externalUDP":len(audit["externalUDP"])}


def link_session(result, folder, platform):
    data = json.loads((folder / "active-network.json").read_bytes())
    names = checked_resolver_hosts(data, windows=platform == "win32", local_page=True)
    ensure(data["platform"] == platform and data["events"] > 0 and len(data["checks"]) == 5 and
           "http://127.0.0.1" in data["urls"], "Incomplete local UI session")
    ensure(data["noExternalRequestsObserved"] and set(data["urls"]) <=
           {"http://127.0.0.1", "http://localhost", "http://::1"} and
           data["externalWeb"] == [] and data["externalTCP"] == [] and data["externalUDP"] == [],
           "External requests in local UI session")
    for field in ("extensionFiles", "engineHash", "runtimeInventoryHash", "runtimeCount"):
        ensure(data[field] == result[field], "Other session build: " + field)
    for field, name in (("flagsHash", "flags.json"), ("preferencesHash", "preferences.json"),
                        ("localStateHash", "local-state.json")):
        ensure(data[field] == hashlib.sha256((ROOT / "core" / name).read_bytes()).hexdigest(),
               "Other session settings: " + field)
    for name in ("active-audit.py", "local-session.mjs", "netlog.py", "browser.mjs"):
        ensure(data["sources"][name] == hashlib.sha256((ROOT / "tests" / name).read_bytes()).hexdigest(),
               "Changed session test: " + name)
    result["activeNetwork"] = {"date": data["date"], "events": data["events"], "checks": len(data["checks"]),
                               "resolver": names,
                               "externalWeb": len(data["externalWeb"]), "externalTCP": len(data["externalTCP"]),
                               "externalUDP": len(data["externalUDP"])}


def check_website_inputs(result, data, platform="win32"):
    inputs = ["core/flags.json", "core/preferences.json", "core/local-state.json",
              "tests/browser.mjs", "tests/until.mjs", "tests/inventory.mjs"]
    ensure(data.get("platform") == platform and data["started"] < data["finished"] and
           data["inputs"] == {p: sha256(ROOT / p) for p in inputs} and
           data["extensionCount"] == len(result["extensionFiles"]) and
           all(data[k] == result[k] for k in ("receiptSHA256", "engineHash", "runtimeCount")),
           "Session test used a different package or configuration")


def link_panel_workflow(result, folder, system):
    if system == "win32" and (folder / "windows-panel.json").is_file():
        data = json.loads((folder / "windows-panel.json").read_bytes())
        check_website_inputs(result, data, system)
        scripts = ("windows-panel.py", "windows-panel.mjs", "windows-launch.py", "article.mjs", "netlog.py")
        views = ("adicionar", "painel", "muse", "divisao")
        ensure(data["scripts"] == {item: sha256(ROOT / "tests" / item) for item in scripts} and
               data["images"] == {k: sha256(folder / f"janela-{k}.png") for k in views} and
               len(set(data["images"].values())) == len(views) and
               all(data.get(k) is True for k in ("ok", "singlePanel", "excerptOnly", "reused", "leftApp", "restored"))
               and data["loads"] == data["covers"] == 2 and data["unexpected"] == data["crashes"] == 0
               and type(data["dismissedNewTabPrompt"]) is bool, "Windows panel screenshots did not match this run")
        result["windowsPanel"] = dict(finished=data["finished"], views=list(views), reused=True, excerptOnly=True)
    windows = folder / "app-windows.json"
    if windows.is_file():
        data = json.loads(windows.read_bytes())
        check_website_inputs(result, data, system)
        keys = ("offline", "sharedOrder", "independentSplits", "separateProfile",
                "restoredOrder", "sessionReset", "ok")
        ensure(data["sourceSHA256"] == sha256(ROOT / "tests/app-windows.mjs")
               and data["appsSHA256"] == sha256(ROOT / "core/apps.ts")
               and all(data.get(k) is True for k in keys)
               and data["unchangedDrafts"] == 2 and data["launches"] == 3 and data["loads"] == 4
               and data["unexpected"] == data["crashes"] == data["pageErrors"] == 0,
               "App or profile state mixed between windows")
        result["appWindows"] = dict(finished=data["finished"], independentSplits=True,
                                    separateProfile=True, unchangedDrafts=2, restoredOrder=True)
    path = folder / "panel-workflow.json"
    if not path.is_file():
        return
    data = json.loads(path.read_bytes())
    check_website_inputs(result, data, system)
    keys = ("offline", "singlePanel", "leftApp", "excerptOnly", "restored", "ok")
    ensure(data["sourceSHA256"] == sha256(ROOT / "tests/panel-workflow.mjs")
           and all(data.get(k) is True for k in keys) and data["articleLoads"] == data["appLoads"] == 1
           and data["unexpected"] == 0, "Panel workflow did not isolate the selected passage")
    result["panelWorkflow"] = {"finished": data["finished"], "excerptOnly": True, "restored": True}


def verified_sidebar_pause(result, report, system):
    data = json.loads(report.read_bytes())
    check_website_inputs(result, data, system)
    inputs = ("tests/sidebar-idle.mjs", "core/apps.ts", "core/settings.ts", "core/worker.ts", "core/content.ts")
    checks = data["checkpoints"]
    duration = (datetime.fromisoformat(data["finished"]) - datetime.fromisoformat(data["started"])).total_seconds()
    ensure(data["sources"] == {p: sha256(ROOT / p) for p in inputs}
           and data["ok"] and not data["pilot"] and data["offline"] and data["minutes"] == 30
           and data["crashes"] == data["pageErrors"] == data["outsideRequests"] == 0
           and data["loads"] == {"whatsapp": 1, "discord": 2} and data["finalTabs"] == 3
           and data["controlReloaded"] and data["unchangedDraft"], "Incomplete automatic suspension test")
    ensure(len(checks) == 6 and all(c["tabs"] == 3 and c["home"] and c["draftReady"] and c["inactive"]
                                     for c in checks)
           and all(c["controlSuspended"] is False and c["seconds"] + 1 >= t
                   for c, t in zip(checks[:-1], (0, 300, 900, 1500, 1740)))
           and all(a["seconds"] < b["seconds"] for a, b in zip(checks, checks[1:]))
           and checks[-1]["controlSuspended"] is True and checks[-1]["draftAge"] >= 1800
           and duration + 1 >= checks[-1]["seconds"] >= 1795, "Missing natural discard or protected draft")
    summary = {"finished": data["finished"], "draftAge": checks[-1]["draftAge"],
               "seconds": checks[-1]["seconds"], "unchangedDraft": True, "controlReloaded": True}
    return data, summary


def link_sidebar_idle(result, folder, system):
    report = folder / "sidebar-idle.json"
    repeat = folder / "sidebar-idle-confirmation.json"
    if not report.is_file():
        ensure(not repeat.is_file(), "Second pause without the first one")
        return
    data, result["sidebarIdle"] = verified_sidebar_pause(result, report, system)
    if repeat.is_file():
        other, result["sidebarIdleConfirmation"] = verified_sidebar_pause(result, repeat, system)
        ensure(datetime.fromisoformat(other["started"]) > datetime.fromisoformat(data["finished"]),
               "Idle sessions overlap")


    previous = folder / "interrupted-sidebar-idle.json"
    if previous.is_file():
        control = previous_graphics_build(result, folder)
        attempt = json.loads(previous.read_bytes())
        retest = json.loads((folder / "graphics-idle-retest.json").read_bytes())
        for trial in (attempt, retest):
            check_website_inputs(control, trial, system)
            ensure(trial["sources"] == data["sources"] and not trial["pilot"] and not trial["ok"]
                   and trial["offline"] and trial["crashes"] == 3 and not trial["outsideRequests"]
                   and trial["finished"] < data["started"] and trial["minutes"] == data["minutes"],
                   "Different control or protocol in interrupted standby test")
        ensure(attempt["finished"] < retest["started"] and
               retest["diagnostic"] == {"idleTimer": 1, "frameQueue": 2}, "Missing failure summary")
        prior = sidebar_run(control, folder / "graphics-sidebar-session.json", system)
        result["interruptedSidebarIdle"] = {"crashes": attempt["crashes"], "finished": attempt["finished"],
                                            "lastCheck": attempt["checkpoints"][-1]["seconds"],
                                            "repeat": retest["diagnostic"], "activeCycles": prior["cycles"]}


def link_sidebar_window(result, folder):
    path = folder / "sidebar-window.json"
    if not path.is_file():
        return
    data = json.loads(path.read_bytes())
    check_website_inputs(result, data, "linux")
    checks = data["checkpoints"]
    duration = (datetime.fromisoformat(data["finished"]) - datetime.fromisoformat(data["started"])).total_seconds()
    ensure(data["ok"] and data["offline"] and data["display"] == "Xvfb" and not data["pilot"]
           and data["sourceSHA256"] == sha256(ROOT / "tests/sidebar-window.mjs")
           and data["railWidth"] == 64 and data["loads"] == {"whatsapp": 1, "discord": 2, "article": 1}
           and data["outsideRequests"] == data["crashes"] == data["pageErrors"] == 0,
           "Unexpected content in desktop sidebar test")
    checkpoints = checks + [data["final"]]
    ensure(len(checks) == 10
           and all(t["rails"] == 1 and t["tabs"] == 4 and t["draftReady"] and t["articleActive"]
                   for t in checkpoints)
           and [t["split"] for t in checkpoints] == [0] * 6 + [2] * 4 + [0]
           and all(t["seconds"] + 1 >= at for t, at in zip(checks,
                   (0, 300, 900, 1500, 1740, 1785, 2100, 2700, 3300, 3600)))
           and all(a["seconds"] < b["seconds"] for a, b in zip(checks, checks[1:]))
           and all(s["controlSuspended"] is False for s in checks[:5])
           and checks[5]["controlSuspended"] is True and checks[6]["controlSuspended"] is False
           and duration + 1 >= data["final"]["seconds"] >= checks[-1]["seconds"] >= 3599,
           "Missing hour of graphical testing, automatic suspension or split-view recovery")
    result["sidebarWindow"] = {"finished": data["finished"], "width": data["railWidth"],
                               "seconds": data["final"]["seconds"], "controlAt": checks[5]["seconds"],
                               "crashes": data["crashes"]}
    previous = folder / "before-sidebar-window.json"
    if previous.is_file():
        pilot = json.loads(previous.read_bytes())
        check_website_inputs(previous_graphics_build(result, folder), pilot, "linux")
        ensure(pilot["sourceSHA256"] == data["sourceSHA256"] and pilot["offline"] and pilot["pilot"]
               and not pilot["ok"] and pilot["crashes"] > 0 and pilot["display"] == data["display"]
               and pilot["railWidth"] == data["railWidth"] and pilot["finished"] < data["started"]
               and pilot["diagnostic"] == {
                   "source": "third_party/blink/renderer/platform/widget/compositing/layer_tree_view.cc",
                   "line": 559, "queueSize": 61, "expectedMax": 60}, "Different graphical control")
        result["sidebarWindow"]["previousQueueSize"] = pilot["diagnostic"]["queueSize"]


def link_sidebar_session(result, folder, system):
    link_sidebar_idle(result, folder, system)
    report = folder / "sidebar-session.json"
    second = folder / "sidebar-confirmation.json"
    if second.is_file():
        ensure(report.is_file(), "Second run without a baseline")
    if report.is_file():
        first = sidebar_run(result, report, system)
        result["sidebarSession"] = first
        if second.is_file():
            extra = sidebar_run(result, second, system)
            ensure(datetime.fromisoformat(extra["started"]) > datetime.fromisoformat(first["finished"]),
                   "Second sidebar run overlaps the first")
            result["sidebarConfirmation"] = extra
        initial = folder / "initial-sidebar-session.json"
        if initial.is_file():
            older = json.loads(initial.read_bytes())
            build = json.loads((folder / "initial-fork.json").read_bytes())
            ensure(older["inputs"] == json.loads(report.read_bytes())["inputs"]
                   and older["sources"] == {p: sha256(ROOT / p) for p in ("tests/sidebar-session.mjs", "core/apps.ts")}
                   and older["engineHash"] == build["engineHash"] != result["engineHash"]
                   and older["receiptSHA256"] == build["receiptSHA256"] != result["receiptSHA256"]
                   and older["platform"] == system and older["offline"] and older["ok"] is False
                   and older["started"] < older["finished"] < first["started"] and older["crashes"] > 0,
                   "Earlier sidebar run does not belong to the previous engine")
            result["previousSidebar"] = {k: older[k] for k in ("cycles", "crashes", "finished", "engineHash")}


def sidebar_run(result, report, system):
    data = json.loads(report.read_bytes())
    check_website_inputs(result, data, system)
    ensure(data["sources"] == {p: sha256(ROOT / p) for p in ("tests/sidebar-session.mjs", "core/apps.ts")}
           and data["ok"] and data["offline"] and data["cycles"] == data["previews"] == 60
           and data["splits"] == 120 and data["draftChecks"] == 301
           and data["crashes"] == data["pageErrors"] == data["outsideRequests"] == 0
           and data["loads"] == dict.fromkeys(("whatsapp", "instagram", "discord", "x", "telegram"), 1)
           and data["finalTabs"] == 6, "Incomplete sidebar endurance test")
    duration = (datetime.fromisoformat(data["finished"]) - datetime.fromisoformat(data["started"])).total_seconds()
    checks = data["checkpoints"]
    ensure(duration + 1 >= data["elapsedSeconds"] >= 3600
           and [c["cycle"] for c in checks] == [1, *range(5, 61, 5)]
           and all(c["tabs"] == (3 if c["cycle"] == 1 else 6)
                   and c["elapsedSeconds"] + 1 >= (c["cycle"] - 1) * 60 for c in checks),
           "Invalid duration or tab count during the sidebar session")
    return {k: data[k] for k in ("started", "finished", "elapsedSeconds", "cycles", "splits",
                                 "previews", "draftChecks", "finalTabs", "crashes")}


def link_whatsapp(result, folder):
    data = json.loads((folder / "whatsapp-split.json").read_bytes())
    check_website_inputs(result, data)
    ensure(data["sourceSHA256"] == sha256(ROOT / "tests/whatsapp-split.mjs")
           and data["appsSHA256"] == sha256(ROOT / "core/apps.ts"), "WhatsApp split test changed")
    keys = ("online", "split", "appFirst", "login", "appSurvived", "homeSurvived", "ok")
    ensure(data["http"] == 200 and all(data[k] is True for k in keys), "WhatsApp split test incomplete")
    result["whatsappSplit"] = {"finished": data["finished"], "http": 200, "bothPreserved": True}


def link_social_apps(result, folder):
    data = json.loads((folder / "app-sites-run.json").read_bytes())
    check_website_inputs(result, data)
    raw = (folder / "app-sites.json").read_bytes()
    ensure(data["sourceSHA256"] == sha256(ROOT / "tests/app-sites.mjs") and
           data["appsSHA256"] == sha256(ROOT / "core/apps.ts") and
           data["reportSHA256"] == hashlib.sha256(raw).hexdigest(), "Different app test")
    visits = json.loads(raw)
    hosts = ["web.whatsapp.com", "www.instagram.com", "discord.com", "x.com", "web.telegram.org", "muse.ai"]
    ensure([v["host"] for v in visits] == hosts, "Unexpected social app destinations")
    keys = {"host", "finalHost", "http", "rendered", "login", "compatibilityWarning", "challenge", "error"}
    passed = 0
    for v in visits:
        code = v["http"]
        ensure(set(v) == keys and (code is None or isinstance(code, int) and 100 <= code <= 599)
               and type(v["rendered"]) is bool
               and all(v[k] is None or type(v[k]) is bool for k in ("login", "compatibilityWarning", "challenge")),
               "Unexpected public visit report")
        if code and 200 <= code < 300 and v["rendered"] and not any(
                v[k] for k in ("error", "challenge", "compatibilityWarning")):
            passed += 1
    result["appSites"] = {"finished": data["finished"], "checked": len(visits), "rendered": passed}
    public = folder / "social-rail.json"
    if public.is_file():
        rail = json.loads(public.read_bytes())
        check_website_inputs(result, rail)
        rows = rail["observations"]
        ensure(rail["online"] and rail["sitesSHA256"] == data["reportSHA256"]
               and rail["sourceSHA256"] == sha256(ROOT / "tests/social-rail.mjs")
               and rail["appsSHA256"] == data["appsSHA256"] and rail["started"] > data["finished"]
               and [row["id"] for row in rows] == ["whatsapp", "instagram", "discord", "telegram"],
               "Incomplete public sidebar comparison")
        fields = ("painted", "login", "challenge", "split", "restored", "reused", "focused", "unsupported")
        ensure(all(set(row) == {"id", "http", *fields}
                   and all(type(row[k]) is bool for k in fields)
                   and (row["http"] is None or type(row["http"]) is int and 100 <= row["http"] <= 599)
                   for row in rows), "Unexpected public observation")
        reopened = sum(row["split"] and row["restored"] and row["reused"] and row["painted"]
                       and row["focused"] and not row["challenge"] and not row["unsupported"]
                       and row["http"] == 200 for row in rows)
        signins = sum(row["login"] and row["painted"] and not row["challenge"]
                      and not row["unsupported"] and row["http"] == 200
                      for row in rows)
        ensure(rail["ok"] == (reopened == signins == len(rows) and rail["crashes"] == 0),
               "Public observation total mismatch")
        result["socialRail"] = dict(checked=len(rows), reopened=reopened, signins=signins, crashes=rail["crashes"])
        if (folder / "social-rail-passive.json").is_file():
            earlier = json.loads((folder / "social-rail-passive.json").read_bytes())
            pilot = json.loads((folder / "social-rail-pilot.json").read_bytes())
            for comparison in (earlier, pilot):
                check_website_inputs(result, comparison)
                ensure(comparison["sitesSHA256"] == rail["sitesSHA256"] and comparison["online"]
                       and not comparison["ok"] and not comparison["crashes"]
                       and comparison["appsSHA256"] == rail["appsSHA256"], "Unrelated public login comparison")
            baseline = earlier["observations"]
            ensure(pilot["finished"] < earlier["started"] < earlier["finished"] < rail["started"]
                   and len(pilot["observations"]) == 1 and pilot["observations"][0]["split"]
                   and pilot["observations"][0]["id"] == "whatsapp"
                   and pilot["sourceSHA256"] == "797c970ab8f070d99a8217916a843d6ca20ed6404e171c5eb42f312c30ec11fc"
                   and earlier["sourceSHA256"] == "d9180ed0e13c1b7d0bf1f68534a91e28691c02b5c4acbc0eab5c924f3723806e"
                   and [r["id"] for r in baseline] == [r["id"] for r in rows]
                   and all(r["reused"] and r["restored"] and r["split"] and r["painted"] and r["http"] == 200
                           and not r["challenge"] for r in baseline)
                   and [r["id"] for r in baseline if not r["login"]] == ["whatsapp"],
                   "Unverified first public observations")
            result["socialRail"]["initialSignins"] = sum(row["login"] for row in baseline)
        layout = folder / "whatsapp-layout.json"
        if layout.is_file():
            comparison = json.loads(layout.read_bytes())
            check_website_inputs(result, comparison)
            ensure(comparison["sourceSHA256"] == sha256(ROOT / "tests/whatsapp-layout.mjs")
                   and comparison["appsSHA256"] == rail["appsSHA256"]
                   and comparison["started"] > rail["finished"]
                   and all(comparison[key] is True for key in ("online", "ok", "sameTab", "sameDocument"))
                   and comparison["crashes"] == 0, "Not the same WhatsApp document")
            flags = ("painted", "loginText", "visibleActions", "instructions", "small",
                     "connectionError", "unsupported", "challenge")
            views = {key: comparison[key] for key in ("split", "full")}
            for v in views.values():
                ensure(set(v) == {"width", "status", *flags} and type(v["width"]) is int
                       and all(type(v[key]) is bool for key in flags)
                       and v["painted"] and v["status"] == 200 and not v["unsupported"]
                       and not v["challenge"], "Incomplete width comparison")
            ensure(0 < views["split"]["width"] < views["full"]["width"], "No layout change")
            result["whatsappLayout"] = views


def link_web_pair(result, folder):
    """Compare aggregate rendering outcomes without recontacting any website."""
    data = json.loads((folder / "web-pair.json").read_bytes())
    check_website_inputs(result, data)
    ensure(data.get("complete") and data.get("finished") and data["platform"] == "win32" and
           all(data[k] == result[k] for k in ("receiptSHA256", "engineHash")),
           "Unexpected browser in public comparison")
    for key, src in (("sampleSHA256", "tests/public-sample.mjs"),
                     ("scriptSHA256", "tests/web-pair.mjs"), ("flagsSHA256", "core/flags.json")):
        ensure(data[key] == sha256(ROOT / src), "Public comparison changed: " + src)
    visits = data["visits"]
    ensure(len(visits) == 50 and len({r["domain"] for r in visits}) == 50 and
           all(v["first"] == ("reference" if n % 2 else "orla") for n, v in enumerate(visits)),
           "Incomplete or unbalanced comparison")
    labels = ("neither", "referenceOnly", "orlaOnly", "both")
    tally = dict.fromkeys(labels, 0)
    for pair in visits:
        outcome = 0
        for label in ("orla", "reference"):
            nav = pair[label]
            ensure(nav["result"] in {"rendered", "error", "http", "challenge", "inconclusive"} and
                   isinstance(nav["blockedRequests"], int) and nav["blockedRequests"] >= 0,
                   "Invalid visit result")
            passed = nav["result"] == "rendered"
            if passed:
                ensure(200 <= nav["status"] < 400 and nav["paint"] and nav["content"] and
                       nav["challenge"] is False, "Invalid rendering result")
            outcome = outcome * 2 + int(passed)
        tally[labels[outcome]] += 1
    ensure(tally == data["summary"], "Inconsistent public comparison")
    result["webPair"] = {"finished": data["finished"], **tally}


def link_idle_benchmark(result, folder):
    path = folder / "bench-idle.json"
    if not path.is_file():
        return
    data = json.loads(path.read_bytes())
    check_website_inputs(result, data)
    tests = ("tests/bench-idle.mjs", "tests/bench-idle.py", "tests/bench-session.py", "tests/memory.py")
    runs = data["runs"]
    order = ["Orla", "Brave", "Brave", "Orla"]
    ensure(data["ok"] and not data["pilot"] and data["times"] == [60, 1740, 1920]
           and data["sources"] == {p: sha256(ROOT / p) for p in tests}
           and [r["name"] for r in runs] == order and data["existingBefore"] == data["existingAfter"]
           == {"Orla": 0, "Brave": 0} and re.fullmatch(r"[0-9a-f]{64}", data["braveHash"]),
           "Incomplete extended memory test or simultaneous session")
    b = result.get("benchmark")
    if b:
        status = json.loads((folder / "bench-conditions.json").read_bytes())
        ensure(status["braveHash"] == data["braveHash"] and all(
               b["versions"][r["name"]] == r["version"] for r in runs),
               "Different browser builds in short and long sessions")
    previous = datetime.fromisoformat(data["started"])
    for run in runs:
        start, end = (datetime.fromisoformat(run[k]) for k in ("started", "finished"))
        count = run["suspended"]
        ensure(previous <= start and (end - start).total_seconds() >= 1920
               and run["crashes"] == 0 and run["initialLoads"] == 10 and 0 <= count <= 9
               and ((run["name"] == "Orla" and run["probe"] == "tabs" and (not count or run["reload"]))
                    or (run["name"] == "Brave" and run["probe"] == "discards")),
               "Incomplete ten-tab trial or failed reactivation")
        rows = run["readings"]
        ensure([r["target"] for r in rows] == data["times"], "Unexpected extended sampling times")
        for entry in rows:
            samples = entry["samples"]
            ensure(entry["target"] - 1 <= entry["seconds"] < entry["ended"] < entry["target"] + 45
                   and len(samples) == 3 and 0 <= entry["retries"] <= 8
                   and all(s["uss"] > 0 and s["rss"] > 0 and s["processes"] > 0 and s["missing"] == 0
                           for s in samples) and all(entry[k] == median(s[k] for s in samples)
                                                     for k in ("uss", "rss")), "Invalid extended memory sample")
        previous = end
    measurements = data["measurements"]
    ensure(previous <= datetime.fromisoformat(data["finished"]) and measurements
           and data["minAvailableMiB"] == min(m["availableMiB"] for m in measurements)
           and data["medianCpuPercent"] == median(m["cpuPercent"] for m in measurements),
           "Invalid host measurements in extended memory test")
    summaries = {}
    for browser in ("Orla", "Brave"):
        group = [r for r in runs if r["name"] == browser]
        summaries[browser] = {"suspended": [r["suspended"] for r in group],
                              "uss": [median(r["readings"][i]["uss"] for r in group) for i in range(3)]}
    result["idleBenchmark"] = {"finished": data["finished"], "times": data["times"],
                               "summaries": summaries, "medianCpuPercent": data["medianCpuPercent"]}


def link_benchmark(result, folder):
    """Recalculate the aggregate from the individual process samples."""
    conditions = json.loads((folder / "bench-conditions.json").read_text(encoding="utf8"))
    runs = conditions["roundsPerBrowser"]
    ensure(conditions["ok"] and conditions["platform"] == "win32" and
           runs >= 2 and runs % 2 == 0, "Benchmark conditions")
    ensure(conditions["engineHash"] == result["engineHash"] and
           conditions["runtimeInventoryHash"] == result["runtimeInventoryHash"] and
           conditions["extensionFiles"] == result["extensionFiles"] and
           conditions["flagsHash"] == hashlib.sha256((ROOT / "core/flags.json").read_bytes()).hexdigest(),
           "Other benchmark build or flags")
    for source in ("bench-session.py", "bench.mjs", "memory.py", "browser.mjs"):
        expected = hashlib.sha256((ROOT / "tests" / source).read_bytes()).hexdigest()
        ensure(conditions["sources"][source] == expected, "Benchmark changed: " + source)
    summaries, versions = {}, {}
    for mixed, name in [(False, "bench-sakura"), (True, "bench-sakura-mixed")]:
        content = (folder / (name + ".json")).read_bytes()
        ensure(hashlib.sha256(content).hexdigest() == conditions["conditions"][name]["sha256"],
               "Benchmark result changed: " + name)
        data = json.loads(content)
        ensure(data["platform"] == "win32" and data["mixedSites"] is mixed and data["reopen"] and
               data["rounds"] == runs and data["appSHA256"] == result["extensionFiles"]["app.js"] and
               data["workerSHA256"] == result["extensionFiles"]["worker.js"], "Mismatched scenario")
        order = [(i, n) for i in range(1, runs + 1)
                 for n in (["Orla", "Brave"] if i % 2 else ["Brave", "Orla"])]
        ensure([(r["i"], r["name"]) for r in data["runs"]] == order, "Unbalanced trials")
        for row in data["runs"]:
            ensure(row["version"] == versions.setdefault(row["name"], row["version"]),
                   "Browser version changed")
            samples = row["samples"]
            ensure(len(samples) == 3 and all(s["processes"] > 0 and s["missing"] == 0 and
                   s["rss"] > 0 and s["uss"] > 0 for s in samples), "Incomplete memory sample")
            for k in ("uss", "rss"):
                ensure(row[k] == median(s[k] for s in samples), "Incorrect trial median")
        for browser in ("Orla", "Brave"):
            trials = [r for r in data["runs"] if r["name"] == browser]
            for field in ("uss", "rss", "firstMs", "loadMs", "launchMs", "reopenMs", "reopenFirstMs"):
                ensure(data["summary"][browser][field] == median(t[field] for t in trials),
                       "Incorrect summary: " + field)
        summaries[name] = data["summary"]
    result["benchmark"] = {"finished": conditions["finished"], "versions": versions,
                           "existingBefore": conditions["existingBefore"],
                           "existingAfter": conditions["existingAfter"],
                           "roundsPerBrowser": runs, "summaries": summaries}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--packages", type=Path, default=ROOT / "release")
    parser.add_argument("--evidence", type=Path, help="Directory containing integration.json and linux/")
    parser.add_argument("--out", type=Path, help="Write a receipt after a successful comparison")
    parser.add_argument("--network-seconds", type=int, help="Require a matching idle audit for both packages")
    parser.add_argument("--benchmark", action="store_true", help="Verify the Windows ten-tab trials")
    parser.add_argument("--rebuild", action="store_true", help="Verify packaged sources, docs and both clean rebuilds")
    parser.add_argument("--network-sandbox", action="store_true", help="Verify network utility isolation in both packages")
    parser.add_argument("--extracted", action="store_true", help="Verify first-run tests of freshly extracted archives")
    parser.add_argument("--active", action="store_true", help="Verify the two local UI session audits")
    parser.add_argument("--fork", action="store_true", help="Verify the separate Linux fork and native checks")
    parser.add_argument("--fork-network-seconds", type=int, help="Require a matching idle audit for the fork")
    args = parser.parse_args()
    if args.network_seconds is not None and (not args.evidence or args.network_seconds<10):
        parser.error("Supply --evidence and an audit duration of at least 10 seconds")
    if (args.benchmark or args.fork or args.active or args.rebuild or args.network_sandbox or args.extracted) and not args.evidence:
        parser.error("The selected verification requires --evidence")
    if args.fork_network_seconds is not None and (not args.fork or args.fork_network_seconds < 10):
        parser.error("Supply --fork and an audit duration of at least 10 seconds")
    record = verify(args)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(record, indent=2) + "\n", encoding="utf8")


def verify(args):
    """Read evidence from a local directory or a zipfile.Path without extracting it."""
    results = {}
    for system, filename in [("win32", "Orla-Windows-x64.zip"), ("linux", "Orla-Linux-x64.tar.gz")]:
        data = inspect(args.packages / filename, system == "win32", current_docs=args.rebuild)
        results[system] = data
        print("OK", system, len(data["extensionFiles"]), "extension files,", data["files"], "total", flush=True)
    left, right = results.values()
    ensure(left["version"] == right["version"], "Release version")
    a, b = left["extensionFiles"], right["extensionFiles"]
    differences = [name for name in sorted(a.keys() | b.keys()) if a.get(name) != b.get(name)]
    ensure(differences == ["manifest.json"] and
           left["portableManifestSHA256"] == right["portableManifestSHA256"],
           "Different assets or unexpected manifest: " + ", ".join(differences))
    record = {"date": datetime.now(timezone.utc).isoformat(), "ok": True,
              "identicalAssets": len(a) - len(differences), "platformFiles": differences,
              "packages": results}
    if args.evidence:
        first = link_tests(left, args.evidence, "win32")
        second = link_tests(right, args.evidence / "linux", "linux")
        ensure(first == second and len(first) >= 17, "Different sources for the integration suites")
        record["identicalSuites"] = len(first)
        print("OK", len(first), "matching integration suites")
        if (args.evidence / "web-pair.json").is_file():
            link_web_pair(left, args.evidence)
            print("OK 50 public comparisons with the same runtime")
        if (args.evidence / "app-sites.json").is_file():
            link_social_apps(left, args.evidence)
            print("OK six app checks tied to the same package")
        if (args.evidence / "whatsapp-split.json").is_file():
            link_whatsapp(left, args.evidence)
            print("OK public WhatsApp entry and split view")
        if args.network_sandbox:
            link_network_service(left, args.evidence, "win32", args.network_seconds)
            link_network_service(right, args.evidence / "linux", "linux", args.network_seconds)
            print("OK network service sandbox checks")
        if args.extracted:
            link_archive_run(left, args.evidence, "win32")
            link_archive_run(right, args.evidence / "linux", "linux")
            print("OK portable archives launched in fresh directories")
        if args.rebuild:
            record["source"] = check_sources(args.packages / "Orla-fontes.zip")
            link_rebuild(left, record["source"], args.evidence, "win32")
            link_rebuild(right, record["source"], args.evidence / "linux", "linux")
            print("OK", record["source"]["files"], "source files and both clean rebuilds")
        if args.active:
            link_session(left, args.evidence, "win32")
            link_session(right, args.evidence / "linux", "linux")
            link_panel_workflow(left, args.evidence, "win32")
            link_panel_workflow(right, args.evidence / "linux", "linux")
            link_sidebar_session(left, args.evidence, "win32")
            link_sidebar_session(right, args.evidence / "linux", "linux")
            print("OK local UI session audits match all packaged engine and extension files")
        if args.benchmark:
            link_benchmark(left, args.evidence)
            link_idle_benchmark(left, args.evidence)
            print("OK two benchmark scenarios match the Windows package and samples")
        if args.network_seconds:
            link_audit(left, args.evidence, args.network_seconds)
            link_audit(right, args.evidence / "linux", args.network_seconds)
            print("OK", args.network_seconds, "s audits match both packages")
        if args.fork:
            link_dns(right, args.evidence / "linux", control=True)
            link_https(right, args.evidence / "linux")
            link_packets(right, args.evidence / "linux")
            separate = inspect(args.packages / "Orla-Linux-fork-x64.tar.gz", False, prefix="Orla-fork",
                               current_docs=args.rebuild)
            ensure(separate["extensionFiles"] == b and separate["version"] == right["version"],
                   "The fork uses another extension")
            link_fork(separate, args.evidence / "linux-fork", first, args.fork_network_seconds)
            if args.extracted:
                link_archive_run(separate, args.evidence / "linux-fork", "linux")
            if args.rebuild:
                link_rebuild(separate, record["source"], args.evidence / "linux", "linux")
            record["fork"] = separate
            print("OK Linux fork,", separate["nativeChecks"], "checks with identical extension files")
    print("OK", len(a), "matching assets")
    return record


if __name__ == "__main__":
    main()
