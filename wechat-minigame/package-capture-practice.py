"""Package the single introductory challenge and the measured V0.28.1 sound mix."""
import json
import re
import runpy
import sys
from pathlib import Path

pack = runpy.run_path(str(Path(__file__).with_name("package-operations-release.py")))
reports = pack["ROOT"] / "docs/v0281/release"
read, require = pack["data"], pack["require"]


def inspect(_):
    sizes, files, outputs = pack["inspect_builds"](reports)
    base = read(pack["ROOT"] / "docs/v0280/release/package-sizes.json")
    require(sizes["levels"] == base["levels"] and len(sizes["levels"]) == 100, "Formal content changed")
    rows = read(reports / "campaign-replay.json")["rows"]
    require(len(rows) == 100 and all(row["win"] and row["slots"] == 5 and row["protocol"] and
            row["capacityConserved"] and not (row["tools"] or row["rescues"] or row["duplicatePixels"])
            and row["fingerprint"] == original["fingerprint"] and row["animalId"] == original["animalId"]
            for row, original in zip(rows, sizes["levels"])), "Campaign proofs")
    practice = read(reports / "practice-analysis.json")
    proof = read(reports / "practice-proof.json")
    require(practice["levelId"] == proof["id"] == "Tutorial-00" and proof["status"] == "win"
            and proof["capacity"] == 5 and len(proof["path"]) == practice["balls"]
            and practice["exhaustive"]["wins"] > 0 and not practice["exhaustive"]["losses"]
            and len(practice["runs"]) == 4 and all(r["wins"] == r["runs"] == 1000 for r in practice["runs"]), "Practice verification")
    capture = read(reports / "practice-browser/report.json")
    require(capture["passed"] and not capture["errors"] and capture["recordingDbTP"] < 0
            and capture["binary"]["sha256"] == sizes["gameJsSha256"]
            and (reports / "practice-browser/first-capture.mp4").stat().st_size > 0, "Playable recorded candidate")
    require(read(reports / "content-stability.json")["passed"] and read(reports / "audio-measurements.json")["upperBoundMixedDbTP"] < 0, "Asset check")
    log = (reports / "tests.log").read_text(encoding="utf-8-sig")
    counts = dict(re.findall(r"(?m)^(?:ℹ |# )?(tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$", log))
    require(int(counts["pass"]) >= 1144 and counts["pass"] == counts["tests"] and
            all(counts[k] == "0" for k in ("fail", "cancelled", "skipped", "todo")), "Tests")
    return files, outputs, int(counts["pass"])


def intro(_, count, branch, head):
    return f"""# 口袋动物捕捉 V0.28.1

导入 wechat-dist 即可在微信开发者工具运行。wechat-dist-test 是独立开发包。
完整研发源码、试玩关数据与响度配置位于 project。preview 内为临时真机预览码。
试玩录像、通关证明、4,000 局策略模拟、全路径结果、音频测量、设备待验与 20 项验收见 project/docs/v0281/release。
本次自动化 {count} 项通过，正式 100 关逐关通过。真机时长、理解程度和听感请以策划及玩家记录为准。
提交 {head}，分支 {branch}。完整历史在 git-history/project.bundle 和 log.txt。
"""


if __name__ == "__main__":
    print(json.dumps(pack["package"](Path(sys.argv[1]).resolve(), "README.md", report_dir=reports,
                                    inspect_release=inspect, introduction=intro), indent=2))
