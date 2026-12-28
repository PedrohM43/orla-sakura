"""Check paired, rejected kernel route probes in a network without a default route."""
import json

from localnet import need


def blocked_probes(log):
    # Chromium net/dns/host_resolver_manager.cc probes the IPv6 route when
    # resolving the explicit update. Require a matching ERR_ADDRESS_UNREACHABLE
    # for each probe. A successful UDP connect is never allowed here.
    raw = json.loads(log.read_bytes())
    constants = raw["constants"]
    phases = constants["logEventPhase"]
    pending = set()
    rejected = 0
    for event in raw["events"]:
        if event["type"] != constants["logEventTypes"]["UDP_CONNECT"]:
            continue
        source = event["source"]["id"]
        params = event.get("params", {})
        if event["phase"] == phases["PHASE_BEGIN"]:
            need(source not in pending and params.get("address") == "[2001:4860:4860::8888]:443",
                 "Unexpected UDP destination")
            pending.add(source)
        else:
            need(event["phase"] == phases["PHASE_END"] and source in pending
                 and params.get("net_error") == -109, "Expected an unreachable IPv6 route")
            pending.remove(source)
            rejected += 1
    need(not pending, "Incomplete UDP probe")
    return rejected
