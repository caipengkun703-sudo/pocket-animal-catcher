"""Recheck and package the two V0.26.2 builds, preview receipts and committed workspace."""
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
GAME = ROOT / "wechat-minigame"
REPORT = ROOT / "docs/v0262"
DEFAULT_OUTPUT = ROOT.parent / "animal-catcher-v0262-wechat-final.zip"
SCENES = {"album", "detail", "first-win", "energy", "inventory", "ad-unavailable", "signin", "milestones", "rescue", "loss"}
VARIANTS = (
    ("dist", "wechat-dist", "preview-local", "preview", "preview-sizes.json"),
    ("dist-test", "wechat-dist-test", "preview-test-local", "preview-test", "preview-test-sizes.json"),
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def run(*args):
    return subprocess.check_output(args, cwd=ROOT)


def data(path):
    return json.loads(path.read_bytes())


def sha(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def relative_file(folder, name):
    path = (folder / name).resolve()
    require(path.is_relative_to(folder.resolve()) and path.is_file(), f"缺少文件或记录路径无效 {name}")
    return path


def payload(directory):
    return {path.relative_to(directory).as_posix(): path for path in sorted(directory.rglob("*"))
            if path.is_file() and path.relative_to(directory).as_posix() != "project.private.config.json"}


def sensitive(name):
    p = Path(name.lower())
    forbidden = {".git", "__pycache__", "node_modules", "preview-local", "preview-test-local"}
    private = {"appid.local.txt", "project.private.config.json", ".pgpass", "pgpass.conf",
               "id_rsa", "id_ed25519", "id_ecdsa", "test-connections.json", "credentials.json"}
    return (bool(forbidden.intersection(p.parts)) or p.name in private or
            p.name.startswith(".env") and p.name != ".env.example" or
            p.suffix in {".p12", ".pfx", ".pkcs12", ".jks", ".pem", ".key"} or
            name.startswith(("wechat-minigame/dist/", "wechat-minigame/dist-test/")))


def verify_receipt(directory, previews, report_name, report_dir=REPORT):
    receipt = previews / "preview-info.json"
    actual = json.loads(run("node", "--input-type=module", "-e",
        "import {verifyCandidateReceipt} from './wechat-minigame/verify-preview.mjs';"
        "console.log(JSON.stringify(await verifyCandidateReceipt(process.argv[1],process.argv[2])));",
        str(receipt), str(directory)))
    require(actual == data(report_dir / report_name), f"官方回执和验收报告不符 {report_name}")
    qr = Path((previews / "latest.txt").read_text("utf-8-sig").strip()).resolve()
    require(qr.parent == previews and qr.name in {"animal-catcher-preview.jpg", "animal-catcher-preview.png"},
            f"预览码路径未指向本包 {previews.name}")
    content = qr.read_bytes()
    require(content.startswith(bytes.fromhex("ffd8ff") if qr.suffix == ".jpg" else bytes.fromhex("89504e470d0a1a0a")),
            f"预览图片不可识别 {qr}")
    return qr, receipt


def check_evidence(sizes, binaries):
    levels = {row["levelId"]: row for row in sizes["levels"]}
    rows = data(REPORT / "campaign-replay.json")["rows"]
    require(len(levels) == 100 and [r["order"] for r in rows] == list(range(1, 101)), "百关回放记录缺失")
    for r in rows:
        original = levels[r["levelId"]]
        require(all(r[k] == original[k] for k in ("order", "animalId", "fingerprint", "version"))
                and r["win"] and r["protocol"] and r["capacityConserved"] and r["collectionVerified"]
                and r["slots"] == 5 and r["tools"] == r["rescues"] == r["duplicatePixels"] == 0
                and r["verifiedCaptureEvents"] == r["pixels"] > 0, f"通关证明或关卡版本不一致 {r['levelId']}")
    gallery = data(REPORT / "gallery.json")
    require(gallery["animals"] == 100 and not gallery["missing"] and
            sorted(gallery["categories"].values()) == [25] * 4 and
            len({r["animalId"] for r in gallery["rows"]}) == 100, "图鉴数量或四分类映射不符")
    art = set()
    for item in gallery["rows"]:
        require(levels[item["levelId"]]["animalId"] == item["animalId"] and item["identicalAlpha"],
                f"图鉴关联或剪影轮廓异常 {item['animalId']}")
        for key in ("collection", "silhouette"):
            rec = item[key]
            path = relative_file(GAME / "dist", rec["path"])
            require(path.stat().st_size == rec["bytes"] and sha(path) == rec["sha256"], f"资源散列不符 {path}")
            art.add(rec["path"])
    require(len(art) == sizes["gallery"]["files"] == 200, "立绘及剪影文件不完整")

    comparison = REPORT / "comparison"
    web = data(comparison / "web/record.json")
    require(web["passed"] and not web["errors"] and {s["name"] for s in web["screens"]} == SCENES,
            "网页真实场景操作记录不完整")
    for item in web["screens"]:
        require(sha(relative_file(comparison / "web", item["name"] + ".png")) == item["sha256"], "网页截图散列不符")
    screens = set()
    clips = set()
    groups = {"wechat": ["screens", "result", "rewards", "tools"], "wechat-development": ["ad-grants", "rescue"]}
    for (folder, filenames), binary in zip(groups.items(), binaries):
        for scenario in filenames:
            doc = data(comparison / folder / (scenario + "-record.json"))
            require(doc["passed"] and not doc["errors"] and doc["binary"]["sha256"] == binary,
                    f"需使用当前 {folder} 构建重新完成 {scenario} 操作")
            for item in doc["screens"]:
                require(sha(relative_file(comparison / folder, item["name"] + ".png")) == item["sha256"],
                        f"微信截图被更改 {item['name']}")
                if folder == "wechat":
                    screens.add(item["name"])
            for movie in doc["movies"]:
                require(movie["frames"] > 1 and movie["durationSeconds"] > 0 and
                        sha(relative_file(comparison / folder, movie["name"] + ".mp4")) == movie["sha256"],
                        f"操作录屏不符 {movie['name']}")
                clips.add(movie["name"])
    require(SCENES <= screens and {"four-tools", "rescue-and-parallel-capture"} <= clips, "缺少运营截图或实录")
    pairs = data(comparison / "pairs.json")
    require({Path(r["file"]).stem for r in pairs} == SCENES, "网页与小游戏同尺寸对比图缺失")
    for pair in pairs:
        for item in [pair, *pair["sources"]]:
            require(sha(relative_file(comparison, item["file"])) == item["sha256"], f"对比素材不符 {item['file']}")
    audio = data(REPORT / "audio/player-playback.json")
    require(audio["gameJsSha256"] == binaries[0] and audio["fullLossAndWin"] and not audio["pageErrors"]
            and audio["foregroundMusicResumed"] and audio["independentSettingsAfterReload"], "音频回归记录未匹配正式构建")
    require(data(REPORT / "web-regression/report.json")["passed"], "网页或编辑器回归未通过")
    log = (REPORT / "tests.log").read_text("utf-8-sig")
    totals = dict(re.findall(r"(?m)^(?:ℹ |# )?(tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$", log))
    require(int(totals.get("tests", 0)) >= 1027 and totals["tests"] == totals.get("pass") and
            all(totals.get(k) == "0" for k in ("fail", "cancelled", "skipped", "todo")), "全量自动化测试记录不完整")
    for n in ["wechat-build.log", "wechat-test-build.log", "web-build.log", "editor-build.log",
              "protected.log", "devtools-preview.log", "devtools-preview-test.log"]:
        require((REPORT / n).stat().st_size > 0, f"缺少执行日志 {n}")
    return int(totals["pass"])


def inspect_builds(report_dir):
    sizes = json.loads(run("node", "wechat-minigame/verify-build.mjs"))
    require(sizes == data(report_dir / "package-sizes.json"), "正式构建与包体报告不一致")
    local_id = (GAME / "appid.local.txt").read_text("utf-8-sig").strip()
    require(re.fullmatch(r"wx[0-9a-f]{16}", local_id), "本机正式 AppID 缺失")
    additions = {}
    outputs = []
    for dirname, dest, qr_dir, qr_dest, report in VARIANTS:
        directory = GAME / dirname
        files = payload(directory)
        require(len(files) == sizes["files"] and data(files["project.config.json"])["appid"] == local_id,
                f"微信导入目录文件数或 AppID 不符 {dirname}")
        hashes = {key: sha(path) for key, path in files.items()}
        qr, receipt = verify_receipt(directory, GAME / qr_dir, report, report_dir)
        additions.update({dest + "/" + k: path for k, path in files.items()})
        additions[qr_dest + "/" + qr.name] = qr
        additions[qr_dest + "/preview-info.json"] = receipt
        outputs.append(hashes)
    first, second = outputs
    require(first.keys() == second.keys() and first["game.js"] == sizes["gameJsSha256"] and
            first["game.js"] != second["game.js"], "两套构建内容或模式不符")
    require(all(first[k] == second[k] for k in first if k not in {"game.js", "project.config.json"}),
            "测试广告包与正式包的资源出现差异")
    return sizes, additions, outputs


def inspect(acceptance):
    sizes, additions, outputs = inspect_builds(REPORT)
    first, second = outputs
    count = check_evidence(sizes, [first["game.js"], second["game.js"]])
    report = relative_file(REPORT, acceptance).read_text("utf-8-sig")
    require("40" in report and "真机" in report and ("待验" in report or "待策划" in report),
            "40 项验收说明缺少手机真机待验状态")
    return additions, outputs, count


def write(archive, file, name):
    compressed = {".png", ".jpg", ".jpeg", ".webp", ".mp3", ".mp4", ".zip", ".bundle"}
    archive.write(file, name, compress_type=zipfile.ZIP_STORED if file.suffix.lower() in compressed else zipfile.ZIP_DEFLATED)


def operations_introduction(acceptance, count, branch, head):
    return f"""# 动物捕捉器 V0.26.2 微信小游戏

微信开发者工具导入 `wechat-dist` 进行正式包试玩，或导入 `wechat-dist-test` 验证明确标记的模拟广告。两套导入工程分别使用独立的存档空间。预览码及官方签发回执分别在 `preview/`、`preview-test/`。预览码过期后，请按研发工程内的说明重新预览。

本次构建位置为 `{GAME / 'dist'}` 与 `{GAME / 'dist-test'}`。移至其他电脑时请选取解压后的对应目录。研发源码及全部已提交的验收资产在 `project/`，包括 [40 项验收与真机待验说明](project/docs/v0262/{acceptance})、[网页和小游戏对照截图及实际操作录屏](project/docs/v0262/comparison/)、[100 关证明](project/docs/v0262/campaign-replay.json)、[100 种动物立绘与剪影映射](project/docs/v0262/gallery.json)和 [全量测试记录](project/docs/v0262/tests.log)。

本次全量测试通过 {count} 项。手机扫码、实体触控、扬声器及后台恢复体验请由策划在本版本真机验收中确认。

Git 提交为 `{head}`。可从当前目录运行 `git clone -b {branch} git-history/project.bundle working-copy` 恢复研发版本及提交历史。`wechat-files-sha256.json` 列出两套导入目录、预览码和预览回执的逐文件 SHA-256。
"""


def package(output, acceptance, *, report_dir=REPORT, inspect_release=inspect, introduction=operations_introduction):
    def committed_head():
        require(not run("git", "status", "--porcelain", "--untracked-files=normal"), "请先提交当前发行工程。")
        return run("git", "rev-parse", "HEAD").decode().strip()
    head = committed_head()
    branch = run("git", "branch", "--show-current").decode().strip()
    tracked = [i.decode("utf-8") for i in run("git", "ls-files", "-z").split(b"\0") if i]
    require(branch and not output.exists() and not output.is_relative_to(ROOT), "请使用工程外未占用的交付文件名。")
    history_names = run("git", "log", head, "--name-only", "--format=", "-z").decode("utf-8").split("\0")
    for name in set(tracked).union(history_names) - {""}:
        require(not sensitive(name), f"Git 跟踪的研发文件包含本地敏感文件 {name}")
    evidence = {p.relative_to(ROOT).as_posix() for p in report_dir.rglob("*") if p.is_file()}
    require(evidence <= set(tracked), f"以下验收资产尚未提交 {sorted(evidence - set(tracked))}")
    additions, outputs, count = inspect_release(acceptance)
    digests = {name: sha(path) for name, path in additions.items()}
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent, prefix=".v0262-release-") as tmp:
        temp = Path(tmp)
        bundle = temp / "project.bundle"
        run("git", "bundle", "create", str(bundle), f"refs/heads/{branch}")
        run("git", "bundle", "verify", str(bundle))
        require(run("git", "bundle", "list-heads", str(bundle)).decode().split()[0] == head, "Git 历史未指向交付提交")
        staged = temp / "release.zip"
        with zipfile.ZipFile(staged, "x", zipfile.ZIP_DEFLATED, compresslevel=5) as archive:
            for name in tracked:
                write(archive, ROOT / name, "project/" + name)
            for name, file in additions.items():
                write(archive, file, name)
            write(archive, bundle, "git-history/project.bundle")
            archive.writestr("git-history/log.txt", run("git", "log", "--date=iso-strict", "--format=%H %ad %s", head))
            archive.writestr("wechat-files-sha256.json", json.dumps(digests, indent=2) + "\n")
            archive.writestr("README.md", introduction(acceptance, count, branch, head))
        with zipfile.ZipFile(staged) as archive:
            names = archive.namelist()
            require(archive.testzip() is None and len(names) == len(set(names)), "ZIP CRC 或条目唯一性校验失败")
            require({n[8:] for n in names if n.startswith("project/")} == set(tracked), "工程源码归档不完整")
            for name, checksum in digests.items():
                require(hashlib.sha256(archive.read(name)).hexdigest() == checksum, f"交付文件 SHA-256 不匹配 {name}")
        require(committed_head() == head, "归档期间工作区或发行提交发生变化")
        digest = sha(staged)
        os.link(staged, output)
    return {"archive": str(output), "bytes": output.stat().st_size, "sha256": digest, "commit": head,
            "members": len(names), "tests": count, "gameJsSha256": [d["game.js"] for d in outputs],
            "crc32": "all members passed"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--acceptance", default="README.md", help="docs/v0262 中的 40 项验收文件名")
    parser.add_argument("--check-only", action="store_true")
    args = parser.parse_args()
    if args.check_only:
        additions, outputs, count = inspect(args.acceptance)
        result = {"pass": count, "artwork": 200, "levels": 100, "distributionFiles": len(additions),
                  "gameJsSha256": [d["game.js"] for d in outputs]}
    else:
        result = package(args.output.resolve(), args.acceptance)
    print(json.dumps(result, indent=2, ensure_ascii=False))
