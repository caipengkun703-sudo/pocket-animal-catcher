"""Check the current gameplay, UI and preview evidence before packaging the release."""
import argparse
import json
import re
import runpy
from pathlib import Path

archive = runpy.run_path(str(Path(__file__).with_name("package-operations-release.py")))
root, require, read = archive["ROOT"], archive["require"], archive["data"]
reports = root / "docs/v0262.1/diagonal"


def passing_tests(name):
    log = (reports / name).read_text("utf-8-sig")
    counts = dict(re.findall(r"(?m)^(?:ℹ |# )?(tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$", log))
    require(counts["tests"] == counts["pass"] and all(counts[k] == "0" for k in ("fail", "cancelled", "skipped", "todo")),
            f"自动化未完整通过 {name}")
    return int(counts["pass"])


def inspect(acceptance):
    sizes, files, variants = archive["inspect_builds"](reports)
    content = read(reports / "levels-and-difficulty.json")
    replay = read(reports / "campaign-replay.json")
    audit = read(reports / "visibility-audit.json")
    totals = content["totals"]
    require(totals["invalidNewPresets"] == 0 and totals["proofsVerified"] == totals["independentlySolved"] == 100,
            "预设几何或五槽通关证明未通过")
    require(audit["games"] == 10000 and audit["policy"] == "visible-diagonal-v1" and not audit["violations"]
            and audit["totals"]["becameHorizontal"] > 0, "缺少最终规则的持续模拟")
    fingerprints = {}
    for level, dual, trial, built in zip(content["rows"], replay["rows"], audit["levels"], sizes["levels"], strict=True):
        key = level["levelId"]
        require(key not in fingerprints and key == dual["levelId"] == trial["levelId"] == built["levelId"], "关卡映射不符")
        fp = level["newFingerprint"]
        require(fp == dual["fingerprint"] == trial["fingerprint"] == built["fingerprint"], f"版本不符 {key}")
        require(dual["win"] and dual["slots"] == 5 and dual["rescues"] == dual["tools"] == dual["duplicatePixels"] == 0
                and dual["verifiedCaptureEvents"] == dual["pixels"] > 0 and level["protocol"] and level["independentSolve"]["verified"]
                and trial["simulations"] == 100, f"回归记录不完整 {key}")
        fingerprints[key] = fp
    require(len(fingerprints) == 100, "关数不符")
    for platform in ("web", "wechat"):
        for kind in ("static", "dynamic"):
            folder = reports / "gameplay" / (platform+"-"+kind)
            trace = read(folder / "report.json")
            require(trace["passed"] and not trace["errors"] and fingerprints[trace["levelId"]] == trace["fingerprint"]
                    and trace["start"] < trace["flat"] < trace["joint"], "缺少实际斜向→横向→双选操作")
            if platform == "wechat":
                require(trace["binary"]["sha256"] == variants[0]["game.js"], "操作与当前微信构建不符")
            else:
                path = archive["relative_file"](root / "player-dist", trace["binary"]["file"])
                require(archive["sha"](path) == trace["binary"]["sha256"], "网页证据与当前构建不符")
            for name in ("01-diagonal", "02-horizontal", "03-joint-pick"):
                require((folder / (name+".png")).is_file(), "缺少实拍截图")
    black_bear = read(reports / "black-bear/report.json")
    require(black_bear["passed"] and black_bear["fingerprint"] == fingerprints[black_bear["levelId"]]
            and black_bear["binary"]["sha256"] == variants[0]["game.js"], "缺少第005关指定输入复测")
    for scene, variant in (("wechat/tools", 0), ("wechat-development/rescue", 1)):
        evidence = read(reports / "comparison" / (scene+"-record.json"))
        require(evidence["passed"] and not evidence["errors"] and evidence["binary"]["sha256"] == variants[variant]["game.js"],
                "道具或救援验证过期")
        for movie in evidence["movies"]:
            file = reports / "comparison" / Path(scene).parent / (movie["name"]+".mp4")
            require(archive["sha"](file) == movie["sha256"], "录像散列不符")
    dialog = read(reports / "dialogs/after-wechat.json")
    require(len(dialog["cases"]) >= 3, "缺少多尺寸弹窗测量")
    for case in dialog["cases"]:
        require(not case["errors"] and case["binary"]["sha256"] == variants[0]["game.js"], "弹窗与当前微信构建不符")
        card = case["geometry"]["card"]
        for pos, length, dimension in (("x", "w", "width"), ("y", "h", "height")):
            require(abs(card[pos]+card[length]/2-case["size"][dimension]/2) < 1, "弹窗中心偏离")
        a, b = case["geometry"]["buttons"]
        require(abs(a["w"]-b["w"]) < 1 and abs(a["h"]-b["h"]) < 1 and
                abs((a["x"]+b["x"]+b["w"])/2-case["size"]["width"]/2) < 1, "按钮组尺寸或位置异常")
    paid = dialog["paid"]
    require(not paid["errors"] and paid["settlement"]["energy"] == -1
            and paid["binary"]["sha256"] == variants[0]["game.js"], "收费关退出结算证据不符")
    web_dialogs = read(reports / "dialogs/web.json")
    require(web_dialogs["passed"] and not web_dialogs["errors"] and len(web_dialogs["cases"]) >= 5
            and all(item["aligned"] for item in web_dialogs["cases"])
            and web_dialogs["restore"]["playerEqual"] and web_dialogs["publication"]["cancelPreservedPublishedDirectory"],
            "网页确认窗布局或取消语义不符")
    require(read(reports / "dialogs/save-regression/browser.json")["passed"], "缺少存档恢复验证")
    editor = read(reports / "editor/report.json")
    require(not editor["errors"] and editor["sourceFingerprint"] == fingerprints[editor["levelId"]]
            and editor["policy"] == "visible-diagonal-v1", "编辑器验收与发布内容不符")
    audio = read(reports / "audio/player-playback.json")
    require(audio["gameJsSha256"] == variants[0]["game.js"] and not audio["pageErrors"]
            and audio["foregroundMusicResumed"], "音频回归与本包不符")
    require(read(reports / "web-regression/report.json")["passed"], "网页或编辑器回归失败")
    count = passing_tests("tests.log")
    require(count >= passing_tests("baseline-tests.log") >= 1072 and passing_tests("backend-tests.log") > 0,
            "已有自动化回归未完整执行")
    require("39 protected files match" in (reports / "protected.log").read_text("utf-8-sig"), "缺少保护文件校验")
    require((reports / acceptance).is_file(), "缺少本次验收报告")
    return files, variants, count


def intro(acceptance, count, branch, head):
    return f"""# 动物捕捉器 V0.26.2.1

微信开发者工具导入 `wechat-dist/`。使用隔离存档检查测试广告与救援时导入 `wechat-dist-test/`。两份官方预览码在 `preview/` 和 `preview-test/`。本机正式构建目录为 `{root / 'wechat-minigame/dist'}`。

[斜向绑定、退出确认和真机验收进度](project/docs/v0262.1/diagonal/{acceptance}) · [百关难度复核](project/docs/v0262.1/diagonal/关卡及难度复核.md) · [弹窗实测](project/docs/v0262.1/diagonal/dialogs/)

完整研发工程在 `project/`。本次根工程自动化通过 {count} 项。可运行 `git clone -b {branch} git-history/project.bundle working-copy` 恢复交付提交 `{head}` 及其历史。
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check-only", action="store_true")
    parser.add_argument("--output", type=Path, default=root.parent / "diagonal-release/animal-catcher-v0262.1-wechat-final.zip")
    options = parser.parse_args()
    if options.check_only:
        files, _, count = inspect("README.md")
        print(json.dumps({"levels": 100, "games": 10000, "distributionFiles": len(files), "tests": count}))
    else:
        result = archive["package"](options.output.resolve(), "README.md", report_dir=reports, inspect_release=inspect, introduction=intro)
        print(json.dumps(result, ensure_ascii=False, indent=2))
