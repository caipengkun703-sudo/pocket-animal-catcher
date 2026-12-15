"""Freeze verified art after the planning team's explicit Stage4.2 approval."""
import csv
import io
import subprocess
import sys
from collections import Counter

sys.dont_write_bytecode = True
import verify
from assemble import (ROOT, HERE, OUTPUT, S41, S42, FROZEN, STABLE, UPLOAD, ISLANDS, ARCHIVE,
                      ZIP_SHA, LIST_SHA, audit, assemble, check, dump, read, sha, store)

PREVIOUS_COMMIT = "cc1dfd0"


def git(repo, *cmd):
    return subprocess.check_output(["git", *cmd], cwd=repo, encoding="utf8").strip()


def guard():
    frozen = audit.checked_manifest(FROZEN, audit.FROZEN_SHA)
    v41 = audit.checked_manifest(S41, audit.PREV_SHA)
    old_zip = ROOT / "pocket-animal-catcher-v1.2.0-stage4.1-review.zip"
    check(verify.digest(old_zip) == audit.PREV_ARCHIVE_SHA, old_zip)
    frozen_names = {p.relative_to(FROZEN).as_posix() for p in FROZEN.rglob("*") if p.is_file()}
    check(frozen_names == set(frozen) | {"SHA256SUMS.txt"}, "冻结关卡资料路径")
    v42_manifest = read(S42 / "art/manifest.json")
    old, added = audit.inputs(ROOT, {"gallery": frozen})
    animals, scenes, _ = audit.inspect(old, added, S42, True)
    check(animals == v42_manifest["animals"] and scenes == v42_manifest["scenes"], "来源图鉴")
    delivered = read(OUTPUT / "art/manifest.json")
    check([dict(a, status="approved") for a in animals] == delivered["animals"], "原始图鉴与冻结件")
    check(delivered["scenes"][-2:] == scenes, "两座新增岛屿")
    check([a["animalId"] for a in animals if verify.cohort(a["displayOrder"]) == "Stage4.2"] == added, "增量名单")
    prod = read(FROZEN / "reports/production.json")
    check(git(STABLE, "rev-parse", "HEAD") == prod["releaseCommit"] and not git(STABLE, "status", "--porcelain"),
          "V1.1.0 正式工作区")
    changed = git(audit.REPO, "diff", "--name-only", PREVIOUS_COMMIT, "--").splitlines()
    changed += git(audit.REPO, "ls-files", "--others", "--exclude-standard").splitlines()
    check(all(file.startswith("samples/v1430/") for file in changed), "Stage4.3 目录外发生变动")
    live = prod["protected"]["release"]
    check({p.relative_to(UPLOAD).as_posix() for p in UPLOAD.rglob("*") if p.is_file()} == set(live), UPLOAD)
    for rel, h in live.items():
        check(verify.digest(UPLOAD/rel) == h, rel)
    protected = prod["protected"]["workspace"]
    for name, files in protected.items():
        for rel, h in files.items():
            check(verify.digest(audit.REPO/name/rel) == h, name + "/" + rel)
    reg = "wechat-minigame/art/rc2/visuals.json"
    logic = "wechat-minigame/src/web-front.ts"
    for rel in [reg, logic]:
        check((STABLE/rel).read_bytes() == (audit.REPO/rel).read_bytes(), rel)
    logic_text = (STABLE/logic).read_text("utf8")
    check("registry.islands" in logic_text and "s.picture(scene,island)" in logic_text, logic)
    a125 = read(STABLE/reg)["animals"]
    check(a125 == {a["animalId"]: a["category"] for a in animals[:125]}, "正式五分类动物到岛屿映射")
    note = dict(
        stage="4.3", status="approved", baseline=verify.BASELINE, contentBaseline=audit.DATASET,
        contentManifestSha256=audit.FROZEN_SHA, contentVerified=len(frozen), previousZip=old_zip.name,
        previousZipSha256=audit.PREV_ARCHIVE_SHA, previousVerified=len(v41), previousManifestSha256=audit.PREV_SHA,
        stage42Zip=ARCHIVE.name, stage42ZipSha256=ZIP_SHA, stage42ArchiveEntriesMatched=True,
        stage42Verified=len((S42/"SHA256SUMS.txt").read_text("utf8").splitlines()), stage42ManifestSha256=LIST_SHA,
        sourceGallerySha256=verify.digest(S42/"art/manifest.json"), packagedGallerySha256=verify.EXPECTED_MANIFEST,
        stage42IncrementSha256=frozen["gallery/to-create-76.csv"], old134PairFiles=268, stage42NewPairFiles=152,
        graphicSourceTable=[
            dict(n=r["displayOrder"], animalId=r["animalId"], levelId=r["levelId"], category=r["category"],
                 origin=verify.cohort(r["displayOrder"]), pixel=r["pixel"]["sha256"],
                 hd=r["hd"]["sha256"], shadow=r["shadow"]["sha256"],
                 statusBeforeFreeze=r["status"], statusAfterFreeze="approved")
            for r in animals],
        officialProtection=dict(uploadMatched=len(live), stableCommit=prod["releaseCommit"],
                                stableClean=True, changesOutsideStage43=[], workspaceMatched=sum(map(len, protected.values())),
                                registry=reg, registrySha256=verify.digest(STABLE/reg),
                                sceneFunction=logic, sceneFunctionSha256=verify.digest(STABLE/logic)),
        islands=[dict(category=s["category"], file=s["render"]["file"], sha256=s["render"]["sha256"],
                      originalRuntime=ISLANDS[s["id"]] + ".bin" if s["id"] in ISLANDS else None,
                      source="V1.1.0 / RC2" if s["id"] in ISLANDS else "Stage4.1 / Stage4.2")
                 for s in delivered["scenes"]])
    return note


def make_csv(lines):
    s = io.StringIO(newline="")
    csv.writer(s).writerows(lines)
    return s.getvalue().encode("utf-8-sig")


def acceptance(data, sources):
    origin = Counter(verify.cohort(a["displayOrder"]) for a in data["animals"])
    return f"""# 图鉴美术验收冻结记录

本次内容版本 V1.2.0 Stage4.3。美术基线标识为 {verify.BASELINE}，对应关卡基线 {audit.DATASET}。

## 验收依据

原 {origin['原130组']} 组按历史美术验收结果保留。策划在 Stage4.2 任务中确认了第 128 关迅猛龙、第 149 关猛犸象、第 152 关蜜蜂、第 175 关光明女神蝶以及史前世界、昆虫王国浮岛。策划在 Stage4.3 任务中确认其余 {origin['Stage4.2']} 组图鉴。当前 210 组动物和 7 座浮岛均按已验收状态冻结。

历史验收包保留当时的审核状态。本包独立登记本次确认结果，逐项状态变化见 [来源与保护记录](reports/sources.json)。文件校验仅用于核对完整性，未代替人工验收。原始母版、历史包、关卡数据和正式工程均不在本基线内改写。

## 冻结范围

- 210 张透明高清原画、210 张同轮廓剪影及 210 张对应关卡像素画。各组沿用原文件，保留 ID、关号、名称、分类、类内顺序与难度字段。未重绘、重采样、重编码或调整像素颜色。
- 5 座原分类浮岛保留正式 RC2 WebP 格式，另 2 座沿用 Stage4.1 PNG。展示文件统一按分类键置于 art/islands 内，原始路径与文件摘要见来源记录。
- [完整图鉴登记](gallery/gallery-210.csv) 可按关号核对三图与分类浮岛。[类别索引](gallery/index.json) 以动物 ID、关卡 ID、全局显示顺序和类别提供查询入口。相对路径以本目录为根。
- 美术注册表 SHA-256 为 {sources['packagedGallerySha256']}。交付的 SHA256SUMS.txt 覆盖除自身以外的所有基线文件。后续如需调整应另建版本并重走确认流程。

本包只含独立资源和验证资料，不含存档、账号或正式游戏代码。未改动正式游戏、线上配置或排行榜，未上传微信。
""".encode()


def report(data, s, v):
    categories, rows = [], []
    for i in data["scenes"]:
        group, render = i["id"], i["render"]
        ls = [x for x in data["animals"] if x["category"] == group]
        initial = sum(verify.cohort(a["displayOrder"]) != "Stage4.2" for a in ls)
        categories.append(f"| {i['categoryName']} | {initial} | {len(ls)-initial} | {len(ls)} | {i['name']} |")
        rows.append(f"| {i['id']} | [{i['name']}](../{render['file']}) | {render['width']} × {render['height']} | {render['bytes']:,} |")
    summary = "\n".join(categories)
    scene_rows = "\n".join(rows)
    p = s["officialProtection"]
    result = f"""# 口袋动物捕捉 V1.2.0 · Stage4.3 美术冻结技术报告

**已核验 210 组图鉴和 7 座浮岛。** 每类 30 种动物。637 张展示图合计 {v['totalBytes']:,} 字节，与本次指定来源逐一匹配。

[验收冻结记录](FREEZE.md) · [图鉴注册表](gallery/gallery-210.csv) · [类别与关卡查询索引](gallery/index.json) · [浮岛清单](gallery/islands.csv) · [美术清单](art/manifest.json)

## 分类与来源

| 分类 | 此前 134 组 | Stage4.2 新增 | 合计 | 浮岛 |
|---|---:|---:|---:|---|
{summary}
| 合计 | 134 | 76 | 210 | 7 座 |

- Stage4.2 验收包 SHA-256 为 {ZIP_SHA}。逐项重算压缩包和解压目录中的 {s['stage42Verified']} 份清单文件摘要。420 张高清原画及剪影保持原文件，其中原 134 组的 268 个文件另与 Stage4.1 核对，新 76 组的 152 个文件按冻结增量名单核对。
- Stage4.1 验收包 SHA-256 为 {audit.PREV_ARCHIVE_SHA}。旧清单的 {s['previousVerified']} 份文件均匹配，原 130 组及外部四组历史文件均按已确认的对应 ID 查验。
- 210 关冻结包清单 SHA-256 为 {audit.FROZEN_SHA}。重新核对 {s['contentVerified']:,} 个文件摘要及完整路径集合，关卡数据、难度、名称、原生图及展示顺序全部匹配。该项为逐文件数据保护核验，未重新执行游戏模拟。
- V1.1.0 提交 {p['stableCommit']} 工作区干净，上传目录 {p['uploadMatched']} 份文件和当前工程 {p['workspaceMatched']} 份关卡相关代码、引擎与分析文件摘要均与原保护记录一致。相对上次交付的代码变动仅限独立 Stage4.3 工作目录。

## 检查结果

| 项目 | 结果 |
|---|---|
| 登记与排序 | 全局关号连续，类内序号 1–30，动物 ID、关卡 ID、资源 ID 和名称各 210 个，分别唯一 |
| 图像路径、内容和引用 | 637 条图像路径与 637 个内容摘要均唯一，无缺图、重复引用、占位或错误引用 |
| 原画与剪影 | 均为 512 × 512、单帧 8 位 RGBA 透明 PNG。210 组逐个比较完整透明度通道，{v['alphaComparisons']:,} 对像素差异为 0 |
| 剪影颜色 | Stage4.1 和 Stage4.2 新作合计 80 张均为 #2B4056。历史 130 张逐字节保留，含 S01–S05 原有边缘色值 |
| 关卡图 | 210 张原生透明 PNG 的尺寸、摘要和映射与冻结数据一致。保持各关原始画布宽高 |
| 浮岛 | 7 个分类各对应 1 座，目录内 7 个文件全部可解码，具有透明通道 |
| 人工验收 | 依据策划确认登记 210 组通过，未把技术检查当作新的美术评价 |

## 分类浮岛

| 分类键 | 场景 | 尺寸 | 字节 |
|---|---|---:|---:|
{scene_rows}

正式游戏按动物分类键读取 wechat-minigame/art/rc2/visuals.json 的 islands 映射，调用位置在 wechat-minigame/src/web-front.ts。原有 125 只动物的分类键与索引一致。家养动物映射 assets/rc2/island.webp，森林、草原、海洋、动物园各自映射 assets/rc2/islands 目录的 WebP。已逐份核对稳定版、工作区、正式上传目录 .bin 与冻结报告摘要，保留原编码。史前世界与昆虫王国按 Stage4.1 和 Stage4.2 两版展示文件复核。

## 离线复验

完整解压后在本目录运行 `python -B -X utf8 verify.py`。需要 Python 3.9 以上及支持 WebP 的 Pillow。只验文件摘要可运行 `python -B -X utf8 verify.py --hash-only`，无需第三方依赖。复验只读取本目录的文件，不访问存档、网络或正式工程。

[逐项来源与保护记录](reports/sources.json) · [检查汇总](reports/validation.json) · [SHA-256 清单](SHA256SUMS.txt)
"""
    return result.replace("](../art/islands/", "](art/islands/").encode()


def main():
    assemble()
    sources = guard()
    manifest = read(OUTPUT/"art/manifest.json")
    store("gallery/index.json", dump(verify.build_registry(manifest)))
    for name, rows in verify.rows_for_tables(manifest).items():
        store(name, make_csv(rows))
    store("verify.py", (HERE/"verify.py").read_bytes())
    results = verify.deep_audit(OUTPUT)
    store("reports/sources.json", dump(sources))
    store("reports/validation.json", dump(results))
    store("REPORT.md", report(manifest, sources, results))
    store("FREEZE.md", acceptance(manifest, sources))
    paths = sorted(p for p in OUTPUT.rglob("*") if p.is_file() and p.name != "SHA256SUMS.txt")
    check(len(paths) == 646, "检测到额外文件或缺项，请检查输出目录")
    store("SHA256SUMS.txt", "".join(f"{verify.digest(p)}  {p.relative_to(OUTPUT).as_posix()}\n" for p in paths).encode())
    subprocess.run([sys.executable, "-B", "-X", "utf8", str(OUTPUT/"verify.py")], check=True)
    print(verify.digest(OUTPUT/"SHA256SUMS.txt"), OUTPUT/"SHA256SUMS.txt")


if __name__ == "__main__":
    main()
