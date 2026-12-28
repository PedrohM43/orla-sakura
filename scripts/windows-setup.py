"""Build a per-user Orla installer from the already tested Windows archive."""

import argparse
import hashlib
import json
from pathlib import Path, PureWindowsPath
import re
import shutil
import stat
import subprocess
import tempfile
import tomllib
import zipfile

ROOT = Path(__file__).resolve().parents[1]
VERSION = tomllib.loads((ROOT / "Cargo.toml").read_text("utf-8"))["package"]["version"]
DIST = ROOT / "release" / f"v{VERSION}"
ARCHIVE = "Orla-Windows-x64.zip"
SETUP = "OrlaSetup.exe"


def sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def unpack(archive, expected, folder):
    """Accept a single, verified Orla/ tree. Never package files from a live profile."""
    hashes = {}
    seen = set()
    total = 0
    with archive.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != expected:
            raise ValueError("O ZIP não corresponde ao SHA-256 esperado.")
        source.seek(0)
        with zipfile.ZipFile(source) as zipped:
            for item in zipped.infolist():
                parts = item.filename.split("/")
                if item.is_dir():
                    parts.pop()
                if (not parts or parts[0] != "Orla" or len(parts) > 20
                        or len(item.filename) > 225
                        or any(not re.fullmatch(r"[A-Za-z0-9_.@() +~-]+", p)
                               or p.rstrip(" .") != p or p.startswith(" ")
                               or PureWindowsPath(p).is_reserved() for p in parts)
                        or stat.S_ISLNK(item.external_attr >> 16)
                        or item.filename.casefold() in seen):
                    raise ValueError(f"Entrada inválida no ZIP: {item.filename!r}")
                seen.add(item.filename.casefold())
                if item.is_dir():
                    continue
                total += item.file_size
                if len(seen) > 12000 or total > 2 * 1024 ** 3 or len(parts) < 2:
                    raise ValueError("Inventário inválido.")
                target = folder.joinpath(*parts)
                target.parent.mkdir(parents=True, exist_ok=True)
                with zipped.open(item) as data, target.open("xb") as dest:
                    shutil.copyfileobj(data, dest, 1024 * 1024)
                hashes["/".join(parts[1:])] = sha256(target)
    app = folder / "Orla"
    build = json.loads((app / "BUILD.json").read_text("utf-8"))
    if build["version"] != VERSION or not re.fullmatch(r"\d+\.\d+\.\d+", VERSION):
        raise ValueError("Versão do aplicativo diferente do projeto.")
    for filename, key in (("Orla.exe", "exeHash"), ("orla-muse.exe", "museHash"),
                          ("orla-update.exe", "updaterHash"), ("runtime/chrome.exe", "engineHash"),
                          ("extension/manifest.json", "manifestHash")):
        if hashes[filename] != build[key]:
            raise ValueError(f"Conteúdo inesperado em {filename}")
    for prefix, key in (("extension/", "extensionFiles"), ("runtime/", "runtimeFiles"),
                        ("painel/", "panelFiles")):
        actual = {name[len(prefix):]: value for name, value in hashes.items() if name.startswith(prefix)}
        if actual != build[key]:
            raise ValueError(f"Inventário de {prefix} diferente de BUILD.json.")
    manifest = "painel/org.orla.painel.json"
    if hashes[manifest] != sha256(ROOT / "native/panel/org.orla.painel.json"):
        raise ValueError("O manifesto do painel não corresponde ao do projeto.")
    print(f"Orla {VERSION} · {len(hashes)} arquivos · {total} bytes", flush=True)
    return app, hashes[manifest]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--iscc", default=shutil.which("iscc.exe"), help="Inno Setup 7.1+")
    parser.add_argument("--release", type=Path, default=DIST, help="ZIP e SHA256SUMS.txt")
    parser.add_argument("--output", type=Path, help="Pasta do instalador")
    parser.add_argument("--lab", action="store_true", help="Gerar somente o instalador de laboratório")
    args = parser.parse_args()
    if not args.iscc or not Path(args.iscc).is_file():
        parser.error("Informe o caminho do Inno Setup 7 com --iscc.")
    release = args.release.resolve()
    out = (args.output or release).resolve()
    if args.lab and (not args.output or out == release):
        parser.error("Use --output em uma pasta separada para o laboratório.")
    name = "OrlaSetup-lab.exe" if args.lab else SETUP
    out.mkdir(parents=True, exist_ok=True)
    setup = out / name
    sums = (release / "SHA256SUMS.txt").read_text("ascii").splitlines()
    matches = [line[:64] for line in sums if line[64:] == "  " + ARCHIVE]
    if len(matches) != 1 or not re.fullmatch("[0-9a-f]{64}", matches[0]):
        raise ValueError("SHA-256 do pacote portátil ausente ou ambíguo.")
    with tempfile.TemporaryDirectory(prefix="Orla-Sakura-") as temp:
        work = Path(temp)
        app, manifest_hash = unpack(release / ARCHIVE, matches[0], work)
        cmd = [str(Path(args.iscc).resolve()), "/Q", f"/DOrlaRoot={app}",
               f"/DOrlaVersion={VERSION}", f"/DOrlaPanelHash={manifest_hash}",
               f"/O{work}", f"/F{setup.stem}"]
        if args.lab:
            cmd.append("/DOrlaLab")
        subprocess.run([*cmd, str(ROOT / "native/setup/Orla.iss")], check=True)
        built = work / name
        digest = sha256(built)
        if setup.exists() or (out / (name + ".sha256")).exists():
            raise FileExistsError("Escolha outra pasta para preservar o instalador já gerado.")
        with built.open("rb") as source, setup.open("xb") as dest:
            shutil.copyfileobj(source, dest, 1024 * 1024)
        if sha256(setup) != digest:
            raise OSError("Falha ao gravar o instalador.")
        with (out / (name + ".sha256")).open("x", encoding="ascii", newline="\n") as sums:
            sums.write(f"{digest}  {name}\n")
        print(f"{name} · {setup.stat().st_size} bytes · SHA-256 {digest}")


if __name__ == "__main__":
    main()
