"""Assemble the committed V0.26.1 project and the locally verified WeChat build."""
import argparse
import hashlib
import json
import os
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MINIGAME = ROOT / "wechat-minigame"
DIST = MINIGAME / "dist"
REPORT = ROOT / "docs/v0261"
PREVIEW = MINIGAME / "preview-local"
DEFAULT_OUTPUT = ROOT.parent / "animal-catcher-v0261-wechat-final.zip"
ALREADY_COMPRESSED = {".png", ".jpg", ".jpeg", ".webp", ".mp3", ".zip", ".bundle"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def read_json(path):
    return json.loads(path.read_bytes())


def sha(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def clean_head():
    require(not git("status", "--porcelain", "--untracked-files=normal"),
            "请先提交工作区中的全部发行变更，再执行归档。")
    return git("rev-parse", "HEAD").decode().strip()


def node_json(*args):
    return json.loads(subprocess.check_output(["node", *args], cwd=ROOT))


def verify_inputs():
    # Both shared validators only read their inputs when invoked this way.
    sizes = node_json("wechat-minigame/verify-build.mjs")
    require(sizes == read_json(REPORT / "package-sizes.json"), "包体报告与当前构建不符")
    require(sizes["files"] == 215 and sizes["gallery"]["files"] == 200, "微信资源数目不完整")
    appid = read_json(DIST / "project.config.json").get("appid", "")
    require(re.fullmatch(r"wx[0-9a-f]{16}", appid), "微信工程缺少有效的本机 AppID")
    require(appid == (MINIGAME / "appid.local.txt").read_text(encoding="utf-8-sig").strip(),
            "构建目录与本地提供的 AppID 不一致")
    receipt = node_json("--input-type=module", "--eval",
                        "import {verifyCandidateReceipt} from './wechat-minigame/verify-preview.mjs';"
                        "console.log(JSON.stringify(await verifyCandidateReceipt(process.argv[1])));",
                        str(PREVIEW / "preview-info.json"))
    require(receipt == read_json(REPORT / "preview-sizes.json"), "微信官方回执与验收记录不一致")
    qr = Path((PREVIEW / "latest.txt").read_text(encoding="utf-8-sig").strip()).resolve()
    require(qr.parent == PREVIEW.resolve() and qr.name in
            ("animal-catcher-preview.jpg", "animal-catcher-preview.png"),
            "当前二维码路径与预览工具记录不符")
    header = qr.read_bytes()[:8]
    require(header.startswith(b"\xff\xd8\xff") if qr.suffix == ".jpg"
            else header == b"\x89PNG\r\n\x1a\n", "微信预览二维码文件格式不正确")
    binary = sizes["gameJsSha256"]
    browser = read_json(REPORT / "browser/results.json")
    lessons = read_json(REPORT / "tutorial/record.json")
    require(browser["passed"] and browser["scriptSha256"] == binary and
            lessons["accepted"] and lessons["gameJsSha256"] == binary,
            "浏览器或教学验收记录与归档 game.js 不匹配")
    campaign = read_json(REPORT / "campaign-replay.json")
    levels = sizes["levels"]
    require(len(campaign["rows"]) == len(levels) == 100, "百关回放或构建记录不完整")
    for index, (played, level) in enumerate(zip(campaign["rows"], levels), start=1):
        require(index == level["order"] and all(played[key] == value for key, value in level.items())
                and played["win"] and played["protocol"] and played["capacityConserved"]
                and (played["slots"], played["tools"], played["rescues"]) == (5, 0, 0),
                f"第 {index} 关回放、指纹或规则不匹配")
    return sizes, qr


def write_file(archive, path, arcname):
    compression = zipfile.ZIP_STORED if path.suffix.lower() in ALREADY_COMPRESSED else zipfile.ZIP_DEFLATED
    archive.write(path, arcname, compress_type=compression)


def package(output, acceptance):
    head = clean_head()
    branch = git("branch", "--show-current").decode().strip()
    require(branch, "Git 工作区须处于发行分支上")
    tracked = [item.decode("utf8") for item in git("ls-files", "-z").split(b"\0") if item]
    for name in tracked:
        parts = Path(name).parts
        require(not set(parts) & {"node_modules", "__pycache__", ".git", "preview-local"} and
                Path(name).name not in {"appid.local.txt", "project.private.config.json", ".env"} and
                not name.startswith("wechat-minigame/dist/"),
                f"研发跟踪清单意外包含本机或生成文件 {name}")
    require(acceptance in tracked and acceptance.startswith("docs/v0261/"),
            f"缺少已提交的 26 项验收记录 {acceptance}")
    require("wechat-minigame/package-release.py" in tracked, "打包脚本尚未提交")
    require(not output.is_relative_to(ROOT) and not output.exists(), "请选择工程之外尚未存在的 ZIP 路径")
    sizes, qr = verify_inputs()
    files = sorted(p for p in DIST.rglob("*") if p.is_file() and
                   p.relative_to(DIST).as_posix() != "project.private.config.json")
    require(len(files) == sizes["files"], "导入目录在校验后发生改变")
    player_hashes = {"wechat-dist/" + p.relative_to(DIST).as_posix(): sha(p) for p in files}
    require(player_hashes["wechat-dist/game.js"] == sizes["gameJsSha256"], "game.js 在验收后发生改变")
    intro = f"""# 动物捕捉器 V0.26.1 微信小游戏

解压后，在微信开发者工具选择「小游戏 → 导入项目」，打开本包的 `wechat-dist` 目录。
工程已使用本地提供的正式 AppID。手机预览使用 [微信预览码](preview/{qr.name})。
微信预览码有时效，过期后可由有权限的开发者重新预览。

- [26 项验收及待验证事项](project/{acceptance})
- [微信小游戏开发与重新构建说明](project/wechat-minigame/README.md)
- [百关逐步重放](project/docs/v0261/campaign-replay.json)
- [浏览器实际操作](project/docs/v0261/browser/README.md) 与 [五课教学验收](project/docs/v0261/tutorial/README.md)
- [官方预览回执](preview/preview-info.json) 与 [包体报告](project/docs/v0261/package-sizes.json)
- [微信导入目录 SHA-256 清单](wechat-dist-sha256.json)
- [Git 提交记录](git-history/log.txt)

手机扫码、扬声器和屏幕适配结果请以本次验收记录中的真机栏目为准。
本地二维码及导入目录供本次交付使用。研发源文件在 `project/`。
可运行 `git clone -b {branch} git-history/project.bundle working-copy` 恢复至提交 `{head}`。
"""
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent, prefix=".v0261-release-") as tmp:
        tmp = Path(tmp)
        bundle = tmp / "project.bundle"
        git("bundle", "create", str(bundle), f"refs/heads/{branch}")
        git("bundle", "verify", str(bundle))
        require(git("bundle", "list-heads", str(bundle)).decode().split()[0] == head,
                "Git 历史包未指向发行提交")
        staged = tmp / "release.zip"
        with zipfile.ZipFile(staged, "x", zipfile.ZIP_DEFLATED, compresslevel=5) as archive:
            for name in tracked:
                write_file(archive, ROOT / name, "project/" + name)
            for p in files:
                write_file(archive, p, "wechat-dist/" + p.relative_to(DIST).as_posix())
            write_file(archive, qr, "preview/" + qr.name)
            write_file(archive, PREVIEW / "preview-info.json", "preview/preview-info.json")
            write_file(archive, bundle, "git-history/project.bundle")
            archive.writestr("README.md", intro)
            archive.writestr("git-history/log.txt", git("log", "--date=iso-strict",
                                                        "--format=%H %ad %s", head))
            archive.writestr("wechat-dist-sha256.json", json.dumps(player_hashes, indent=2) + "\n")
        with zipfile.ZipFile(staged) as archive:
            require(archive.testzip() is None, "ZIP CRC 校验失败")
            names = archive.namelist()
            require(len(set(names)) == len(names), "ZIP 中出现重复条目")
            require(sum(n.startswith("project/") for n in names) == len(tracked), "已提交源码归档不完整")
            require({n for n in names if n.startswith("wechat-dist/")} == player_hashes.keys(),
                    "微信导入目录中文件缺失或意外增加")
            for name, digest in player_hashes.items():
                require(hashlib.sha256(archive.read(name)).hexdigest() == digest,
                        f"ZIP 内微信文件校验失败 {name}")
        require(clean_head() == head, "研发工程在归档期间发生变化")
        digest = sha(staged)
        # Exclusive publication prevents a concurrent packer from overwriting an existing delivery.
        os.link(staged, output)
    return {"archive": str(output), "bytes": output.stat().st_size, "sha256": digest,
            "crc32": "all members passed", "members": len(names), "commit": head,
            "gameJsSha256": sizes["gameJsSha256"], "wechatFiles": len(files)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--acceptance", default="docs/v0261/README.md",
                        help="仓库内已提交的 26 项验收记录")
    args = parser.parse_args()
    print(json.dumps(package(args.output.resolve(), args.acceptance), ensure_ascii=False, indent=2))
