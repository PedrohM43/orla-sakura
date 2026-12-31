"""Exercise the actual per-user EXE without assigning apps or launching user sessions."""
import argparse
from contextlib import chdir
import hashlib
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import time
import tomllib
import winreg
import zipfile

ROOT = Path(__file__).resolve().parents[1]
VERSION = tomllib.loads((ROOT / "Cargo.toml").read_text("utf-8"))["package"]["version"]
UNINSTALL = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\OrlaSakura_is1"
PANEL = r"Software\Chromium\NativeMessagingHosts\org.orla.painel"
FLAGS = ["/SP-", "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"]
DISABLE = "/MERGETASKS=!startmenu,!desktop,!panel,!transfer,!runtimes"


def read_key(key, prop=""):
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key, 0,
                            winreg.KEY_READ | winreg.KEY_WOW64_64KEY) as handle:
            return winreg.QueryValueEx(handle, prop)[0] if prop is not None else True
    except FileNotFoundError:
        return None


def digest(file):
    with file.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def check(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def paths_checked(folder, certificate, lab=None):
    if certificate:
        import orla_signing as signing
        installer = folder / signing.DEV_INSTALLER
        archive = folder / signing.DEV_ZIP
        sums = [(signing.DEV_SUMS, installer), (signing.DEV_SUMS, archive)]
        signing.verify_pe(installer, certificate)
    else:
        installer = lab / "OrlaSetup-lab.exe" if lab else folder / "OrlaSetup.exe"
        archive = folder / "Orla-Windows-x64.zip"
        sums = [(installer.name + ".sha256", installer), ("SHA256SUMS.txt", archive)]
    for name, file in sums:
        lines = (file.parent / name).read_text("ascii").splitlines()
        check(digest(file) + "  " + file.name in lines, f"Wrong digest for {file.name}")
    return installer, archive


def compare_zip(zipfile_path, target):
    with zipfile.ZipFile(zipfile_path) as package:
        for item in package.infolist():
            relative = item.filename.removeprefix("Orla/")
            file = target / relative
            check(item.filename.startswith("Orla/") and file.resolve().is_relative_to(target),
                  "Not a file under the app directory")
            with package.open(item) as entry:
                check(hashlib.file_digest(entry, "sha256").hexdigest() == digest(file),
                      "File differs from ZIP: " + relative)
        print("Checked all", len(package.infolist()), "files from the ZIP", flush=True)


def lab_check(installer):
    import ctypes
    size = ctypes.windll.version.GetFileVersionInfoSizeW(str(installer), None)
    check(size > 0, "Missing installer version information")
    info = ctypes.create_string_buffer(size)
    check(ctypes.windll.version.GetFileVersionInfoW(str(installer), 0, size, info)
          and "Orla Sakura (laboratório)".encode("utf-16-le") in info.raw,
          "The laboratory test requires a laboratory executable")


def inspect_theme(temp, step):
    """Use a single temporary profile across both launcher versions."""
    from ctypes import wintypes as w
    with chdir(temp):
        qa = runpy.run_path(str(ROOT / "tests/windows-launch.py"))
        ui = qa["ui"]
        ui.CreateDesktopW.restype = w.HANDLE
        ui.EnumDesktopWindows.argtypes = [w.HANDLE, qa["callback"], w.LPARAM]
        ui.CloseDesktop.argtypes = [w.HANDLE]
        name = "OrlaUpgrade" + os.urandom(12).hex()
        desktop = qa["create_test_desktop"](name)
        check(desktop, "Could not create test desktop")
        try:
            local = temp / "profile"
            out = ROOT / "artifacts/upgrade-theme" / step
            out.mkdir(parents=True, exist_ok=True)
            qa["check"](local, "pessoal", desktop, name, out)
            user = local / "Orla/pessoal"
            prefs = json.loads((user / "Default/Preferences").read_bytes())
            theme = Path(prefs["extensions"]["theme"]["pack"])
            expected = "Orla-Sakura-Frame" if step == "previous" else "Orla-Sakura-Frame-1.1"
            check(theme == user / expected, "Wrong theme at " + step + ": " + theme.name)
            if step != "previous":
                check(digest(theme / "tab.png") == digest(ROOT / "assets/sakura-tab.png"), "Wrong tab tile")
            print("OK", step, theme.name, flush=True)
        finally:
            ui.CloseDesktop(desktop)


def run(folder, launch, certificate, lab=None, previous=None):
    # A separate AppId and host key keep the user's installed version intact.
    uninstall_key = UNINSTALL.replace("OrlaSakura_is1", "OrlaSakuraInstallerLab_is1") if lab else UNINSTALL
    existing = read_key(UNINSTALL, "InstallLocation")
    existing_version = read_key(UNINSTALL, "DisplayVersion")
    if certificate:
        sys.path.insert(0, str(ROOT / "scripts"))
        import orla_signing as signing
        uninstall_key = UNINSTALL.replace("OrlaSakura_is1", "OrlaSakuraDev_is1")
    installer, archive = paths_checked(folder, certificate, lab)
    if lab:
        lab_check(installer)
    if previous:
        check(lab, "A previous lab build requires --lab")
        old_installer, old_archive = paths_checked(previous[0], None, previous[1])
        lab_check(old_installer)
        check(old_installer != installer, "Use two distinct laboratory builds")
        with zipfile.ZipFile(old_archive) as package:
            prior = json.loads(package.read("Orla/BUILD.json"))
            check(prior["version"] == "0.9.0", "The theme migration fixture starts at 0.9.0")
    check(not read_key(uninstall_key, None), "The installer is already in use for this user")
    panel = read_key(PANEL)
    with tempfile.TemporaryDirectory(prefix="Orla QA instalação ") as home:
        temp = Path(home).resolve()
        target = temp / "release/Orla"
        check("," not in home and len(str(target)) < 176, "Use a shorter temporary path without commas")
        reserved = temp / "Não substituir"
        reserved.mkdir()
        marker = reserved / "nota.txt"
        marker.write_bytes(b"keep")
        stages = [("occupied", reserved), ("comma", temp / "Com,virgula")]
        if previous:
            stages.append(("previous", target))
        stages.extend([("install", target), ("repair", target)])
        try:
            for step, dest in stages:
                binary = old_installer if step == "previous" else installer
                cmd = [str(binary), *FLAGS, DISABLE, "/NOICONS", "/DIR=" + str(dest),
                       "/LOG=" + str(temp / (step + ".log"))]
                result = subprocess.run(cmd, cwd=temp, timeout=180)
                check(read_key(PANEL) == panel, "The panel registration changed")
                check(marker.read_bytes() == b"keep", "An unrelated file was changed")
                if dest != target:
                    check(result.returncode in (7, 8) and not read_key(uninstall_key, None)
                          and not (dest / "Orla.exe").exists(), f"Destination check {step}: {result.returncode}")
                else:
                    check(result.returncode == 0, f"Setup failed: {step} ({result.returncode})")
                    check(Path(read_key(uninstall_key, "InstallLocation")).resolve() == target,
                          "Unexpected installation directory")
                    expected = prior["version"] if step == "previous" else VERSION
                    check(read_key(uninstall_key, "DisplayVersion") == expected, "Wrong Add/Remove version")
                    compare_zip(old_archive if step == "previous" else archive, target)
                    if previous:
                        inventory = json.loads((target / "BUILD.json").read_bytes())["extensionFiles"]
                        expected_files = sorted(f for f in inventory if f.startswith("orla-worker-"))
                        actual = sorted(f.name for f in (target / "extension").glob("orla-worker-*.js"))
                        check(expected_files == actual and len(actual) == 1, "Leftover extension entry points")
                        inspect_theme(temp, step)
                    if certificate:
                        for program in signing.PROGRAMS:
                            signing.verify_pe(target / program, certificate)
                        signing.verify_pe(target / "unins000.exe", certificate)
                        receipt = json.loads((target / "BUILD.json").read_bytes())
                        meta = receipt["developmentSigning"]
                        check(meta["certificateSHA256"].lower() == certificate.lower()
                              and meta["files"] == list(signing.PROGRAMS), "Unexpected signing inventory")
                    if step == "install":
                        (target / "minhas-notas.txt").write_bytes(b"keep")
                print("OK", step, flush=True)
            if launch:
                # windows-launch.py creates its own hidden desktop and disposable LOCALAPPDATA.
                with chdir(temp):
                    subprocess.run([sys.executable, "-X", "utf8", str(ROOT / "tests/windows-launch.py")],
                                   timeout=180, check=True)
                    profiles = json.loads(Path("artifacts/launcher.json").read_bytes())
                    check([p["profile"] for p in profiles] == ["pessoal", "trabalho", "estudo"],
                          "Not all three test profiles launched")
                    check((target / "extension/_metadata/generated_indexed_rulesets").is_dir(),
                          "No generated rules to test")
        finally:
            location = read_key(uninstall_key, "InstallLocation")
            if location:
                path = Path(location).resolve()
                check(path == target and path.is_relative_to(temp), "Not this temporary installation")
                uninstaller = path / "unins000.exe"
                check(uninstaller.resolve().parent == path and uninstaller.is_file(), "No test uninstaller")
                subprocess.run([str(uninstaller), *FLAGS, "/LOG=" + str(temp / "uninstall.log")],
                               cwd=temp, check=True, timeout=120)
                # Inno runs the final removal in a second process from the temp folder.
                # The original uninstaller can exit before that process closes the log.
                deadline = time.monotonic() + 30
                while True:
                    try:
                        log = (temp / "uninstall.log").read_bytes()
                        if not uninstaller.exists() and b"Log closed." in log:
                            break
                    except (FileNotFoundError, PermissionError):
                        pass
                    if time.monotonic() >= deadline:
                        raise RuntimeError("The final uninstall process did not complete")
                    time.sleep(.25)
        check(not read_key(uninstall_key, None) and read_key(PANEL) == panel, "Unexpected registry change")
        if lab:
            check(read_key(UNINSTALL, "InstallLocation") == existing
                  and read_key(UNINSTALL, "DisplayVersion") == existing_version,
                  "The laboratory installer changed the normal installation")
        check((target / "minhas-notas.txt").read_bytes() == b"keep", "Extra file removed")
        remaining = sorted(file.relative_to(target).as_posix() for file in target.rglob("*") if file.is_file())
        check(remaining == ["minhas-notas.txt"], f"Leftover files: {remaining}")
        print("OK uninstall, generated indexes, extra file and panel", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release", type=Path)
    kind = parser.add_mutually_exclusive_group()
    kind.add_argument("--dev-certificate", help="Expected certificate SHA-256 for the Dev edition")
    kind.add_argument("--lab", type=Path, help="Directory with the isolated installer built with --lab")
    parser.add_argument("--previous-lab", type=Path, nargs=2, metavar=("RELEASE", "INSTALLER_DIR"),
                        help="First install the 0.9.0 lab build and exercise a real upgrade")
    parser.add_argument("--launch", action="store_true", help="Also run the three-profile smoke test")
    arguments = parser.parse_args()
    default = ROOT / "release" / f"v{VERSION}"
    if arguments.dev_certificate:
        default = default / "dev"
    run((arguments.release or default).resolve(), arguments.launch, arguments.dev_certificate,
        arguments.lab.resolve() if arguments.lab else None,
        [path.resolve() for path in arguments.previous_lab] if arguments.previous_lab else None)
