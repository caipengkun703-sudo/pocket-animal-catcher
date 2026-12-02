"""Verify and archive the V0.26.2.1 WeChat bond fix and its evidence."""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import re
import runpy

# Reuse the previous release's verified two-package, Git bundle and atomic ZIP writer.
archive = runpy.run_path(str(Path(__file__).with_name("package-operations-release.py")))
ROOT = archive["ROOT"]
REPORT = ROOT / "docs/v0262.1"
DEFAULT_OUTPUT = ROOT.parent / "animal-catcher-v0262.1-wechat-final.zip"
data, require, sha = (archive[name] for name in ("data", "require", "sha"))


def report(name):
    return data(REPORT / name)


def check_levels(sizes):
    old, new = report("static-baseline.json"), report("static-final.json")
    diff, replay = report("queue-diff.json"), report("campaign-replay.json")["rows"]
    levels = sizes["levels"]
    order = [level["levelId"] for level in levels]
    require(len(set(order)) == len(order) == 100 and not old["violations"] and not new["violations"]
            and not diff["changedLevels"], "百关数量、静态绑定或队列变更记录不符")
    for group in (old["rows"], new["rows"], diff["rows"], replay):
        require([r["levelId"] for r in group] == order, "专项记录与正式关卡顺序不一致")
    pairs = 0
    for n, (level, before, after, q, run) in enumerate(zip(levels, old["rows"], new["rows"], diff["rows"], replay), 1):
        tag = level["levelId"]
        require(all(g["order"] == n and g["animalId"] == level["animalId"] for g in (level,before,after,q,run)),
                f"动物或关卡编号不一致 {tag}")
        require(before["fingerprint"] == after["fingerprint"] == q["fingerprintBefore"] ==
                q["fingerprintAfter"] == run["fingerprint"] == level["fingerprint"], f"关卡指纹不一致 {tag}")
        require(before["queueSha256"] == after["queueSha256"] == q["queueBeforeSha256"] == q["queueAfterSha256"]
                and len(q["before"]) == 4 and q["before"] == q["after"], f"队列不一致 {tag}")
        src = q["before"]
        ids = [ball for lane in src for ball in lane]
        require(len(ids) == len(set(ids)) == run["balls"] and before["staticPairs"] == after["staticPairs"],
                f"ID 或绑定对象被更改 {tag}")
        seen = set()
        for pair in after["staticPairs"]:
            a, b = pair["a"], pair["b"]
            require(a["id"] == b["mate"] and b["id"] == a["mate"] and a["id"] != b["id"]
                    and a["col"] != b["col"] and 0 < pair["simultaneousProofStep"] <= run["steps"],
                    f"绑定缺少合法联合选取步骤 {tag}")
            for end in (a,b):
                col, row, ball = end["col"], end["row"], end["id"]
                require(1 <= col <= 4 and 1 <= row <= len(src[col-1]) and src[col-1][row-1] == ball and ball not in seen,
                        f"球 {ball} 的位置记录无效或重复 {tag}")
                seen.add(ball)
            pairs += 1
        require(before["won"] and after["won"] and run["win"] and run["protocol"] and run["capacityConserved"]
                and run["tools"] == run["rescues"] == run["duplicatePixels"] == 0 and run["slots"] == 5
                and run["verifiedCaptureEvents"] == run["pixels"] > 0, f"五槽无道具回放不符 {tag}")
    require(pairs == old["pairs"] == new["pairs"], "绑定总数与逐项记录不符")
    return levels


def check_simulations(levels):
    sim = report("simulation.json")
    summaries = {}
    seeds = defaultdict(set)
    for line in (REPORT / "simulation-games.ndjson").read_text("utf8").splitlines():
        item = json.loads(line)
        key, seed = item["levelId"], item["seed"]
        require(seed not in seeds[key] and item["status"] in ("win", "lose")
                and re.fullmatch("[0-9a-f]{64}", item["trace"]) and item["turns"] > 0, "模拟流水不完整或重复")
        seeds[key].add(seed)
        sums = summaries.setdefault(key, Counter())
        for field in ("turns", "jointPicks", "dynamicActivations"):
            sums[field] += item[field]
        sums["wins" if item["status"] == "win" else "losses"] += 1
    total = Counter()
    require(set(seeds) == {l["levelId"] for l in levels} and len(sim["levels"]) == len(levels), "模拟覆盖不足百关")
    for level, row in zip(levels, sim["levels"]):
        key = level["levelId"]
        first_seed = 0x261021 + level["order"] * 1009
        require(seeds[key] == set(range(first_seed,first_seed + 100)), f"独立种子记录不完整 {key}")
        sut = summaries[key]
        require(row["levelId"] == key and all(row[k] == sut[k] for k in sim["totals"]), f"逐关汇总差异 {key}")
        total.update(sut)
    require(dict(total) == sim["totals"] and sim["games"] == total["wins"] + total["losses"] == 10000
            and total["dynamicActivations"] > 0 and not sim["violations"], "模拟汇总或绑定校验结果异常")


def check_reproduction(binary):
    phone = report("phone-board.json")
    require(sha(REPORT / "phone-before.png") == phone["sourceSha256"], "原始手机截图校验失败")
    a, b = report("black-bear-original.json"), report("black-bear-fixed.json")
    require(a["levelId"] == b["levelId"] == phone["levelId"] and a["board"] == b["board"] == phone["cells"]
            and a["removed"] == b["removed"] == 74 and a["identicalScreenCells"] == b["identicalScreenCells"] == 676
            and a["screenshotColumn"] == b["screenshotColumn"], "报告中的手机棋盘和绑定取证不一致")
    for pair in b["screenshotColumn"]:
        require(pair["ball"]["col"] != pair["partner"]["col"] and pair["ball"]["mate"] == pair["partner"]["id"],
                "复现场景的伙伴不符")
    for phase, digest in [("before",data(ROOT / "docs/v0262/package-sizes.json")["gameJsSha256"]),("after",binary)]:
        directory = REPORT / "ui" / phase
        rec = data(directory / "record.json")
        require(rec["passed"] and not rec["errors"] and rec["binary"]["sha256"] == digest and rec["levelId"] == phone["levelId"],
                f"微信构建与触控复现记录不符 {phase}")
        require({"005-opening","005-progress","005-resume","005-undo"} <= {i["name"] for i in rec["screens"]},
                f"缺少微信场景图 {phase}")
        for shot in rec["screens"]:
            require(sha(archive["relative_file"](directory,shot["name"]+".png")) == shot["sha256"], "截图校验失败")


def inspect(acceptance):
    sizes, files, variants = archive["inspect_builds"](REPORT)
    levels = check_levels(sizes)
    check_simulations(levels)
    check_reproduction(variants[0]["game.js"])
    text = (REPORT / "tests.log").read_text("utf-8-sig")
    totals = dict(re.findall(r"(?m)^(?:ℹ |# )?(tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$", text))
    require(int(totals.get("pass", 0)) > 1027 and totals["pass"] == totals["tests"] and
            all(totals.get(k) == "0" for k in ("fail","cancelled","skipped","todo")), "基线与新专项未全部通过")
    docs = archive["relative_file"](REPORT, acceptance).read_text("utf-8-sig")
    require("19" in docs and "真机" in docs, "验收表缺少本次真机项目状态")
    return files, variants, int(totals["pass"])


def introduction(acceptance, count, branch, head):
    return f"""# 动物捕捉器 V0.26.2.1 微信小游戏

微信开发者工具选择「小游戏 → 导入」。正式工程位于 `wechat-dist`，隔离的运营测试工程位于 `wechat-dist-test`。本机正式构建目录为 `{ROOT / 'wechat-minigame/dist'}`。预览二维码和微信回执分别在 `preview/`、`preview-test/`。

本次全量自动化 {count} 项通过。专项材料包括[19 项结果及真机验收状态](project/docs/v0262.1/{acceptance})、[原手机问题截图](project/docs/v0262.1/phone-before.png)、[当前模拟器运行取证](project/docs/v0262.1/ui/)、[逐关队列对照](project/docs/v0262.1/queue-diff.json)、[百关重放](project/docs/v0262.1/campaign-replay.json)和[万局模拟汇总](project/docs/v0262.1/simulation.json)。

开发工程位于 `project/`。可运行 `git clone -b {branch} git-history/project.bundle working-copy` 恢复完整 Git 历史，交付提交为 `{head}`。
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check-only",action="store_true")
    parser.add_argument("--output",type=Path,default=DEFAULT_OUTPUT)
    parser.add_argument("--acceptance",default="README.md")
    args = parser.parse_args()
    if args.check_only:
        files, variants, count = inspect(args.acceptance)
        result = {"levels":100,"simulations":10000,"tests":count,"distributionFiles":len(files),
                  "gameJsSha256":[v["game.js"] for v in variants]}
    else:
        result = archive["package"](args.output.resolve(),args.acceptance,report_dir=REPORT,
                                    inspect_release=inspect,introduction=introduction)
    print(json.dumps(result,indent=2,ensure_ascii=False))
