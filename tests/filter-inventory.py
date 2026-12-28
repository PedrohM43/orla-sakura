"""Compare two Orla rules directories by expanding each grouped block rule."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re


def load(root, name):
    data = (root / (name + ".json")).read_bytes()
    rules = json.loads(data)
    assert [r["id"] for r in rules] == list(range(1,len(rules)+1))
    inventory = Counter()
    grouped = 0
    for rule in rules:
        del rule["id"]
        c = rule["condition"]
        names = c.pop("requestDomains", None)
        if names is None:
            inventory[json.dumps(rule, sort_keys=True)] += 1
            continue
        assert "urlFilter" not in c and not c.get("isUrlFilterCaseSensitive")
        assert rule["action"]["type"] == "block" and 1 <= len(names) <= 512
        assert len(set(names)) == len(names)
        for domain in names:
            assert re.fullmatch(r"[A-Za-z0-9.-]+",domain)
            c["urlFilter"] = "||" + domain + "^"
            inventory[json.dumps(rule, sort_keys=True)] += 1
        grouped += len(names)
    return ({"sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data),
             "rules":len(rules), "groupedHosts":grouped, "expanded":sum(inventory.values()),
             "unique":len(inventory)}, inventory)


def compare(before, after):
    report={"schema":1,"scope":"same unique actions and conditions after expanding requestDomains to ||dns^; native DNS matching also covers a trailing root dot"}
    for name in ["ads","privacy"]:
        old,lhs=load(before,name)
        new,rhs=load(after,name)
        if lhs.keys()!=rhs.keys():
            raise ValueError(f"{name} abandoned {len(lhs.keys()-rhs.keys())} filters and added {len(rhs.keys()-lhs.keys())}")
        assert new["bytes"] <= old["bytes"] and new["rules"] <= old["rules"]
        report[name]={"before":old,"after":new, "uniquePreserved":True,
                      "bytesSaved":old["bytes"]-new["bytes"], "rulesSaved":old["rules"]-new["rules"]}
    for name in ["cosmetic.css", "threat.json"]:
        assert (before/name).read_bytes() == (after/name).read_bytes()
    report["ok"]=True
    return report


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("before",type=Path)
    parser.add_argument("after",type=Path)
    parser.add_argument("--out",type=Path)
    args=parser.parse_args()
    body=json.dumps(compare(args.before,args.after), indent=2)
    if args.out: args.out.write_text(body+"\n",encoding="utf8")
    print(body)
