"""Package the V0.26.3.1 stamina and physical slot-capacity update."""
from pathlib import Path
import json
import runpy
import sys

archive = runpy.run_path(str(Path(__file__).with_name("package-operations-release.py")))
root, require, read = archive["ROOT"], archive["require"], archive["data"]
reports = root / "docs/v0263.1/ios-energy"


def inspect(acceptance):
    sizes, files, variants = archive["inspect_builds"](reports)
    replay = read(reports / "campaign-replay.json")
    require(replay == read(root / "docs/v0263.1/supplement/campaign-replay.json"), "100-level replay mismatch")
    require(len(read(reports / "hundred-timelines.json")["rows"]) == 100, "Missing timeline evidence")
    cases = read(reports / "browser/results.json")["cases"]
    require({(r["platform"], r["capacity"]) for r in cases} ==
            {(p, n) for p in ["web", "wechat"] for n in [5, 6]}, "Missing full-slot touch case")
    for row in cases:
        require(row["blockedTaps"] >= 2 and not row["queued"] and row["freshTapAccepted"], "Input gate")
        if row["platform"] == "wechat":
            require(row["binary"]["sha256"] == sizes["gameJsSha256"], "Touch evidence from different build")
    web = root / "player-dist"
    require(read(reports / "brand-and-assets.json")["webEntrySha256"] == archive["sha"](web / "index.html"), "Web build mismatch")
    for platform, digest in (("web", archive["sha"](web / "index.html")), ("wechat", sizes["gameJsSha256"])):
        evidence = read(reports / f"ui/after/{platform}-390.json")
        require(evidence["passed"] and evidence["binary"]["sha256"] == digest and
                [item["charge"] for item in evidence["settlements"]] == [-1, -1],
                f"Missing sixth-level failure evidence for {platform}")
    for p in web.rglob("*"):
        if p.is_file():
            files["player-web/" + p.relative_to(web).as_posix()] = p
    counts = {}
    for line in (reports / "tests.log").read_text("utf-8-sig").splitlines():
        parts = line.lstrip("ℹ# ").split()
        if len(parts) == 2 and parts[1].isdigit():
            counts[parts[0]] = int(parts[1])
    require(counts["tests"] == counts["pass"] >= 1110 and all(counts[k] == 0 for k in
            ("fail", "skipped", "cancelled", "todo")), "Incomplete regression run")
    return files, variants, counts["pass"]


def intro(acceptance, count, branch, head):
    return f"""# 口袋动物捕捉 V0.26.3.1

本次修复最终失败结算，保留 10 分钟体力恢复与满槽输入控制。微信开发者工具导入 `wechat-dist/`，真机扫码使用 `preview/`，静态网页版位于 `player-web/`。

[验证记录与真机待验项](project/docs/v0263.1/ios-energy/{acceptance})。根工程 {count} 项通过。当前提交 `{head}`。
"""


if __name__ == "__main__":
    output = Path(sys.argv[1]).resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    print(json.dumps(archive["package"](output, "README.md", report_dir=reports,
                     inspect_release=inspect, introduction=intro), indent=2))
