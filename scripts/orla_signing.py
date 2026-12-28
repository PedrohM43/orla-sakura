"""Windows development signatures only. No certificate trust configuration."""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import zipfile

try:
    import lief
except ModuleNotFoundError as exc:
    raise SystemExit("A assinatura de desenvolvimento requer LIEF 1.0.0. Consulte native/setup/README.md.") from exc

SUBJECT = "CN=Orla Sakura - Desenvolvimento"
DEV_ZIP = "Orla-Windows-x64-Dev.zip"
DEV_INSTALLER = "OrlaSetup-Dev.exe"
DEV_SUMS = "SHA256SUMS-Dev.txt"
PROGRAMS = {
    "Orla.exe": "exeHash",
    "orla-update.exe": "updaterHash",
    "orla-muse.exe": "museHash",
    "painel/Orla.Painel.exe": None,
    "painel/Orla.Painel.dll": None,
}


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read_pe(path):
    # Use Python's Unicode-aware filesystem API for paths such as “instalação”.
    # Some Windows builds of LIEF open only ANSI filenames via the native overload.
    return lief.PE.parse(str(path) if str(path).isascii() else path.read_bytes())


def verify_pe(path, expected, *, original=None):
    """Verify PE content, CMS signature and the independently pinned public identity.

    This makes no claim about a publicly trusted chain or SmartScreen reputation.
    """
    binary = read_pe(path)
    if not binary or len(binary.signatures) != 1:
        raise ValueError(f"{path.name}: é necessária uma assinatura Authenticode.")
    sig = binary.signatures[0]
    if (len(sig.signers) != 1 or sig.digest_algorithm != lief.PE.ALGORITHMS.SHA_256
            or sig.signers[0].digest_algorithm != lief.PE.ALGORITHMS.SHA_256
            or binary.verify_signature() != lief.PE.Signature.VERIFICATION_FLAGS.OK):
        raise ValueError(f"{path.name}: assinatura ou conteúdo inválido.")
    cert = sig.signers[0].cert
    if (not cert or cert.subject != SUBJECT or cert.issuer != SUBJECT or cert.is_ca
            or cert.ext_key_usage != ["1.3.6.1.5.5.7.3.3"]
            or cert.key_usage != [lief.PE.x509.KEY_USAGE.DIGITAL_SIGNATURE]
            or hashlib.sha256(bytes(cert.raw)).hexdigest() != expected.lower()):
        raise ValueError(f"{path.name}: certificado diferente do esperado.")
    now = datetime.now(timezone.utc)
    if not datetime(*cert.valid_from, tzinfo=timezone.utc) <= now < datetime(*cert.valid_to, tzinfo=timezone.utc):
        raise ValueError(f"{path.name}: certificado fora do prazo de validade.")
    if original is not None and original != bytes(binary.authentihash_sha256):
        raise ValueError(f"{path.name}: conteúdo do programa alterado.")
    print("OK Authenticode SHA-256 ·", path.name, flush=True)


def validate_toolchain(tool, compiler, expected):
    if not re.fullmatch(r"[0-9a-fA-F]{64}", expected):
        raise ValueError("Informe a impressão SHA-256 do certificado.")
    if not tool or not Path(tool).is_file() or Path(tool).name.lower() != "signtool.exe":
        raise ValueError("Use --signtool com o SignTool oficial do SDK do Windows.")
    tool = Path(tool).resolve()
    if "$" in str(tool) or '"' in str(tool):
        raise ValueError("Caminho de SignTool incompatível com o Inno Setup.")
    cert_script = Path(__file__).with_name("windows-dev-cert.ps1")
    result = subprocess.run(["pwsh.exe", "-NoProfile", "-NonInteractive", "-File", str(cert_script),
                             "-Fingerprint", expected, "-SignTool", str(tool), "-Compiler", str(compiler)],
                            check=True, stdout=subprocess.PIPE, encoding="utf-8-sig")
    cert = json.loads(result.stdout)
    if (cert["subject"] != SUBJECT or cert["sha256"].lower() != expected.lower()
            or not re.fullmatch("[0-9A-F]{40}", cert["thumbprint"])):
        raise ValueError("Identidade local divergente.")
    return tool, cert


def sign_programs(app, tool, cert):
    """The SDK selects a certificate in the personal store of the current user. No key material enters the build."""
    inputs = {}
    for filename in PROGRAMS:
        path = app / filename
        binary = read_pe(path)
        if not binary or binary.has_signatures or not path.resolve().is_relative_to(app):
            raise ValueError(f"Assinatura requer binário original sem assinatura: {filename}")
        inputs[filename] = bytes(binary.authentihash_sha256)

    # /sha1 is the Windows certificate store selector. /fd SHA256 is the digest algorithm.
    subprocess.run([str(tool), "sign", "/q", "/s", "My", "/sha1", cert["thumbprint"],
                    "/fd", "SHA256", "/d", "Orla Sakura - Desenvolvimento",
                    *(str(app / name) for name in PROGRAMS)], check=True)
    build_file = app / "BUILD.json"
    build = json.loads(build_file.read_bytes())
    for filename, key in PROGRAMS.items():
        path = app / filename
        verify_pe(path, cert["sha256"], original=inputs[filename])
        if key:
            build[key] = sha256(path)
        else:
            build["panelFiles"][path.name] = sha256(path)
    build["developmentSigning"] = {
        "subject": cert["subject"], "certificateSHA256": cert["sha256"],
        "expiresUTC": cert["expires"], "files": list(PROGRAMS),
    }
    build_file.write_text(json.dumps(build, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def inno_args(tool, cert):
    # Sign both Inno's uninstaller and the completed setup, including its temporary copies.
    command = (f"$q{tool}$q sign /q /s My /sha1 {cert['thumbprint']} /fd SHA256 "
               "/d $qOrla Sakura - Desenvolvimento$q $f")
    return ["/DOrlaDevSigning", "--no-ide-signtools", "--signtool=OrlaDev=" + command]


def repack(app, source, destination):
    """Keep the exact file list, permissions and bytes of all third-party components."""
    changed = set(PROGRAMS) | {"BUILD.json"}
    with zipfile.ZipFile(source) as old, zipfile.ZipFile(destination, "x") as new:
        for entry in old.infolist():
            if entry.is_dir():
                continue
            relative = entry.filename.removeprefix("Orla/")
            path = app / relative
            if not path.is_file() or not path.resolve().is_relative_to(app) or path.is_symlink():
                raise ValueError("Arquivo inesperado no empacotamento.")
            info = zipfile.ZipInfo(entry.filename)
            info.create_system = 3
            info.external_attr = entry.external_attr
            info.compress_type = zipfile.ZIP_DEFLATED
            with path.open("rb") as data, new.open(info, "w") as output:
                shutil.copyfileobj(data, output, 1024 * 1024)
    with zipfile.ZipFile(source) as old, zipfile.ZipFile(destination) as new:
        for name in new.namelist():
            relative = name.removeprefix("Orla/")
            with new.open(name) as data:
                digest = hashlib.file_digest(data, "sha256").hexdigest()
            if relative in changed:
                if digest != sha256(app / relative):
                    raise ValueError(f"Arquivos assinados divergentes: {relative}")
            else:
                with old.open(name) as data:
                    if digest != hashlib.file_digest(data, "sha256").hexdigest():
                        raise ValueError(f"Componente original divergente: {relative}")
