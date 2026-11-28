"""Run the independent art tests and save actual unittest output and result JSON."""
import io
import json
import sys
import time
import unittest
from datetime import datetime, timezone
from pathlib import Path

root = Path(__file__).resolve().parent
suite = unittest.defaultTestLoader.discover(str(root), pattern="test_quality.py")
output = io.StringIO()
start = time.perf_counter()
result = unittest.TextTestRunner(stream=output, verbosity=2).run(suite)
duration = time.perf_counter() - start
report = {"executedAt": datetime.now(timezone.utc).isoformat(), "command": "python art-tools/run_quality_tests.py",
          "pythonVersion": sys.version, "testsRun": result.testsRun, "failures": len(result.failures),
          "errors": len(result.errors), "skipped": len(result.skipped), "passed": result.wasSuccessful(),
          "durationSeconds": duration, "failureDetails": [(str(case), text) for case, text in result.failures],
          "errorDetails": [(str(case), text) for case, text in result.errors]}
(root / "reports").mkdir(exist_ok=True)
(root / "reports" / "quality-tests.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
(root / "reports" / "quality-tests.txt").write_text(output.getvalue(), encoding="utf-8")
print(output.getvalue())
raise SystemExit(0 if result.wasSuccessful() else 1)
