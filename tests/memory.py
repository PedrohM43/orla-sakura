"""RSS and USS for the PIDs reported by Chromium, never other user sessions."""
import json
import sys
import psutil

total = {"rss": 0, "uss": 0, "processes": 0, "missing": 0}
for pid in set(map(int, sys.argv[1:])):
    try:
        info = psutil.Process(pid).memory_full_info()
        total["rss"] += info.rss
        total["uss"] += info.uss
        total["processes"] += 1
    except (psutil.NoSuchProcess, psutil.AccessDenied):
        total["missing"] += 1
print(json.dumps(total))
