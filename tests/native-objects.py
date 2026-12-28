"""Verify each affected Linux object against the applied patches and Ninja's build log."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path

from sys import path
path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from chromium import PATCHES, ROOT, REV, OUT, version

TARGETS = (
    "chrome/browser/core/chrome_content_browser_client",
    "chrome/browser/optimization_guide/optimization_guide_on_device_model_installer/optimization_guide_on_device_model_installer",
    "chrome/browser/ui/views/frame/browser_view_tabbed_layout_impl/browser_view_tabbed_layout_impl",
    "chrome/browser/ui/views/frame/browser_view/browser_view",
    "chrome/browser/new_tab_page/impl/one_google_bar_loader_impl",
    "chrome/browser/preloading/prefs/preloading_prefs",
    "chrome/browser/spellchecker/impl/spellcheck_hunspell_dictionary",
    "chrome/browser/ui/tabs/tab_strip_impl/tab_strip_prefs",
    "components/component_updater/component_updater/component_updater_service",
    "components/content_settings/core/browser/cookie_settings/cookie_settings",
    "components/metrics/metrics/metrics_service_accessor",
    "components/network_time/network_time/network_time_tracker",
    "components/omnibox/browser/aim_eligibility_service_features/aim_eligibility_service_features",
    "components/soda/soda/soda_installer",
    "components/search_provider_logos/search_provider_logos/logo_service_impl",
    "net/net/features",
    "net/dns/dns/host_resolver_manager_job",
    "net/dns/dns/host_resolver_manager_request_impl",
    "net/dns/dns/host_resolver_manager_service_endpoint_request_impl",
    "third_party/blink/renderer/modules/service_worker/service_worker/service_worker_event_queue",
    "third_party/blink/renderer/platform/platform/layer_tree_view",
    "third_party/blink/renderer/platform/platform/widget_base",
    "third_party/blink/renderer/core/core/navigator_concurrent_hardware",
    "third_party/blink/renderer/core/core/navigator_device_memory",
    "third_party/blink/renderer/modules/canvas/canvas/base_rendering_context_2d",
)


def digest(file):
    with file.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def verify(src):
    version(src)
    out = src / OUT
    # Plain extracted source archives must not inherit an outer repository.
    import os
    env = dict(os.environ, GIT_CEILING_DIRECTORIES=str(src.parent))
    subprocess.run(["git", "apply", "--reverse", "--check", *PATCHES], check=True, cwd=src, env=env)
    targets = {"obj/" + name + ".o": None for name in TARGETS}
    with (out / ".ninja_log").open() as f:
        for line in f:
            parts = line.rstrip().split("\t")
            if len(parts) >= 5 and parts[3] in targets:
                name = parts[3]
                target = out / name
                with target.open("rb") as obj:
                    if obj.read(6) != b"\x7fELF\x02\x01":
                        raise ValueError("Unexpected object " + name)
                targets[name] = {
                    "size": target.stat().st_size,
                    "sha256": digest(target),
                    "elapsedMs": int(parts[1]) - int(parts[0]),
                    "commandHash": parts[4],
                }
    if not all(targets.values()):
        raise RuntimeError("Missing objects in Ninja log " + str([k for k, v in targets.items() if not v]))
    return {
        "chromium": REV["version"],
        "platform": "Linux x86_64",
        "args": (out / "args.gn").read_text().splitlines(),
        "patches": {p.name: digest(p) for p in PATCHES},
        "objects": targets,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("src", type=Path)
    report = verify(parser.parse_args().src.resolve())
    name = ROOT / "artifacts/native-objects.json"
    name.parent.mkdir(exist_ok=True)
    name.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(len(report["objects"]), "verified →", name)
