"""Compare upstream Blink frame and worker tests before and after both fixes."""
import argparse
from collections import Counter
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import runpy
import subprocess
import tempfile

from netlog import sha256

ROOT = Path(__file__).resolve().parents[1]
TESTS = ROOT / "tests"
runner = runpy.run_path(str(TESTS / "blink-target.py"))
network = runpy.run_path(str(TESTS / "chromium-network.py"))
require = network["require"]
PLATFORM = runner["PLATFORM"]
WORKERS = runner["WORKERS"]
FILTERS = {
    PLATFORM: ":".join("*" + name + "*.*" for name in (
        "LayerTreeView", "LayerTreeSettings", "WidgetCompositor", "WidgetSwapQueue", "WidgetScheduler",
        "RenderFrameMetadataObserver", "QueueReportTimeSwapPromise", "WidgetBase", "LayerTreeFrameSink")),
    WORKERS: "ServiceWorkerEventQueueTest.*",
}
EXTRA = {"LayerTreeViewTest.DelayedPresentationsPreserveFrameOrder",
         "ServiceWorkerEventQueueTest.SetIdleDelayBeforeStart",
         "ServiceWorkerEventQueueTest.ZeroDelayBeforeStartKeepsQueuedEvent",
         "ServiceWorkerEventQueueTest.IdleDelayDuringSynchronousCompletion",
         "ServiceWorkerEventQueueTest.KeepAliveDefersIdleDelayChange",
         "ServiceWorkerEventQueueTest.ZeroDelayWaitsForKeepAliveRelease"}
CONTROL = "LayerTreeViewTest.RunPresentationCallbackOnSuccess"
BLINK = "obj/third_party/blink/renderer/platform/"
OBJECTS = (BLINK + "platform/layer_tree_view.o", BLINK + "platform/widget_base.o",
           runner["FRAME_CASES"], runner["QUEUE"], runner["CASES"], *runner["MAIN"].values())


def run_cases(out, name):
    with tempfile.TemporaryDirectory(prefix="orla-blink-") as work:
        summary = Path(work) / "summary.json"
        env = {"HOME": work, "TMPDIR": work, "PATH": os.environ["PATH"],
               "LANG": "C.UTF-8", "DBUS_SESSION_BUS_ADDRESS": "disabled:"}
        if os.environ.get("DISPLAY"):
            env["DISPLAY"] = os.environ["DISPLAY"]
            if "XAUTHORITY" in os.environ:
                env["XAUTHORITY"] = os.environ["XAUTHORITY"]
        result = subprocess.run([str(out / name), "--ozone-platform=headless", "--gtest_color=no",
                                 "--gtest_filter=" + FILTERS[name], "--test-launcher-jobs=2",
                                 "--test-launcher-retry-limit=0", "--test-launcher-batch-limit=1",
                                 "--test-launcher-print-test-stdio=auto",
                                 "--test-launcher-summary-output=" + str(summary)],
                                env=env, cwd=out, timeout=1800)
        raw = json.loads(summary.read_bytes())
    require(len(raw["per_iteration_data"]) == 1, "Expected a single iteration")
    runs = raw["per_iteration_data"][0]
    require(runs and all(len(tests) == 1 for tests in runs.values()), "No cases or unexpected retry")
    cases = {key: entries[0]["status"] for key, entries in sorted(runs.items())}
    require(all(re.fullmatch(r"[a-zA-Z0-9_/]+\.[a-zA-Z0-9_/]+", key) and
                key.startswith("ServiceWorkerEventQueueTest.") == (name == WORKERS) for key in cases),
            "Unexpected test target or case name")
    print(name, dict(Counter(cases.values())), flush=True)
    return cases, result.returncode


def execute(src, baseline):
    network["verify_lab"]()
    out = src / "out/Orla"
    root = ROOT / "release/Orla-fork"
    receipt = root / "BUILD.json"
    package = json.loads(receipt.read_bytes())
    target = ROOT / "artifacts/linux-fork" / ("chromium-frames-before.json" if baseline else "chromium-frames.json")
    require(not target.exists(), "Preserve the existing Blink report before another run")
    require(package["engine"] == "Chromium + Orla" and
            sha256(out / "chrome") == package["engineHash"] == sha256(root / "runtime/chrome"),
            "Expected matching browser build")
    verify = runpy.run_path(str(TESTS / "native-objects.py"))["verify"]
    build = verify(src)
    require(build["args"] == (ROOT / "core/args.gn").read_text().splitlines(), "Different GN configuration")
    require(all((name in build["patches"]) != baseline
                for name in ("0016-presentation-batches.patch", "0017-worker-idle.patch")),
            "Check the test revision")
    rules, snapshots = runner["inspect"](out, package, root / "runtime")
    objects = {p: sha256(out / p) for p in OBJECTS}
    trace = runner["commands"](out, objects)
    programs = {name: sha256(out / name) for name in FILTERS}
    started = datetime.now(timezone.utc).isoformat()
    cases, codes, sizes = {}, {}, {}
    for name in FILTERS:
        subset, codes[name] = run_cases(out, name)
        require(not cases.keys() & subset.keys(), "Duplicate test name")
        cases.update(subset)
        sizes[name] = len(subset)
    require(CONTROL in cases and "ServiceWorkerEventQueueTest.IdleTimer" in cases
            and EXTRA.intersection(cases) == (set() if baseline else EXTRA)
            and sizes[WORKERS] == (12 if baseline else 17) and sizes[PLATFORM] == (34 if baseline else 35),
            "Missing frame presentation or worker tests")
    require(verify(src) == build and all(sha256(out / k) == v for k, v in programs.items())
            and runner["inspect"](out, package, root / "runtime") == (rules, snapshots)
            and runner["commands"](out, objects) == trace
            and all(sha256(out / p) == value for p, value in objects.items()), "Build changed during the run")
    counts = dict(Counter(cases.values()))
    groups = dict(Counter(case.split(".")[0] for case in cases))
    passed = not any(codes.values()) and set(counts) == {"SUCCESS"}
    sources = {p: sha256(TESTS / p) for p in
               ("chromium-frames.py", "blink-target.py", "chromium-network.py", "netlog.py")}
    data = dict(ok=passed, date=datetime.now(timezone.utc).isoformat(), started=started, baseline=baseline,
                filters=FILTERS, retryLimit=0, batchLimit=1, engineHash=package["engineHash"],
                receiptSHA256=sha256(receipt), testExecutables=programs, version=build["chromium"],
                patches=build["patches"], sizes=sizes, exitCodes=codes, snapshots=snapshots, rules=rules,
                objects=objects, commands=trace, counts=counts, groups=groups, outcomes=cases, sources=sources)
    target.parent.mkdir(exist_ok=True, parents=True)
    with target.open("x", encoding="utf8") as stream:
        json.dump(data, stream, indent=2)
        stream.write("\n")
    print("Blink", counts, len(groups), "groups", flush=True)
    require(passed, "Inspect failed or skipped Blink tests")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("src", type=Path)
    parser.add_argument("--baseline", action="store_true")
    options = parser.parse_args()
    execute(options.src.resolve(), options.baseline)
