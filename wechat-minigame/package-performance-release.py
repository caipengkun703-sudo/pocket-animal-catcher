"""Package the verified V0.26.3 builds and their matching evidence."""
import argparse
import json
import re
import runpy
from pathlib import Path

release = runpy.run_path(str(Path(__file__).with_name("package-operations-release.py")))
root, check, read = release["ROOT"], release["require"], release["data"]
reports = root / "docs/v0263"


def passing(path):
    summary = dict(re.findall(r"(?m)^(?:ℹ |# )?(tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$",
                              (reports / path).read_text("utf-8-sig")))
    count = int(summary["tests"])
    check(count > 0 and int(summary["pass"]) == count and
          all(int(summary[key]) == 0 for key in ("fail", "cancelled", "skipped", "todo")), path)
    return count


def inspect(acceptance):
    sizes, files, builds = release["inspect_builds"](reports)
    previous = read(reports / "baseline/campaign-replay.json")["rows"]
    current = read(reports / "final/campaign-replay.json")["rows"]
    audited = read(reports / "final/visibility-audit.json")
    check(audited["policy"] == "visible-diagonal-v1" and audited["games"] == 10000
          and not audited["violations"] and audited["totals"]["becameHorizontal"] > 0, "绑定模拟记录")
    check(len(previous) == len(current) == len(audited["levels"]) == len(sizes["levels"]) == 100, "正式关卡数量")
    for old, new, audit, packed in zip(previous, current, audited["levels"], sizes["levels"], strict=True):
        check(len({row["fingerprint"] for row in (old, new, audit, packed)}) == 1 and
              len({row["levelId"] for row in (old, new, audit, packed)}) == 1, "关卡身份或指纹变化")
        check(new["win"] and new["slots"] == 5 and new["duplicatePixels"] == new["tools"] == new["rescues"] == 0
              and new["verifiedCaptureEvents"] == new["pixels"] and audit["simulations"] == 100, new["levelId"])
    for level in (1, 6, 10, 25, 50, 75, 100):
        trace = read(reports / f"final/play/{level:03}/report.json")
        check(trace["passed"] and not trace["errors"] and trace["binary"]["sha256"] == builds[0]["game.js"]
              and trace["fingerprint"] == current[level-1]["fingerprint"], "正式微信包操作记录")
    source = read(reports / "resources/resource-audit.json")
    check(source["rgbaComparisons"] == 200 and source["pixelDifferences"] == 0 and source["savedBytes"] > 0, "图鉴对照")
    for phase in ("before", "after"):
        perf = read(reports / f"performance/{phase}.json")
        check(perf["passed"] and len(perf["endurance"]) >= 50 and len(perf["startups"]) >= 7 and
              len(perf["heap"]) >= 11, "性能采样不足")
    for file in ("final/web-regression/report.json", "final/interruptions/report.json", "stability/after-canvas.json"):
        check(read(reports / file)["passed"], file)
    check("39 protected files match" in (reports / "protected.log").read_text("utf-8-sig"), "受保护文件")
    stamp = builds[0]["game.js"]
    check(read(reports / "performance/after.json")["scriptSha256"] == stamp, "性能数据使用了不同构建")
    check(source["current"]["bytes"] == sizes["buildBytesIncludingProjectConfig"], "资源计量与构建不符")
    for scene in ("tools", "result", "rewards", "screens", "rescue", "ad-grants"):
        development = scene in ("rescue", "ad-grants")
        folder = "wechat-development" if development else "wechat"
        trace = read(reports / f"final/comparison/{folder}/{scene}-record.json")
        check(trace["passed"] and not trace["errors"] and
              trace["binary"]["sha256"] == builds[int(development)]["game.js"], scene)
    check(read(reports / "final/audio/player-playback.json")["gameJsSha256"] == stamp, "音频包版本不匹配")
    for group in read(reports / "stability/after-canvas.json")["checks"].values():
        check(group["finished"] and not group["errors"] and group["binary"]["sha256"] in
              (stamp, builds[1]["game.js"]), "存档和音频检查与最终包不符")
    check(all(case["binary"]["sha256"] == stamp and not case["errors"] for case in
              read(reports / "final/dialogs/after-wechat.json")["cases"]), "弹窗布局与发行包不符")
    count = passing("tests.log")
    check(count >= passing("baseline/tests.log") and passing("test-wechat.log") >= 74, "自动化数量")
    check((reports / acceptance).is_file(), "缺少验收说明")
    return files, builds, count


def intro(acceptance, count, branch, head):
    return f"""# 动物捕捉器 V0.26.3

微信开发者工具导入 `wechat-dist/`。本机目录为 `{root / 'wechat-minigame/dist'}`。正式预览码和微信回执在 `preview/`。隔离测试广告和救援流程使用 `wechat-dist-test/` 与 `preview-test/`。

[30项验收与运行说明](project/docs/v0263/{acceptance}) · [实体手机验收记录](project/docs/v0263/真机验收.md)

工程和自动化记录位于 `project/`，本次根工程自动化通过 {count} 项。本包保留 Git 提交 `{head}`，可用 `git clone -b {branch} git-history/project.bundle working-copy` 恢复工程历史。压缩包内的 `wechat-files-sha256.json` 提供逐文件校验。
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check-only", action="store_true")
    parser.add_argument("--output", type=Path, default=root.parent / "animal-catcher-v0263-wechat-final.zip")
    args = parser.parse_args()
    if args.check_only:
        files, _, count = inspect("README.md")
        result = {"tests": count, "distributionFiles": len(files)}
    else:
        result = release["package"](args.output.resolve(), "README.md", report_dir=reports,
                                    inspect_release=inspect, introduction=intro)
    print(json.dumps(result, ensure_ascii=False, indent=2))
