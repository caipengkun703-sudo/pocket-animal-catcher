"""Verify and archive V0.27.0 from the committed worktree."""
from pathlib import Path
import json
import runpy
import sys

pack = runpy.run_path(str(Path(__file__).with_name("package-operations-release.py")))
reports = pack["ROOT"] / "docs/v0270/release"
read, require = pack["data"], pack["require"]

def inspect(_):
    sizes, files, outputs = pack["inspect_builds"](reports)
    proof = read(reports / "campaign-replay.json")["rows"]
    require(len(proof) == 100 and all(r["win"] and r["slots"] == 5 and r["tools"] == r["rescues"] == 0
            and r["fingerprint"] == sizes["levels"][i]["fingerprint"] for i,r in enumerate(proof)), "Campaign replay mismatch")
    for name in ["unconfigured-video.json","item-offer/report.json","comparison/wechat-development/rescue-record.json"]:
        require(read(reports / name)["passed"], name)
    counts = {}
    for line in (reports / "tests.log").read_text(encoding="utf-8-sig").splitlines():
        parts = line.lstrip("ℹ# ").split()
        if len(parts) == 2 and parts[1].isdigit():
            counts[parts[0]] = int(parts[1])
    require(counts["tests"] == counts["pass"] >= 1133 and counts["fail"] == counts["skipped"] == counts["cancelled"] == 0, "Test results incomplete")
    return files, outputs, counts["pass"]

def intro(_, count, branch, head):
    return f"""# 口袋动物捕捉 V0.27.0
正式包导入 wechat-dist，明确标识的模拟广告包导入 wechat-dist-test。两者各有预览码。正式包未配置广告位时，普通游戏仍可运行。
研发工程位于 project。配置步骤、30 项验收、录屏和真机待验项见 project/docs/v0270/release/README.md。
自动化测试通过 {count} 项。Git 提交 {head}，分支 {branch}。从 git-history/project.bundle 可还原提交历史。
"""

if __name__ == "__main__":
    print(json.dumps(pack["package"](Path(sys.argv[1]).resolve(), "README.md", report_dir=reports,
                                      inspect_release=inspect, introduction=intro), indent=2))
