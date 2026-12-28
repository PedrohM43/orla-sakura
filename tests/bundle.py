"""Read the finished Orla handoff directly from the archives. No extraction or browser required."""
import argparse
from html.parser import HTMLParser
import json
from pathlib import Path, PurePosixPath
import re
import stat
from types import SimpleNamespace
import zipfile

from distributions import ROOT, ensure, sha256, verify
from distribute import check_report


class Report(HTMLParser):
    def __init__(self):
        super().__init__()
        self.references = []
        self.images = 0
        self.ids = set()
        self.anchors = set()

    def handle_starttag(self, tag, attrs):
        ensure(tag not in {"script", "iframe", "object", "embed", "base"}, "Unexpected active content")
        if tag == "img":
            self.images += 1
        for attr, value in attrs:
            if attr == "id":
                ensure(value and value not in self.ids, "Missing or repeated report identifier")
                self.ids.add(value)
            if tag == "a" and attr == "href" and value and re.fullmatch(r"#[a-z][a-z0-9-]*", value):
                self.anchors.add(value[1:])
                continue
            if attr in ("href", "src"):
                ensure(value and re.fullmatch(r"(?:linux(?:-fork)?/)?[a-z0-9-]+\.(?:json|png)", value),
                       "Unexpected report reference: " + str(value))
                self.references.append("artifacts/" + value)


def verify_evidence(z):
    names = set()
    size = 0
    for member in z.infolist():
        path = PurePosixPath(member.filename)
        size += member.file_size
        ensure(member.file_size <= 16 * 1024**2 and size <= 128 * 1024**2 and len(names) < 1500,
               "Invalid evidence size")
        ensure(path.parent.as_posix() in {"artifacts", "artifacts/linux", "artifacts/linux-fork",
                                          "artifacts/bench-audit"} and path.as_posix() == member.filename and
               stat.S_ISREG(member.external_attr >> 16) and "\\" not in member.filename and
               member.filename.casefold() not in names, "Unexpected evidence file: " + member.filename)
        names.add(member.filename.casefold())
        raw = z.read(member)
        if path.suffix == ".json":
            check_report(path.name, raw)
        elif path.suffix == ".png":
            ensure(raw.startswith(b"\x89PNG\r\n\x1a\n") and raw.endswith(b"IEND\xaeB`\x82"),
                   "Invalid PNG: " + member.filename)
        else:
            ensure(member.filename == "artifacts/resultado.html", "Additional evidence file")
    if "artifacts/windows-panel.json" in z.NameToInfo:
        import hashlib
        report = json.loads(z.read("artifacts/windows-panel.json"))
        for key, value in report["images"].items():
            ensure(hashlib.sha256(z.read("artifacts/janela-" + key + ".png")).hexdigest() == value,
                   "Windows panel view differs from its recorded checksum")
    page = Report()
    page.feed(z.read("artifacts/resultado.html").decode("utf-8"))
    page.close()
    ensure(page.anchors <= page.ids and {"inicio", "edicoes", "apps", "rede", "memoria"} <= page.anchors,
           "Incomplete document navigation")
    ensure(page.images >= 7 and "artifacts/distributions.json" in page.references,
           "Incomplete report or missing verification")
    for ref in page.references:
        ensure(ref in z.NameToInfo, "Missing report reference: " + ref)
    print("OK", len(names), "evidence files,", page.images, "views,", len(page.references), "references")


def check(folder, force_fork):
    expected = {"Orla-Windows-x64.zip", "Orla-Linux-x64.tar.gz", "Orla-evidencias.zip", "Orla-fontes.zip"}
    fork_name = "Orla-Linux-fork-x64.tar.gz"
    fork = force_fork or (folder / fork_name).is_file()
    if fork:
        expected.add(fork_name)
    for line in (folder / "SHA256SUMS.txt").read_text(encoding="ascii").splitlines():
        digest, name = line.split("  ", 1)
        ensure(name in expected, "Unexpected or repeated checksum: " + name)
        expected.remove(name)
        archive = folder / name
        ensure(archive.is_file() and not archive.is_symlink() and archive.resolve().parent == folder and
               sha256(archive) == digest, "Checksum or location: " + name)
        print("OK", name, flush=True)
    ensure(not expected, "Missing archive checksum: " + ", ".join(sorted(expected)))
    with zipfile.ZipFile(folder / "Orla-evidencias.zip") as z:
        verify_evidence(z)
        evidence = zipfile.Path(z, "artifacts/")
        record = json.loads((evidence / "distributions.json").read_bytes())
        checks = SimpleNamespace(packages=folder, evidence=evidence, active=True, benchmark=True,
                                 network_seconds=21600, rebuild=True, network_sandbox=True, extracted=True, fork=fork,
                                 fork_network_seconds=300 if fork else None)
        recalculated = verify(checks)
        ensure(recalculated["packages"]["win32"]["benchmark"]["roundsPerBrowser"] >= 6,
               "Incomplete benchmark")
        ensure(recalculated["packages"]["win32"].get("idleBenchmark", {}).get("times") == [60, 1740, 1920],
               "Missing half-hour memory comparison")
        windows = recalculated["packages"]["win32"]
        gallery = windows.get("windowsPanel", {})
        ensure(gallery.get("views") == ["adicionar", "painel", "muse", "divisao"]
               and gallery.get("reused") and gallery.get("excerptOnly"), "Missing Windows app navigation")
        ensure(windows.get("socialRail", {}).get("reopened") == 4
               and windows.get("whatsappLayout") and windows.get("whatsappSplit", {}).get("bothPreserved"),
               "Missing public app comparisons")
        if fork:
            compiled = recalculated["fork"]
            ensure(compiled.get("extendedIdleNetwork", {}).get("seconds") == 21600,
                   "Missing extended idle session for the compiled browser")
            ensure(compiled.get("chromiumNetwork", {}).get("passed") == 827,
                   "Incomplete Chromium network suite")
            blink = compiled.get("chromiumFrames", {})
            ensure(blink.get("passed", 0) == blink.get("before", 0) + 6 and blink.get("worker") == 17
                   and compiled["chromiumNetwork"].get("confirmed") and compiled["chromiumNetwork"].get("sameTests"),
                   "Missing native comparison")
            ensure(compiled.get("sidebarConfirmation", {}).get("cycles") == 60
                   and compiled.get("sidebarIdleConfirmation", {}).get("unchangedDraft") is True
                   and compiled.get("presentationTrials", {}).get("pilots") == 2
                   and compiled.get("sidebarWindow", {}).get("seconds", 0) >= 3599
                   and compiled["sidebarWindow"].get("previousQueueSize") == 61
                   and compiled.get("interruptedSidebarIdle", {}).get("repeat") == {"idleTimer": 1, "frameQueue": 2},
                   "Missing historical trials or follow-up test")
            for edition in (*recalculated["packages"].values(), compiled):
                ensure(edition.get("sidebarSession", {}).get("cycles") == 60
                       and edition.get("sidebarIdle", {}).get("unchangedDraft") is True
                       and edition.get("appWindows", {}).get("unchangedDrafts") == 2
                       and edition.get("panelWorkflow", {}).get("excerptOnly") is True,
                       "Missing sidebar sessions")
        for data in (record, recalculated):
            del data["date"]
        ensure(record == recalculated, "Release evidence and archive contents differ")
        print("OK independent comparison with the archived evidence")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--packages", type=Path, default=ROOT / "release")
    parser.add_argument("--fork", action="store_true", help="Require the additional Linux build")
    args = parser.parse_args()
    check(args.packages.resolve(), args.fork)
