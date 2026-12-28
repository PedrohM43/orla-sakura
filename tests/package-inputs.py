"""A restored, older input must invalidate a launcher even if Cargo reused it."""
from pathlib import Path
import os
import shutil
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[1]


def test_inputs():
    windows = os.name == "nt"
    inputs = ["flags", "preferences", "local-state"] + (["windows-network"] if windows else [])
    launcher = Path("target/release") / ("Orla.exe" if windows else "Orla")
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        configs = [p.relative_to(ROOT) for p in (ROOT / "core").glob("*.json")]
        for file in [Path("scripts/package.mjs"), launcher, *configs]:
            (work / file).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / file, work / file)
        image = (work / launcher).read_bytes()
        for name in inputs:
            target = work / "core" / (name + ".json")
            original = target.read_bytes()
            if not original or original not in image:
                raise RuntimeError(f"Build a current launcher before testing {name}")
            target.write_bytes(original + b"\n ")
            os.utime(target, (946684800, 946684800))
            # No engine files are staged. Even on failure this test cannot
            # replace the real distribution or run the launcher.
            proc = subprocess.run(["node", "scripts/package.mjs", "--runtime", "missing-engine"],
                                  cwd=work, capture_output=True, timeout=60)
            message = "Stale core/" + name + ".json"
            if proc.returncode == 0 or message.encode() not in proc.stderr or (work / "release").exists():
                raise RuntimeError("Did not reject the stale input " + name)
            target.write_bytes(original)
    print("OK", len(inputs), "stale launcher inputs refused before staging")


if __name__ == "__main__":
    test_inputs()
