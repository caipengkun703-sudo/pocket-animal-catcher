"""Package the matching player builds, UI evidence and complete development project."""
import argparse
import json
import re
import runpy
from pathlib import Path

archive = runpy.run_path(str(Path(__file__).with_name("package-operations-release.py")))
root, require, read = archive["ROOT"], archive["require"], archive["data"]
reports = root / "docs/v0263.1/supplement"


def test_count(name):
    log = (reports / name).read_text("utf-8-sig")
    counts = dict(re.findall(r"(?m)^(?:ℹ |# )?(tests|pass|fail|skipped|todo|cancelled) (\d+)\s*$", log))
    require(counts["pass"] == counts["tests"] and int(counts["pass"]) > 0 and
            all(counts[key] == "0" for key in ("fail", "skipped", "todo", "cancelled")), name)
    return int(counts["pass"])


def inspect(acceptance):
    current, files, variants = archive["inspect_builds"](reports)
    web = root / "player-dist"
    stamp = variants[0]["game.js"]
    count = test_count("tests.log")
    require(count >= 1104 and test_count("wechat-tests.log") >= 91 and test_count("migration-tests.log") >= 72,
            "Incomplete test evidence")
    require((reports / acceptance).is_file(), "Missing acceptance report")
    require("39 protected files match" in (reports / "protected.log").read_text("utf-8-sig"), "Protected files")

    original = read(root / "docs/v0263/final/campaign-replay.json")
    replay = read(reports / "campaign-replay.json")
    require(len(current["levels"]) == 100 and replay == original, "Campaign identity or replay changed")
    audit = read(reports / "visibility-audit.json")
    require(audit["games"] == 10000 and not audit["violations"] and audit["policy"] == "visible-diagonal-v1",
            "Diagonal activation rules")
    for level, record in zip(current["levels"], replay["rows"], strict=True):
        require(level["levelId"] == record["levelId"] and level["animalId"] == record["animalId"]
                and level["fingerprint"] == record["fingerprint"] and record["protocol"] and record["win"]
                and record["slots"] == 5 and record["tools"] == record["rescues"] == 0, record["levelId"])
    for number in (1, 6, 10, 25, 50, 75, 100):
        actual = read(reports / f"play/{number:03}/report.json")
        require(actual["passed"] and actual["binary"]["sha256"] == stamp, f"Touch run {number}")
    ui = reports / "ui"
    index = read(ui / "index.json")
    sizes = {(p, w) for p in ("web", "wechat") for w in (320, 390, 430)}
    require(index["status"] == "passed" and index["rawScreenshots"] == 36 and
            {(r["platform"], r["size"]["width"]) for r in index["cases"]} == sizes,
            "Missing before/after layout or interaction evidence")
    web_hash = archive["sha"](web / "index.html")
    for case in index["cases"]:
        require(case["headerEqual"] and case["gapBelowHero"] > 0, "Home layout")
        for stage in ("before", "after"):
            record = ui / case[stage]
            actual = read(record)
            require(actual["passed"] and not actual["errors"] and len(actual["images"]) == 3, record)
            for image in actual["images"]:
                require(archive["sha"](record.parent / image["name"]) == image["sha256"], image["name"])
            if stage == "after":
                expected = stamp if actual["platform"] == "wechat" else web_hash
                require(actual["binary"]["sha256"] == expected, "Screenshots from different build")
                for settlement in actual["settlements"]:
                    require(settlement["count"] == 1 and settlement["charge"] == -1,
                            "Unexpected final failure settlement")
    require(len(index["sideBySide"]) == 4, "Missing screenshot comparisons")
    for image in index["sideBySide"]:
        require(archive["sha"](ui / image["file"]) == image["sha256"], image["file"])
    web_actions = read(reports / "web-interactions/profile.json")
    require(web_actions["passed"] and web_actions["shellSha256"] == web_hash, "Web interactions")
    require(read(reports / "audio/player-playback.json")["gameJsSha256"] == stamp, "Audio verification build")
    assets = read(reports / "brand-and-assets.json")
    require(assets["passed"] and assets["gameJsSha256"] == stamp and
            assets["webEntrySha256"] == archive["sha"](web / "index.html") and
            len(assets["sameAssets"]) == 218, "Production brand and resource verification")
    for path in web.rglob("*"):
        if path.is_file():
            files["player-web/" + path.relative_to(web).as_posix()] = path
    return files, variants, count


def introduction(acceptance, count, branch, head):
    return f"""# 口袋动物捕捉 V0.26.3.1

微信开发者工具导入 `wechat-dist/`。本机为 `{root / 'wechat-minigame/dist'}`。微信扫一扫使用 `preview/` 下的正式预览码，测试广告使用独立目录 `wechat-dist-test/`。网页版静态目录为 `player-web/`，可用静态 HTTP 服务打开。

[首页与失败弹窗补充验收](project/docs/v0263.1/supplement/{acceptance})。根工程测试通过 {count} 项。

研发项目在 `project/`；`git clone -b {branch} git-history/project.bundle working-copy` 可恢复本次提交 `{head}` 和历史。正式包的公众平台登记名由策划管理。
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=root.parent / "v0263.1-delivery" / "animal-catcher-v0263.1-wechat-final.zip")
    parser.add_argument("--check-only", action="store_true")
    args = parser.parse_args()
    if args.check_only:
        contents, _, count = inspect("README.md")
        result = {"tests": count, "files": len(contents)}
    else:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        result = archive["package"](args.output.resolve(), "README.md", report_dir=reports,
                                    inspect_release=inspect, introduction=introduction)
    print(json.dumps(result, ensure_ascii=False, indent=2))
