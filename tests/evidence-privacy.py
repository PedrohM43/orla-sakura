"""Synthetic data only. Verify that local exports stay out of the evidence zip."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import distribute
from distributions import checked_resolver_hosts


class Privacy(unittest.TestCase):
    def test_complete_release_index(self):
        names = ('OrlaSetup.exe','Orla-Windows-x64.zip','Orla-Linux-x64.tar.gz',
                 'Orla-Linux-fork-x64.tar.gz','Orla-fontes.zip','Orla-evidencias.zip',
                 'OrlaSetup-Dev.exe','Orla-Windows-x64-Dev.zip')
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            for name in (*names,'private.zip','SHA256SUMS-Dev.txt'):
                (root/name).write_bytes(name.encode())
            distribute.release_hashes(root)
            index=root/'SHA256SUMS.txt'
            lines=index.read_text('ascii').splitlines()
            self.assertEqual(lines,[distribute.sha256(root/n)+'  '+n for n in names])
            distribute.release_hashes(root)
            self.assertEqual(index.read_text('ascii').splitlines(),lines)

    def test_no_browsing_details_in_new_reports(self):
        summary = {'cleared':True,'preserved':True,'sites':[]}
        distribute.check_report('webview-check.json',json.dumps(summary).encode())
        for name in ('webview-check','usage','upgrade'):
            with self.assertRaises(ValueError):
                distribute.check_report(name+'.json',json.dumps(
                    {**summary,'url':'https://unrelated.test/profile'}).encode())

    def test_limited_resolver_names(self):
        def verify(hosts, windows=False, active=False):
            return checked_resolver_hosts({"hosts": hosts}, windows=windows, local_page=active)
        self.assertFalse(verify([])["proxyDiscovery"])
        self.assertTrue(verify(["wpad:80"], windows=True)["proxyDiscovery"])
        self.assertEqual(verify(["http://127.0.0.1:3123", "localhost:1234"], active=True)["distinctNames"], 2)
        with self.assertRaises(ValueError):
            verify(["wpad:80"])
        with self.assertRaises(ValueError):
            verify(["127.0.0.1:2000"])
        for host in ["wpad.test:80", "example.test:80", "127.0.0.1.example.test:80",
                     "https://example.test", "localhost:0", "localhost:99999"]:
            with self.assertRaises(ValueError):
                verify([host], windows=True, active=True)

    def test_known_reports(self):
        for name in ("integration", "fork", "network-gui-35s", "network-gui-21600s",
                     "network-gui-21600s-eight", "before-network-gui-35s", "doh-control",
                     "sidebar-session", "sidebar-confirmation", "sidebar-idle", "bench-idle"):
            distribute.check_report(name + ".json", b'{"events": 3, "urls": []}')
        for name in ("export.json", "Default/Preferences", "Login Data", "vault.json",
                     "session.json", "netlog.json", "integration.json.backup", "../fork.json"):
            self.assertFalse(distribute.report_name(name))

    def test_private_data(self):
        cases = [
            {"constants": {}, "events": [{"params": {"url": "https://example.test/"}}]},
            ["LLM_" + "x" * 28], {"nested": [{"header": "Bearer " + "x" * 32}]},
            {"file": r"C:\Users\Example\Profile"}, {"path": "/home/example/test"},
            {"/Users/Example/Library": 1}, {"file": "/root/profile"},
        ]
        for item in cases:
            with self.assertRaises(ValueError):
                distribute.check_report("integration.json", json.dumps(item).encode())
        with self.assertRaises(ValueError):
            distribute.check_report("integration.json", br'["\u004cLM_xxxxxxxxxxxxxxxxxxxxxxx"]')

    def test_duplicate_fields_do_not_hide_values(self):
        for raw in (b'{"value":1,"value":2}', br'{"list":[{"note":"hidden","\u006eote":false}]}'):
            with self.assertRaises(ValueError):
                distribute.check_report("integration.json", raw)

    def test_app_summaries(self):
        digest = "a" * 64
        stamp = "2026-01-01T00:00:00.000Z"
        base = dict(platform="linux", started=stamp, finished=stamp, sourceSHA256=digest,
                    appsSHA256=digest, engineHash=digest, receiptSHA256=digest,
                    runtimeCount=10, extensionCount=2, ok=True,
                    inputs=dict.fromkeys(("core/flags.json", "core/preferences.json", "core/local-state.json",
                                          "tests/browser.mjs", "tests/until.mjs", "tests/inventory.mjs"), digest))
        view = dict(width=700, status=200, painted=True, loginText=True, visibleActions=True,
                    instructions=False, small=False, connectionError=False, unsupported=False, challenge=False)
        layout = dict(base, online=True, sameTab=True, sameDocument=True, crashes=0, split=view,
                      full=dict(view, width=1400))
        rail = dict(base, online=True, crashes=0, sitesSHA256=digest,
                    observations=[dict(id="whatsapp", login=True, http=200)])
        summary = dict(base, offline=True, unchangedDrafts=2)
        def check(name, value):
            distribute.check_report(name + ".json", json.dumps(value).encode())
        check("whatsapp-layout", layout)
        check("social-rail", rail)
        check("app-windows", summary)
        for name, data in (
            ("whatsapp-layout", dict(layout, full=dict(view, body="mock page text"))),
            ("whatsapp-layout", dict(layout, split=dict(view, loginText="test phrase"))),
            ("whatsapp-layout", dict(layout, sourceSHA256="mock session")),
            ("whatsapp-layout", dict(layout, inputs={**layout["inputs"], "private": digest})),
            ("social-rail", dict(rail, observations=[dict(id="whatsapp", href="/inbox/1")])),
            ("social-rail-passive", dict(rail, observations=[dict(id="mock session")])),
            ("app-windows", dict(summary, draft="unsent test message")),
            ("app-windows", dict(summary, unchangedDrafts=["unsent test message"])),
        ):
            with self.assertRaises(ValueError):
                check(name, data)
        sites = [dict(host=s, finalHost=s, http=200, error=None, rendered=True, login=True,
                      compatibilityWarning=False, challenge=False) for s in
                 ("web.whatsapp.com", "www.instagram.com", "discord.com", "x.com", "web.telegram.org", "muse.ai")]
        sites[3].update(http=403, error="HTTP_403", rendered=False, login=None, compatibilityWarning=None,
                        challenge=None)
        check("app-sites", sites)
        for field, value in (("error", "mock server response"), ("finalHost", "web.whatsapp.com/private")):
            with self.assertRaises(ValueError):
                check("app-sites", [dict(sites[0], **{field: value}), *sites[1:]])

    def test_windows_panel(self):
        digest = "a" * 64
        stamp = "2026-01-01T00:00:00.000Z"
        data = dict(platform="win32", started=stamp, finished=stamp, receiptSHA256=digest, engineHash=digest,
                    runtimeCount=10, extensionCount=2, loads=2, covers=2, crashes=0, unexpected=0, ok=True,
                    singlePanel=True, excerptOnly=True, leftApp=True, restored=True, reused=True,
                    dismissedNewTabPrompt=False,
                    inputs=dict.fromkeys(("core/flags.json", "core/preferences.json", "core/local-state.json",
                                          "tests/browser.mjs", "tests/until.mjs", "tests/inventory.mjs"), digest),
                    images=dict.fromkeys(("adicionar", "painel", "muse", "divisao"), digest),
                    scripts=dict.fromkeys(("windows-panel.py", "windows-panel.mjs", "windows-launch.py",
                                           "article.mjs", "netlog.py"), digest))
        def check(record):
            distribute.check_report("windows-panel.json", json.dumps(record).encode())
        check(data)
        for change in (dict(images={"../other": digest}), dict(images={**data["images"], "extra": digest}),
                       dict(images=dict(data["images"], muse="excerpt")), dict(scripts={"text": digest}),
                       dict(loads="title"), dict(reused=1), dict(draft="private test")):
            with self.assertRaises(ValueError):
                check({**data, **change})

    def test_atomic_zip(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            out = root / "release"
            out.mkdir()
            reports = root / "artifacts"
            reports.mkdir()
            (reports / "resultado.html").write_text("<p>Orla</p>", encoding="utf8")
            (reports / "unrelated.json").write_text("{}", encoding="utf8")
            (reports / ".env.local").write_text("TEST=1", encoding="utf8")
            self.assertFalse(distribute.allowed(reports / ".env.local"))
            report = reports / "integration.json"
            report.write_text("[]", encoding="utf8")
            with (patch.object(distribute, "ROOT", root), patch.object(distribute, "OUT", out),
                  patch.object(sys, "argv", ["distribute", "--reports"])):
                distribute.main()
                archive = out / "Orla-evidencias.zip"
                saved = archive.read_bytes()
                with zipfile.ZipFile(archive) as data:
                    self.assertEqual(set(data.namelist()),
                                     {"artifacts/integration.json", "artifacts/resultado.html"})
                report.write_text('{"constants": {}, "events": []}', encoding="utf8")
                with self.assertRaises(ValueError):
                    distribute.main()
                self.assertEqual(saved, archive.read_bytes())


if __name__ == "__main__":
    unittest.main()
