"""Execute existing project scripts unchanged; preserve stdout, stderr and exits."""
import argparse
import hashlib
import json
import os
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

project = Path(__file__).resolve().parent.parent
reports = project / "assets" / "animal-library" / "reports" / "regression"
reports.mkdir(parents=True, exist_ok=True)
allowed = ["test", "build", "verify:protected", "verify:levels", "verify:manual", "verify:bonds", "verify:analysis"]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("scripts", nargs="+", choices=allowed)
args = parser.parse_args()
failed = False
for script in args.scripts:
    executable = "npm.cmd" if os.name == "nt" else "npm"
    command = [executable, "test"] if script == "test" else [executable, "run", script]
    label = script.replace(":", "-")
    start = time.perf_counter()
    stamp = datetime.now(timezone.utc).isoformat()
    with (reports / f"{label}.stdout.txt").open("wb") as stdout, (reports / f"{label}.stderr.txt").open("wb") as stderr:
        result = subprocess.run(command, cwd=project, stdout=stdout, stderr=stderr)
    record = {"command": command, "cwd": str(project), "startedAt": stamp,
              "completedAt": datetime.now(timezone.utc).isoformat(), "durationSeconds": time.perf_counter() - start,
              "exitCode": result.returncode, "passed": result.returncode == 0,
              "stdoutFile": f"{label}.stdout.txt", "stderrFile": f"{label}.stderr.txt"}
    for stream in ("stdout", "stderr"):
        raw = (reports / record[f"{stream}File"]).read_bytes()
        record[f"{stream}Sha256"] = hashlib.sha256(raw).hexdigest()
    (reports / f"{label}.result.json").write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(record, ensure_ascii=False), flush=True)
    print((reports / f"{label}.stdout.txt").read_text(encoding="utf-8", errors="replace")[-1300:], flush=True)
    if result.returncode:
        failed = True
        print((reports / f"{label}.stderr.txt").read_text(encoding="utf-8", errors="replace")[-1300:], flush=True)
raise SystemExit(1 if failed else 0)
