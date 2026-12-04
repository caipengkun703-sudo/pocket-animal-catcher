"""Archive the tested V0.28.0 experience build with its independent development build."""
import json
import re
import runpy
import sys
from pathlib import Path

pack = runpy.run_path(str(Path(__file__).with_name("package-operations-release.py")))
reports = pack["ROOT"] / "docs/v0280/release"
read, require = pack["data"], pack["require"]


def inspect(_):
    sizes, files, outputs = pack["inspect_builds"](reports)
    proof = read(reports / "campaign-replay.json")["rows"]
    require(len(proof) == len(sizes["levels"]) == 100, "Missing level")
    for row, level in zip(proof, sizes["levels"]):
        require(all(row[k] == level[k] for k in ("levelId", "order", "version", "animalId", "fingerprint"))
                and row["protocol"] and row["capacityConserved"] and row["win"] and row["collectionVerified"]
                and row["slots"] == 5 and row["tools"] == row["rescues"] == row["duplicatePixels"] == 0
                and row["verifiedCaptureEvents"] == row["pixels"], "Level regression: " + row["levelId"])
    bonds = read(reports / "visibility-audit.json")
    require(bonds["games"] == 10000 and not bonds["violations"], "Bond audit failed")
    for report in ("trial-export.json", "unconfigured-video.json", "brand-and-assets.json",
                   "comparison/wechat/tools-record.json", "comparison/wechat-development/rescue-record.json",
                   "item-offer/report.json", "ui/after/wechat-390.json"):
        require(read(reports / report)["passed"], report)
    require(read(reports / "trial-export.json")["binary"]["sha256"] == sizes["gameJsSha256"], "Trial export binary")
    upload = read(reports / "upload-receipt.json")["size"]
    receipt = read(reports / "preview-sizes.json")
    reported = {x["name"].strip("/"): x["size"] for x in upload["packages"]}
    expected = {x["name"]: x["officialBytes"] for x in receipt["packages"]}
    require(upload["total"] == reported.pop("TOTAL") == receipt["total"] and reported == expected, "Upload sizes")
    log = (reports / "tests.log").read_text(encoding="utf-8-sig")
    counts = dict(re.findall(r"(?m)^(?:ℹ |# )?(tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$", log))
    require(int(counts["pass"]) >= 1137 and counts["pass"] == counts["tests"] and
            all(counts[k] == "0" for k in ("fail", "cancelled", "skipped", "todo")), "Test regression")
    return files, outputs, int(counts["pass"])


def intro(_, count, branch, head):
    return f"""# 口袋动物捕捉 V0.28.0

微信开发者工具导入 wechat-dist 即可运行正式体验构建。wechat-dist-test 为隔离的开发测试包。
本地工程位置 D:/AnimalCatcher/v0263.1-ui。完整研发源码见 project。
本次 {count} 项自动化测试通过，百关重放通过。官方工具上传的开发版本为 0.28.0。
玩家体验说明、手机待验项、上传与体验版设置状态见 project/docs/v0280/release/README.md。
preview 与 preview-test 中的二维码为生成时的临时预览码；长期体验码以公众平台版本管理为准。
分支 {branch}，提交 {head}。git-history/project.bundle 与 log.txt 保留提交历史。
"""


if __name__ == "__main__":
    print(json.dumps(pack["package"](Path(sys.argv[1]).resolve(), "README.md", report_dir=reports,
                                    inspect_release=inspect, introduction=intro), indent=2))
