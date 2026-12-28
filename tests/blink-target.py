"""Check GN link rules and startup data for the two upstream Blink test programs."""
from netlog import sha256

BASE = "obj/third_party/blink/renderer/"
PLATFORM = "blink_platform_unittests"
WORKERS = "blink_unittests"
TARGETS = {PLATFORM: BASE + "platform/", WORKERS: BASE + "controller/"}
QUEUE = BASE + "modules/service_worker/service_worker/service_worker_event_queue.o"
CASES = BASE + "modules/unit_tests/service_worker_event_queue_test.o"
FRAME_CASES = BASE + "platform/blink_platform_unittests_sources/layer_tree_view_unittest.o"
MAIN = {target: root + target + "_sources/run_all_tests.o" for target, root in TARGETS.items()}


def inspect(out, package, runtime):
    rules = {}
    for name, root in TARGETS.items():
        path = root + name + ".ninja"
        link = "build ./" + name + ": link "
        edges = [s for s in (out / path).read_text().splitlines() if s.startswith(link)]
        if len(edges) != 1:
            raise ValueError("Missing GN target " + name)
        files = set(edges[0][len(link):].split())
        # Mixing the platform test environment and the controller's V8 test
        # fixtures prevents the controller from attaching its isolate.
        if ((files & set(MAIN.values())) != {MAIN[name]} or
                files & {CASES, FRAME_CASES} != {CASES if name == WORKERS else FRAME_CASES} or
                any("orla-blink" in item for item in files)):
            raise ValueError("Unexpected upstream Blink test environment")
        rules[path] = sha256(out / path)
    snapshots = {}
    for name in ("snapshot_blob.bin", "v8_context_snapshot.bin"):
        digest = sha256(out / name)
        if not (digest == package["runtimeFiles"][name] == sha256(runtime / name)):
            raise ValueError("Different V8 startup data")
        snapshots[name] = digest
    return rules, snapshots


def commands(out, objects):
    wanted = set(objects) | set(TARGETS)
    trace = {}
    with (out / ".ninja_log").open() as log:
        for line in log:
            row = line.strip().split("\t")
            if len(row) >= 5 and row[3] in wanted:
                trace[row[3]] = row[4]
    if trace.keys() != wanted or not all(trace.values()):
        raise ValueError("Missing Blink build record")
    return trace
