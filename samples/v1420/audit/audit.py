"""Stage4.2 source guard and gallery inspector. Reads PNG files, never changes them."""
import argparse
import csv
import hashlib
import io
import json
import subprocess
from collections import Counter
from pathlib import Path

from PIL import Image

REPO = Path(__file__).resolve().parents[3]
DATASET = "animal-catcher-210-v1.2.0-final"
PREV = "v120-stage4.1-review"
DEST = "v120-stage4.2-review"
FROZEN_SHA = "86c59a8a6cdeae1bcab25a16bb9303d4487d7af2815314944bd7d3bd25518b31"
PREV_SHA = "80d60a452261ca8568b7d2852b20dd0a4a236b85812a8952c879771c667abcf2"
PREV_ARCHIVE_SHA = "c2d80fc6f96dc8b5f445a6c27f8e7462e6b5e9c2ff0691c4ae5c87e9f16fcaed"
CATEGORIES = {
    "domestic": ("家养动物", 5), "forest": ("森林动物", 5),
    "grassland": ("草原动物", 5), "ocean": ("海洋动物", 5),
    "zoo": ("动物园", 5), "prehistoric": ("史前动物", 25), "insect": ("昆虫王国", 26),
}
SAMPLES = {128: "迅猛龙", 149: "猛犸象", 152: "蜜蜂", 175: "光明女神蝶"}
IDENTITY = ("displayOrder", "animalId", "levelId", "name", "category", "categoryName", "categoryOrder")
INDEX_KEYS = (*IDENTITY, "id", "V2", "label")
STATUS = {"approved": "已验收，原样保留", "pending_review": "Stage4.2 待人工验收", "to_create": "待制作"}
COUNTS = {"approved": 134, "pending_review": 76, "to_create": 0}
OLD_COUNTS = {"approved": 130, "pending_review": 4, "to_create": 76}
DARK = "#2B4056"


def require(condition, text):
    if not condition:
        raise ValueError(str(text))


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encode(obj):
    return (json.dumps(obj, ensure_ascii=False, indent=2) + "\n").encode()


def write(root, name, data):
    target = (root / name).resolve()
    require(target.is_relative_to(root), target)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    require(target.read_bytes() == data, name)


def checked_manifest(folder, expected):
    original = (folder / "SHA256SUMS.txt").read_bytes()
    require(sha(original) == expected, folder)
    rows = [s.split("  ", 1) for s in original.decode("utf-8-sig").splitlines() if s]
    table = {key: val for val, key in rows}
    require(len(table) == len(rows), "重复的受保护路径")
    for path, expected_hash in table.items():
        require(sha((folder / path).read_bytes()) == expected_hash, path)
    return table


def guard(root, stable_path):
    stable_path = stable_path.resolve()
    source, prev = root / DATASET, root / PREV
    freeze = checked_manifest(source, FROZEN_SHA)
    original = checked_manifest(prev, PREV_SHA)
    archive = root / "pocket-animal-catcher-v1.2.0-stage4.1-review.zip"
    require(sha(archive.read_bytes()) == PREV_ARCHIVE_SHA, archive)
    production = json.loads((source / "reports/production.json").read_bytes())
    stable = production["protected"]["release"]
    upload = root / "v110-release/wechat-upload"
    require({p.relative_to(upload).as_posix() for p in upload.rglob("*") if p.is_file()} == set(stable), upload)
    for name, digest in stable.items():
        require(sha((upload / name).read_bytes()) == digest, name)
    workspace = production["protected"]["workspace"]
    for group, files in workspace.items():
        for f, digest in files.items():
            require(sha((REPO / group / f).read_bytes()) == digest, (group, f))

    def git(folder, *cmd):
        return subprocess.check_output(["git", *cmd], cwd=folder, encoding="utf8").strip()

    require(git(stable_path, "rev-parse", "HEAD") == production["releaseCommit"], "V1.1.0 提交")
    require(git(stable_path, "status", "--porcelain") == "", "V1.1.0 工作区")
    base = json.loads((prev / "reports/guard.json").read_bytes())["commit"]
    changed = git(REPO, "diff", "--name-only", base, "--").splitlines()
    changed += git(REPO, "ls-files", "--others", "--exclude-standard").splitlines()
    require(all(p.startswith("samples/v1420/") for p in changed), "Stage4.2 目录之外的源码发生变动")
    return dict(dataset=DATASET, frozenChecksumsSha256=FROZEN_SHA, frozenFiles=len(freeze),
                previous=PREV, previousChecksumsSha256=PREV_SHA, previousFiles=len(original),
                previousZipSha256=PREV_ARCHIVE_SHA, previousManifestSha256=original["art/manifest.json"],
                gallery={p: h for p, h in freeze.items() if p.startswith("gallery/")},
                releaseCommit=production["releaseCommit"], stableClean=True, uploadMatches=len(stable),
                workspaceMatches={g: len(f) for g, f in workspace.items()}, changesOutsideScope=[])


def inputs(root, protected):
    frozen = root / DATASET
    old = json.loads((root / PREV / "art/manifest.json").read_bytes())
    index = json.loads((frozen / "gallery/index.json").read_bytes())
    levels = json.loads((frozen / "index.json").read_bytes())["levels"]
    require(len(levels) == len(old["animals"]) == len(index["byAnimalId"]) == 210, "图鉴数")
    require(old["stage"] == "4.1" and old["dataset"] == DATASET, "旧版本")
    for key in ("animalId", "levelId", "id"):
        require(len({r[key] for r in levels if r[key]}) == 210, key)
    rows = []
    for n, (l, r) in enumerate(zip(levels, old["animals"]), 1):
        entry = index["byAnimalId"][l["animalId"]]
        require(n == l["displayOrder"] and all(l[k] == r[k] for k in INDEX_KEYS), n)
        require(all(entry[k] == r[k] for k in IDENTITY + ("status",)), n)
        require(CATEGORIES[r["category"]][0] == r["categoryName"], n)
        for field in ("pixel", "hd", "shadow"):
            resource, prior = entry[field], r[field]
            if resource is None:
                require(prior is None and field != "pixel" and r["status"] == "to_create", (n, field))
                continue
            require(all(resource[k] == prior[k] for k in ("sha256", "alphaSha256", "width", "height")), n)
            if "file" in resource:
                ref = l["art"][field]
                require(ref["file"] == resource["file"] and ref["sha256"] == resource["sha256"], (n, field))
                require(sha((frozen / ref["file"]).read_bytes()) == prior["sha256"], (n, field))
            else:
                require(n in SAMPLES and resource["externalFile"] == prior["file"], (n, field))
        rows.append(entry)
    require(Counter(r["status"] for r in rows) == index["counts"] == old["counts"] == OLD_COUNTS, "旧状态")
    require({r["displayOrder"]: r["name"] for r in rows if r["status"] == "pending_review"} == SAMPLES,
            "四组已确认样例")
    paths = ("gallery-210.csv", "stage4-80.csv", "pending-4.csv", "to-create-76.csv")
    new_ids = []
    for filename, statuses in zip(paths, [set(OLD_COUNTS), {"pending_review", "to_create"}, {"pending_review"}, {"to_create"}]):
        raw = (frozen / "gallery" / filename).read_bytes()
        require(sha(raw) == protected["gallery"]["gallery/" + filename], filename)
        header, *records = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"))))
        require(header[:6] == ["全局关号", "分类", "类内序号", "名称", "动物ID", "关卡ID"], filename)
        selected = [r for r in rows if r["status"] in statuses]
        require(len(selected) == len(records), filename)
        for line, r in zip(records, selected):
            require(line[:6] == [str(r["displayOrder"]), r["categoryName"], str(r["categoryOrder"]), r["name"],
                                 r["animalId"], r["levelId"]], (filename, line[:6]))
            require(line[8] == r["pixel"]["file"] and line[11] == r["pixel"]["sha256"], line[0])
            if filename == "to-create-76.csv":
                new_ids.append(line[4])
    require(len(set(new_ids)) == 76, "新增动物 ID")
    for group, (_, count) in CATEGORIES.items():
        category = [r for r in rows if r["category"] == group]
        require(sorted(r["categoryOrder"] for r in category) == list(range(1, 31)), group)
        require(sum(r["animalId"] in new_ids for r in category) == count, group)
    return old, new_ids


def check_png(root, path, dims, shadow, prior=None):
    raw = (root / path).read_bytes()
    require(raw[24:26] == b"\x08\x06", (path, "8-bit RGBA"))
    with Image.open(io.BytesIO(raw)) as im:
        require(im.format == "PNG" and im.size == dims and im.mode == "RGBA" and im.n_frames == 1, path)
        im.verify()
    with Image.open(io.BytesIO(raw)) as im:
        alpha = im.getchannel("A")
        require(alpha.getextrema()[0] == 0 and alpha.getextrema()[1] >= 253, (path, "透明背景"))
        x, y, r, b = alpha.getbbox()
        channel = alpha.tobytes()
        data = dict(file=path, sha256=sha(raw), bytes=len(raw), width=im.width, height=im.height,
                    alphaSha256=sha(channel), alphaCutoff=1, visible=[x, y, r-x, b-y],
                    margins=[x, y, im.width-r, im.height-b])
        if shadow:
            colors = {f"#{red:02X}{green:02X}{blue:02X}"
                      for _, (red, green, blue, a) in im.getcolors(im.width*im.height) if a}
            data.update(shadowColorCount=len(colors), shadowColors=sorted(colors)[:8])
            require(prior is not None or colors == {DARK}, (path, "剪影颜色"))
        elif prior is None:
            require(im.getcolors(256) is None, (path, "色彩层次不足"))
        if prior:
            require(prior == data, (path, "与历史清单不符"))
        else:
            require(min(data["margins"]) > 0, (path, "轮廓触边"))
    return data, channel


def color_label(meta):
    if meta["shadowColorCount"] == 1:
        return meta["shadowColors"][0]
    return f"历史剪影保留 {meta['shadowColorCount']} 个色值"


def inspect(old, new_ids, dest, count_new):
    animals, scenes, checks = [], [], []
    seen = {"hd": set(), "shadow": set(), "pixel": set()}
    paths, checked = set(), []
    for previous in old["animals"]:
        aid, code = previous["animalId"], previous["id"]
        new = aid in new_ids
        row = {k: previous[k] for k in INDEX_KEYS}
        row.update(status="pending_review" if new else "approved", master=None)
        row["pixel"], _ = check_png(dest, f"art/pixels/{code}.png",
                                    (previous["pixel"]["width"], previous["pixel"]["height"]), False, previous["pixel"])
        seen["pixel"].add(row["pixel"]["sha256"])
        if new and not count_new:
            continue
        master = previous.get("master")
        if master and (dest / master["file"]).exists():
            require(sha((dest / master["file"]).read_bytes()) == master["sha256"], code)
            row["master"] = master
        planes = []
        for field in ("hd", "shadow"):
            path = f"art/animals/{code}-{field}.png"
            meta, alpha = check_png(dest, path, (512, 512), field == "shadow", previous[field])
            require(meta["sha256"] not in seen[field], (code, "重复图像"))
            seen[field].add(meta["sha256"])
            paths.add(path)
            row[field] = meta
            planes.append(alpha)
        require(planes[0] == planes[1], (code, "原画与剪影透明度通道不一致"))
        require(row["hd"]["alphaSha256"] not in checked, (code, "重复透明度轮廓"))
        require(row["hd"]["sha256"] != row["shadow"]["sha256"], (code, "原画与剪影同文件"))
        checked.append(row["hd"]["alphaSha256"])
        checks.append({"id": code, "animalId": aid, "displayOrder": row["displayOrder"],
                       "name": row["name"], "verifiedOld": not new, "status": row["status"],
                       "hdSha256": row["hd"]["sha256"], "shadowSha256": row["shadow"]["sha256"],
                       "alphaSha256": row["hd"]["alphaSha256"], "pixelSha256": row["pixel"]["sha256"],
                       "alphaDifferences": 0, "shadowColor": color_label(row["shadow"]),
                       "margins": row["hd"]["margins"]})
        animals.append(row)
    require(len(animals) == (210 if count_new else 134), "原画或剪影数量")
    require(len(seen["pixel"]) == 210, "像素画数量")
    require({p.stem for p in (dest / "art/pixels").glob("*.png")} == {r["id"] for r in old["animals"]},
            "像素画数量或命名异常")
    if count_new:
        observed = Counter(dict.fromkeys(COUNTS, 0))
        observed.update(a["status"] for a in animals)
        require(dict(observed) == COUNTS, ("最终验收状态", observed))
        require([r["animalId"] for r in animals if r["status"] == "pending_review"] == new_ids, "新增次序")
        require({p.relative_to(dest).as_posix() for p in (dest / "art/animals").rglob("*.png")} == paths,
                "检测到清单以外的动物文件")
    require([s["id"] for s in old["scenes"]] == ["prehistoric", "insect"], "浮岛索引")
    for item in old["scenes"]:
        scene = dict(item, status="approved")
        for field in ("render", "master"):
            meta = item[field]
            file = dest / meta["file"]
            if field == "master" and not file.exists():
                scene[field] = None
            else:
                require(sha(file.read_bytes()) == meta["sha256"], meta["file"])
        scenes.append(scene)
    return animals, scenes, checks


def as_csv(rows):
    f = io.StringIO(newline="")
    writer = csv.writer(f)
    writer.writerow(["全局关号", "分类", "类内序号", "名称", "动物ID", "关卡ID", "图鉴状态", "资源ID", "原生像素图",
                     "高清原画", "未解锁剪影", "原生图SHA256", "高清SHA256", "剪影SHA256", "共同透明度SHA256",
                     "剪影色", "原画左边距", "原画上边距", "原画右边距", "原画下边距"])
    for r in rows:
        writer.writerow([r["displayOrder"], r["categoryName"], r["categoryOrder"], r["name"], r["animalId"],
                         r["levelId"], STATUS[r["status"]], r["id"], r["pixel"]["file"], r["hd"]["file"],
                         r["shadow"]["file"], r["pixel"]["sha256"], r["hd"]["sha256"], r["shadow"]["sha256"],
                         r["hd"]["alphaSha256"], color_label(r["shadow"]), *r["hd"]["margins"]])
    return f.getvalue().encode("utf-8-sig")


def report(summary):
    protected = summary["protection"]
    lines = [
        "# V1.2.0 Stage4.2 图鉴技术校验",
        "",
        "完成 210 组图鉴文件与身份映射检查。原有 130 组及已确认的 Stage4.1 四组保留验收状态。"
        "本轮新增 76 组均待人工美术验收。技术检查不判定物种相似度、风格、解剖细节或场景美术质量。",
        "",
        "## 按类核对",
        "",
        "| 分类 | 已验收 | 本轮待人工验收 | 总计 |",
        "|---|---:|---:|---:|",
    ]
    lines.extend(f"| {name} | {30-n} | {n} | 30 |" for name, n in CATEGORIES.values())
    lines.extend([
        "| 合计 | 134 | 76 | 210 |",
        "",
        "## 图像与映射",
        "",
        "- 以冻结包 gallery/to-create-76.csv 为增量依据，比对冻结包四张表、索引、Stage4.1 清单及 210 关登记。"
        "210 个动物 ID、关卡 ID、资源 ID 各自唯一，名称、关号、类内排序、分类、V2 分数和标签与基线一致。",
        "- 全部 210 张原画和 210 张未解锁剪影均通过 PNG 格式检查和完整解码，单帧 512 × 512、8 位 RGBA、透明背景。"
        "每组直接比较两个图像按行展开的 262,144 个透明度值，合计比较 55,050,240 对像素，差异 0。",
        "- 对每张剪影枚举所有透明度大于零的像素。新增 76 张和 Stage4.1 四张均使用 #2B4056，"
        "没有其他可见颜色。历史 130 张沿用各自原色，其中 S01 至 S05 的剪影各含 66 个原始色值，保持原样。各组透明度轮廓摘要均唯一。",
        "- 原画、剪影、原生像素画三类文件分别检查重复摘要。210 张原生像素画、268 个历史原画与剪影文件、"
        "两座分类浮岛与来源摘要匹配。新增 76 组均有透明边距，详细边距见人工验收表。",
        "- [完整索引](../gallery/gallery-210.csv) 和 [待人工验收表](../gallery/pending-76.csv) 中的路径均从解压根目录起算。"
        "边距顺序为左、上、右、下，单位为像素。按动物 ID 查询可用 [图鉴索引](../gallery/index.json)。",
        "",
        "## 来源及保护",
        "",
        f"- {DATASET} 原冻结清单 SHA-256 为 {FROZEN_SHA}，已重算清单内 {protected['frozenFiles']:,} 份文件的摘要，均匹配。",
        f"- 原 Stage4.1 包 SHA-256 为 {PREV_ARCHIVE_SHA}，旧版解压目录的 {protected['previousFiles']} 个清单条目均匹配。",
        f"- 新增名单原文件 SHA-256 为 {protected['gallery']['gallery/to-create-76.csv']}。",
        f"- 本次 [资源清单](../art/manifest.json) SHA-256 为 {summary['manifestSha256']}。",
        f"- V1.1.0 生产检出目录位于提交 {protected['releaseCommit']}，工作区干净。"
        f"正式上传目录 {protected['uploadMatches']} 份文件的路径和摘要、当前工作区 "
        f"{sum(protected['workspaceMatches'].values())} 份游戏、引擎及分析文件的摘要均与冻结记录一致。",
        "- [逐组检查结果及保护记录](assets-check.json) 保留实际校验摘要。本次校验仅覆盖内容与文件，未接入生产或上传微信。",
        "",
    ])
    return "\n".join(lines).encode("utf8")


def run(root, full, stable):
    target = (root / DEST).resolve()
    require(target.parent == root and target.name == DEST, target)
    protected = guard(root, stable)
    old, new_ids = inputs(root, protected)
    animals, scenes, checks = inspect(old, new_ids, target, full)
    summary = dict(mode="full" if full else "baseline", protection=protected, animalIds=210, levelIds=210,
                   checkedPixelFiles=210, expectedNewIds=new_ids, checkedAlphaPairs=len(animals),
                   alphaPixelsCompared=len(animals)*512*512, alphaDifferences=0,
                   historicalHdAndShadowFiles=268, newHdAndShadowFiles=152 if full else 0,
                   approvedSceneFiles=2, checkedStatuses=dict(Counter(a["status"] for a in animals)))
    if not full:
        write(target, "reports/assets-baseline.json", encode(dict(summary=summary, historical=checks)))
    else:
        manifest = dict(stage="4.2", dataset=DATASET, counts=COUNTS, statusLabels=STATUS,
                        animals=animals, scenes=scenes)
        encoded = encode(manifest)
        summary["manifestSha256"] = sha(encoded)
        gallery = dict(version="1.2.0", stage="4.2", dataset=DATASET,
                       sourceIndexSha256=protected["gallery"]["gallery/index.json"],
                       sourceListSha256=protected["gallery"]["gallery/to-create-76.csv"],
                       statusLabels=STATUS, counts=COUNTS, byAnimalId={a["animalId"]: a for a in animals})
        write(target, "art/manifest.json", encoded)
        write(target, "gallery/gallery-210.csv", as_csv(animals))
        write(target, "gallery/pending-76.csv", as_csv([r for r in animals if r["status"] == "pending_review"]))
        write(target, "gallery/index.json", encode(gallery))
        write(target, "reports/assets-check.json", encode(dict(summary=summary, animals=checks, scenes=scenes)))
        write(target, "reports/assets.md", report(summary))
    print(f"PASS {summary['mode']} · protected {protected['frozenFiles']} frozen + {protected['previousFiles']} prior files")
    print(f"210 mapped IDs · 210 original pixels · {len(animals)} exact alpha pairs · {summary['checkedStatuses']}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["baseline", "full"])
    parser.add_argument("--root", type=Path, default=Path("D:/AnimalCatcher"))
    parser.add_argument("--stable", type=Path, default=Path.home()/".codex/worktrees/v110-friend-ranking/pocket-animal-catcher")
    args = parser.parse_args()
    run(args.root.resolve(), args.mode == "full", args.stable)
