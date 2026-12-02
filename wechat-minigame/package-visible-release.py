"""Verify the current visibility-policy evidence before writing the V0.26.2.1 delivery."""
import json
import re
import runpy
from pathlib import Path

archive = runpy.run_path(str(Path(__file__).with_name("package-operations-release.py")))
root, require, read = archive["ROOT"], archive["require"], archive["data"]
reports = root / "docs/v0262.1/visibility"


def inspect(acceptance):
    sizes, files, variants = archive["inspect_builds"](reports)
    content = read(reports / "levels-and-difficulty.json")
    replay = read(reports / "campaign-replay.json")
    simulations = read(reports / "visibility-audit.json")
    require(len(content["rows"]) == len(replay["rows"]) == len(simulations["levels"]) == 100, "关数不符")
    for level, dual, trial, built in zip(content["rows"], replay["rows"], simulations["levels"], sizes["levels"]):
        require(level["levelId"] == dual["levelId"] == trial["levelId"] == built["levelId"], "关卡顺序不符")
        require(level["newFingerprint"] == dual["fingerprint"] == trial["fingerprint"] == built["fingerprint"], "关卡指纹不符")
        require(level["protocol"] and level["independentSolve"]["verified"] and dual["win"]
                and dual["duplicatePixels"] == 0 and trial["simulations"] == 100, "验证不完整")
    require(content["totals"]["maximumPresetDistance"] <= 3 and content["totals"]["proofsVerified"] == 100,
            "队列距离或重放不符")
    require(simulations["games"] == 10000 and not simulations["violations"], "挑战模拟不完整")
    history = read(reports / "clients/historical/wechat/record.json")
    wx = read(reports / "clients/visible/wechat/record.json")
    require(history["passed"] and wx["passed"] and wx["binary"]["sha256"] == variants[0]["game.js"], "现场与构建不同")
    for platform in ("web", "preview", "wechat"):
        trace = read(reports / ("clients/visible/"+platform+"/record.json"))
        steps = [(s["turn"],s["confirmed"]) for s in trace["steps"]]
        require(trace["passed"] and not trace["errors"] and trace["levelFingerprint"] == content["rows"][4]["newFingerprint"]
                and ((10,74),(11,84)) in zip(steps,steps[1:]), "黑熊现场不符")
    for name,variant in (("comparison/wechat/tools-record.json",0),("comparison/wechat-development/rescue-record.json",1)):
        evidence = read(reports / name)
        require(evidence["passed"] and not evidence["errors"] and evidence["binary"]["sha256"] == variants[variant]["game.js"], "录像与发包不符")
        for movie in evidence["movies"]:
            require(archive["sha"]((reports/name).parent/(movie["name"]+".mp4")) == movie["sha256"], "操作录像校验失败")
    audio=read(reports/"audio/player-playback.json")
    require(audio["gameJsSha256"]==variants[0]["game.js"] and not audio["pageErrors"] and audio["foregroundMusicResumed"],"音频记录与正式包不符")
    cases = (reports / "tests.log").read_text("utf-8-sig")
    totals = dict(re.findall(r"(?m)^(?:ℹ |# )?(tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$", cases))
    require(int(totals["tests"]) >= 1049 and totals["tests"] == totals["pass"]
            and all(totals.get(k) == "0" for k in ("fail","skipped","cancelled","todo")), "全量用例未通过")
    require("39 protected files match" in (reports / "protected.log").read_text("utf-8-sig"), "保护文件复验缺失")
    require((reports / acceptance).is_file(), "缺少本版验收报告")
    return files, variants, int(totals["tests"])


def intro(acceptance, count, branch, head):
    return f"""# 动物捕捉器 V0.26.2.1 · 可视绑定修复

微信开发者工具的「小游戏 → 导入」选择 `wechat-dist/`。`wechat-dist-test/` 为隔离的模拟广告测试包。两个构建的官方预览二维码分别在 `preview/`、`preview-test/`。本机正式构建目录为 `{root / 'wechat-minigame/dist'}`。

[本次验收结果与真机进度](project/docs/v0262.1/visibility/{acceptance}) · [百关及难度复核](project/docs/v0262.1/visibility/关卡及难度复核.md)。旧版截图、证明和测试记录仍保留在各自的历史目录。

完整工程位于 `project/`。本次根工程自动化通过 {count} 项。可运行 `git clone -b {branch} git-history/project.bundle working-copy` 恢复交付提交 `{head}` 及其历史。
"""


if __name__ == "__main__":
    import argparse
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check-only",action="store_true")
    p.add_argument("--output",type=Path,default=root.parent / "visibility-release/animal-catcher-v0262.1-wechat-final.zip")
    opts = p.parse_args()
    if opts.check_only:
        files, _, count = inspect("README.md")
        print(json.dumps({"levels":100,"games":10000,"distributionFiles":len(files),"tests":count}))
    else:
        print(json.dumps(archive["package"](opts.output.resolve(),"README.md",report_dir=reports,
              inspect_release=inspect,introduction=intro),ensure_ascii=False,indent=2))
