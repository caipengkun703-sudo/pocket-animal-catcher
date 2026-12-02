"""Assemble the committed V0.26.1.1 project and the locally verified WeChat build."""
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
REPORT = ROOT / "docs/v0261.1"
PREVIEW = MINIGAME / "preview-local"
DEFAULT_OUTPUT = ROOT.parent / "animal-catcher-v0261.1-wechat-final.zip"
ALREADY_COMPRESSED = {".png", ".jpg", ".jpeg", ".webp", ".mp3", ".mp4", ".zip", ".bundle"}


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


SCENES = {"home", "levels", "initial", "capture", "bond", "win", "lose", "settings"}


def png_dimensions(path):
    with path.open("rb") as stream:
        header = stream.read(24)
    require(header.startswith(b"\x89PNG\r\n\x1a\n") and header[12:16] == b"IHDR",
            f"截图未保存为可识别的 PNG {path}")
    return tuple(int.from_bytes(header[i:i + 4], "big") for i in (16, 20))


def verify_evidence(binary):
    compare = REPORT / "comparison"
    web = read_json(compare / "web/record.json")
    native = read_json(compare / "wechat/record.json")
    require(native["digest"] == binary and native["passed"] and not native["errors"]
            and native["upgradeTutorialKeyIgnored"], "微信端截图记录与当前版本不匹配")
    require(web["passed"] and not web["issues"], "网页参考操作尚未通过")
    require({item["name"] for item in web["shots"]} == set(native["shots"]) == SCENES,
            "八个网页和微信对比场景不完整")
    shape = (web["viewport"]["width"], web["viewport"]["height"])
    require(shape == (native["crop"]["width"], native["crop"]["height"]), "截图逻辑分辨率不同")
    for scene in SCENES:
        for platform in ("web", "wechat"):
            require(png_dimensions(compare / platform / (scene + ".png")) == shape,
                    f"{platform} 的 {scene} 截图与记录尺寸不符")
    motion = read_json(REPORT / "motion/wechat.json")
    require(motion["gameJsSha256"] == binary and not motion["errors"], "录屏版本或运行结果不符")
    require({m["name"] for m in motion["videos"]} == {"wechat-single", "wechat-parallel"},
            "单球或多球录屏缺失")
    for clip in motion["videos"]:
        movie = REPORT / "motion" / (clip["name"] + ".mp4")
        require(sha(movie) == clip["sha256"] and clip["frames"] > 1 and clip["removed"] > 0,
                f"实际录屏与回执不符 {movie.name}")
        if clip["name"] == "wechat-parallel":
            require(clip["peakVisibleParticles"] >= 2 and clip["peakColors"] >= 2,
                    "并发录屏缺少多种颜色同时飞行记录")
    audio = read_json(REPORT / "audio/player-playback.json")
    require(audio["gameJsSha256"] == binary and not audio["pageErrors"] and audio["fullLossAndWin"]
            and audio["foregroundMusicResumed"] and audio["independentSettingsAfterReload"],
            "实际音频播放、开关或版本复验不一致")
    played = set(audio["pathsPlayed"])
    require({"assets/audio/home.mp3", "assets/audio/sfx/click.mp3", "assets/audio/sfx/full.mp3",
             "assets/audio/sfx/fail.mp3", "assets/audio/sfx/win.mp3"} <= played,
            "音频实播记录缺少必需事件")
    decode = read_json(REPORT / "audio/reference-and-decode.json")["repair"]["assets"]
    for cue in decode:
        require(cue["rms"] > 0 and sha(DIST / cue["name"]) == cue["sha256"],
                f"音频解码记录与构建不匹配 {cue['name']}")
    sequence = read_json(REPORT / "motion/hundred-timelines.json")["rows"]
    require([r["stage"] for r in sequence] == list(range(1, 101)) and
            all(r["drawnUnique"] == r["pixels"] > 0 for r in sequence), "逐关飞行事件覆盖不完整")
    logs = (REPORT / "tests.log").read_text(encoding="utf-8-sig")
    count = re.search(r"(?m)^.*?tests (\d+)\s*$", logs)
    passed = re.search(r"(?m)^.*?pass (\d+)\s*$", logs)
    require(count and passed and count[1] == passed[1] and int(count[1]) >= 986
            and re.search(r"(?m)fail 0\s*$", logs) and re.search(r"(?m)skipped 0\s*$", logs),
            "全量自动化测试记录未完成或与基线不符")
    for name in ("wechat-build.log", "web-build.log", "editor-build.log", "protected.log"):
        require((REPORT / name).stat().st_size > 0, f"缺少验收日志 {name}")


def verify_inputs():
    # Both shared validators only read their inputs when invoked this way.
    sizes = node_json("wechat-minigame/verify-build.mjs")
    require(sizes == read_json(REPORT / "package-sizes.json"), "包体报告与当前构建不符")
    native_files = [p for p in DIST.rglob("*") if p.is_file()
                    and p.relative_to(DIST).as_posix() != "project.private.config.json"]
    require(len(native_files) == sizes["files"] and sizes["gallery"]["files"] == 200,
            "本次实际构建、文件清单或 200 张图鉴素材不一致")
    require(all((DIST / path).is_file() and (DIST / path).stat().st_size == count
                for path, count in sizes["audioMedia"].items()), "音频统计与实物不一致")
    verify_evidence(sizes["gameJsSha256"])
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
    require(acceptance in tracked and acceptance.startswith("docs/v0261.1/"),
            f"缺少已提交的 30 项验收记录 {acceptance}")
    evidence = {p.relative_to(ROOT).as_posix() for p in REPORT.rglob("*") if p.is_file()}
    require(evidence <= set(tracked),
            f"有验收资产尚未纳入提交 {sorted(evidence - set(tracked))}")
    require("wechat-minigame/package-release.py" in tracked, "打包脚本尚未提交")
    require(not output.is_relative_to(ROOT) and not output.exists(), "请选择工程之外尚未存在的 ZIP 路径")
    sizes, qr = verify_inputs()
    files = sorted(p for p in DIST.rglob("*") if p.is_file() and
                   p.relative_to(DIST).as_posix() != "project.private.config.json")
    require(len(files) == sizes["files"], "导入目录在校验后发生改变")
    player_hashes = {"wechat-dist/" + p.relative_to(DIST).as_posix(): sha(p) for p in files}
    require(player_hashes["wechat-dist/game.js"] == sizes["gameJsSha256"], "game.js 在验收后发生改变")
    intro = f"""# 动物捕捉器 V0.26.1.1 微信小游戏

解压后，在微信开发者工具选择「小游戏 → 导入项目」，打开本包的 `wechat-dist` 目录。
工程已使用本地提供的正式 AppID。手机预览使用 [微信预览码](preview/{qr.name})。
微信预览码有时效，过期后可由有权限的开发者重新预览。

- [30 项验收及待验证事项](project/{acceptance})
- [微信小游戏开发与重新构建说明](project/wechat-minigame/README.md)
- [百关逐步重放](project/docs/v0261.1/campaign-replay.json)
- [网页与微信画面对比](project/docs/v0261.1/comparison/) 与 [网页组件映射](project/docs/v0261.1/ui-reference/README.md)
- [单球色块飞行录像](project/docs/v0261.1/motion/wechat-single.mp4) 与 [多球并发录像](project/docs/v0261.1/motion/wechat-parallel.mp4)
- [音频修复、资源溯源与真机试听说明](project/docs/v0261.1/audio/README.md)
- [全量自动化测试](project/docs/v0261.1/tests.log) 与 [小游戏构建结果](project/docs/v0261.1/wechat-build.log)
- [官方预览回执](preview/preview-info.json) 与 [包体报告](project/docs/v0261.1/package-sizes.json)
- [微信导入目录 SHA-256 清单](wechat-dist-sha256.json)
- [Git 提交记录](git-history/log.txt)

手机扫码、扬声器和屏幕适配结果请以本次验收记录中的真机栏目为准。
本地二维码及导入目录供本次交付使用。研发源文件在 `project/`。
可运行 `git clone -b {branch} git-history/project.bundle working-copy` 恢复至提交 `{head}`。
"""
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent, prefix=".v0261.1-release-") as tmp:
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
    parser.add_argument("--acceptance", default="docs/v0261.1/README.md",
                        help="仓库内已提交的 30 项验收记录")
    parser.add_argument("--check-only", action="store_true", help="只检查发行产物、回执和试验证据，不创建发行包")
    args = parser.parse_args()
    if args.check_only:
        sizes, qr = verify_inputs()
        print(json.dumps({"gameJsSha256": sizes["gameJsSha256"], "files": sizes["files"],
                          "levels": len(sizes["levels"]), "screens": len(SCENES)*2,
                          "qr": qr.name, "status": "verified"}, indent=2))
        raise SystemExit(0)
    print(json.dumps(package(args.output.resolve(), args.acceptance), ensure_ascii=False, indent=2))
