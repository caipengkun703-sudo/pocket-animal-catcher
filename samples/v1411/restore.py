"""Read-only audit of the Stage3.4 sources and Stage4.1 archive. Copies original bytes only."""
import argparse
import csv
import hashlib
import io
import json
import zipfile
from collections import Counter
from pathlib import Path

from PIL import Image


DATASET = "animal-catcher-210-v1.2.0-final"
FROZEN_SHA = "86c59a8a6cdeae1bcab25a16bb9303d4487d7af2815314944bd7d3bd25518b31"
ARCHIVE_SHA = "53d3e51e1e3ce81fb9d62af3de0ebafa50fb456db111a2dc1f876d23f26673dd"
PENDING = {128: "迅猛龙", 149: "猛犸象", 152: "蜜蜂", 175: "光明女神蝶"}
APPROVED = set(range(1, 126)) | {126, 127, 130, 151, 170}
COUNTS = {"approved": 130, "pending_review": 4, "to_create": 76}
IDENTITY = "displayOrder categoryOrder category categoryName animalId levelId name".split()
LOCATION = {"approved": "冻结包内", "pending_review": "外部 Stage4.1 样例包", "to_create": "空位"}


def check(test, note):
    if not test:
        raise ValueError(f"资源核验失败 {note}")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def parse_checksums(raw):
    rows = [line.split("  ", 1) for line in raw.decode("utf-8-sig").splitlines() if line]
    table = {path: digest for digest, path in rows}
    check(len(rows) == len(table), "清单重复路径")
    return table


def csv_row(r, labels):
    px, hd, sh = r["pixel"], r["hd"] or {}, r["shadow"] or {}
    return [str(r["displayOrder"]), r["categoryName"], str(r["categoryOrder"]), r["name"],
            r["animalId"], r["levelId"], labels[r["status"]], LOCATION[r["status"]], px["file"],
            hd.get("file") or hd.get("externalFile", ""), sh.get("file") or sh.get("externalFile", ""),
            px["sha256"], hd.get("sha256", ""), sh.get("sha256", ""), hd.get("alphaSha256", "")]


def dump(obj):
    return (json.dumps(obj, ensure_ascii=False, indent=2) + "\n").encode()


def png(data, rel, expected, size):
    with Image.open(io.BytesIO(data)) as im:
        check(im.format == "PNG" and im.size == tuple(size), rel)
        if "/pixels/" not in rel:
            check(im.mode == "RGBA", rel)
        rgba = im.convert("RGBA")
    alpha = rgba.getchannel("A")
    lo, hi = alpha.getextrema()
    check(lo == 0 and hi >= 253, rel)
    a = alpha.tobytes()
    meta = dict(file=rel, sha256=sha(data), bytes=len(data), width=im.width,
                height=im.height, alphaSha256=sha(a))
    for key in ("sha256", "bytes", "width", "height", "alphaSha256"):
        if key in expected:
            check(expected[key] == meta[key], (key, rel))
    # Original v1410 art-build.mjs uses alpha >= 12 only when measuring the source masters.
    meta["alphaCutoff"] = 12 if "/masters/" in rel else 1
    x, y, right, bottom = alpha.point([int(i >= meta["alphaCutoff"]) for i in range(256)]).getbbox()
    meta["visible"] = [x, y, right - x, bottom - y]
    meta["margins"] = [x, y, im.width - right, im.height - bottom]
    if rel.endswith("-shadow.png"):
        colors = rgba.getcolors(im.width * im.height)
        visible = sorted({f"#{r:02X}{g:02X}{b:02X}" for _, (r, g, b, t) in colors if t})
        meta["shadowColorCount"] = len(visible)
        meta["shadowColors"] = visible[:8]
    return meta, a


def build(root, target):
    base, historical = root / DATASET, root / "v120-stage4.1-art-review"
    for src in (base, historical):
        check(not target.is_relative_to(src.resolve()), "输出目录与源目录冲突")
    staged = {}

    def stage(path, data):
        check(path not in staged and (target / path).resolve().is_relative_to(target), path)
        staged[path] = data

    checksums = (base / "SHA256SUMS.txt").read_bytes()
    check(sha(checksums) == FROZEN_SHA, "冻结摘要")
    frozen = parse_checksums(checksums)

    def read(path):
        data = (base / path).read_bytes()
        check(sha(data) == frozen[path], path)
        return data

    for rel in frozen:
        read(rel)
    levels = json.loads(read("index.json"))["levels"]
    index = json.loads(read("gallery/index.json"))
    check(index["sourceIndexSha256"] == frozen["content/index.json"], "来源索引")
    rows = [index["byAnimalId"][x["animalId"]] for x in levels]
    check(len(rows) == len(index["byAnimalId"]) == 210, "图鉴数量")
    check(Counter(r["status"] for r in rows) == index["counts"] == COUNTS, "验收状态")
    categories = {x["category"]: x["categoryName"] for x in levels}
    check(len(categories) == 7, "分类数")
    for category in categories:
        ordered = [r["categoryOrder"] for r in rows if r["category"] == category]
        check(sorted(ordered) == list(range(1, 31)), category)
    for key in ("animalId", "levelId", "id"):
        check(len({x[key] for x in levels if x[key]}) == 210, key)
    tables = {"gallery-210.csv": rows, "stage4-80.csv": [r for r in rows if r["status"] != "approved"],
              "pending-4.csv": [r for r in rows if r["status"] == "pending_review"],
              "to-create-76.csv": [r for r in rows if r["status"] == "to_create"]}
    stage("gallery/index.json", read("gallery/index.json"))
    for file, selected in tables.items():
        path = "gallery/" + file
        raw = read(path)
        lines = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"))))
        check(lines[1:] == [csv_row(r, index["statusLabels"]) for r in selected], file)
        stage(path, raw)

    archive = root / index["externalPackage"]
    check(sha(archive.read_bytes()) == ARCHIVE_SHA, archive.name)
    old_files = {}
    with zipfile.ZipFile(archive) as z:
        original = z.read("SHA256SUMS.txt")
        check(original == (historical / "SHA256SUMS.txt").read_bytes(), "旧包清单")
        for path, expected in parse_checksums(original).items():
            if path.startswith("art/"):
                data = z.read(path)
                check(sha(data) == expected and data == (historical / path).read_bytes(), path)
                old_files[path] = data
    check(sha(old_files["art/manifest.json"]) == index["externalManifestSha256"], "旧版图鉴索引")
    art = json.loads(old_files["art/manifest.json"])
    check(art["status"] == "review" and art["stage"] == "4.1", "旧版状态")
    old = {x["id"]: x for x in art["art"]}
    check(len(old) == len(art["art"]) == 6, "样例与场景数量")

    def restore(item, field):
        ref = item[field]
        rel = "art/" + ref["file"]
        data = old_files[rel]
        meta, _ = png(data, rel, ref, item["sourceSize" if field == "master" else "size"])
        check(meta["visible"] == item["alphaBounds" if field == "master" else "visible"], rel)
        stage(rel, data)
        return meta

    animals, scenes, audit = [], [], []
    for n, (source, row) in enumerate(zip(levels, rows), 1):
        code = source["id"]
        check(n == source["displayOrder"] and all(row[k] == source[k] for k in IDENTITY), code)
        state = "approved" if n in APPROVED else "pending_review" if n in PENDING else "to_create"
        check(row["status"] == state, code)
        entry = {k: source[k] for k in IDENTITY + ["id", "V2", "label"]}
        entry.update(status=state, hd=None, shadow=None, master=None)
        sample = old.get(code)
        check(bool(sample) == (n in PENDING), code)
        if sample:
            check(sample["order"] == n and sample["name"] == PENDING[n] == source["name"]
                  and all(source[k] == sample[k] for k in ("animalId", "levelId"))
                  and source["fingerprint"] == sample["levelFingerprint"], code)
            entry["master"] = restore(sample, "master")
        alphas = {}
        for field, suffix in [("pixel", ".png"), ("hd", "-hd.png"), ("shadow", "-shadow.png")]:
            ref = row[field]
            if field != "pixel" and state == "to_create":
                check(ref is None and field not in source["art"], code)
                continue
            folder = "pixels" if field == "pixel" else "animals"
            dest = f"art/{folder}/{code}{suffix}"
            if "file" in ref:
                src = source["art"][field]
                check(src["file"] == ref["file"] and src["sha256"] == ref["sha256"], code)
                data = read(ref["file"])
            else:
                check(sample and dest == ref["externalFile"], code)
                data = old_files[dest]
            if sample:
                prev = sample[{"pixel": "pixel", "hd": "render", "shadow": "previewMask"}[field]]
                check(dest == "art/" + prev["file"] and old_files[dest] == data
                      and prev["sha256"] == sha(data) and prev["bytes"] == len(data), code)
            size = (source["width"], source["height"]) if field == "pixel" else (512, 512)
            entry[field], alphas[field] = png(data, dest, ref, size)
            stage(dest, data)
        if entry["hd"]:
            check(alphas["hd"] == alphas["shadow"], code)
            if sample:
                hd = entry["hd"]
                check(hd["visible"] == sample["visible"] and hd["alphaSha256"] == sample["alphaSha256"]
                      and min(hd["margins"]) > 0 and entry["shadow"]["shadowColors"] == ["#2B4056"], code)
        animals.append(entry)
        audit.append(dict(id=code, displayOrder=n, name=entry["name"], status=state, source=row,
                          identicalAlpha=bool(entry["hd"]) or None, delivered=entry))

    for code in ("prehistoric", "insect"):
        item = old[code]
        check(categories[code] == item["family"], code)
        scenes.append(dict(id=code, name=item["name"], category=code, categoryName=item["family"],
                           status="pending_review", render=restore(item, "render"), master=restore(item, "master")))
    manifest = dict(stage="4.1", dataset=DATASET, counts=COUNTS, statusLabels=index["statusLabels"],
                    animals=animals, scenes=scenes)
    stage("art/manifest.json", dump(manifest))
    summary = dict(dataset=DATASET, frozenChecksumsSha256=FROZEN_SHA, verifiedBaselineFiles=len(frozen),
                   externalPackage=archive.name, externalPackageSha256=ARCHIVE_SHA,
                   externalManifestSha256=index["externalManifestSha256"], verifiedOldArtFiles=len(old_files),
                   gallerySha256={path: frozen[path] for path in staged if path.startswith("gallery/")},
                   manifestSha256=sha(staged["art/manifest.json"]), counts=COUNTS, alphaPairs=134)
    stage("reports/asset-check.json", dump(dict(summary=summary, animals=audit, scenes=scenes)))
    stage("reports/assets.md", report(summary, animals, scenes).encode())
    for path, data in staged.items():
        out = target / path
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(data)
        check(out.read_bytes() == data, path)
    print(json.dumps(summary, ensure_ascii=False, indent=2))


def report(summary, animals, scenes):
    lines = [
        "# 图鉴资源技术核验",
        "",
        "本轮恢复旧版四组动物样例及两座场景浮岛，均待策划人工验收。所有 PNG 直接复制源文件，未经重绘、缩放或重新编码。",
        "",
        "## 来源与保护",
        "",
        f"- 冻结数据集 {DATASET} 的 SHA256SUMS.txt 摘要为 {FROZEN_SHA}，清单内 {summary['verifiedBaselineFiles']} 份文件逐项匹配。",
        f"- 旧样例包 {summary['externalPackage']} 的 SHA-256 为 {ARCHIVE_SHA}，包中 art 目录下 {summary['verifiedOldArtFiles']} 份文件与外部工作副本及旧包清单一致。",
        f"- 原样例索引摘要为 {summary['externalManifestSha256']}，与冻结图鉴索引一致。",
        "- gallery 目录五份清单原样保留，其中的路径以历史源包为基准。本次交付路径请读取 art/manifest.json，路径均相对解压根目录。",
        "- 图鉴索引与四张分表逐行核对。210 个动物 ID、关卡 ID 和资源 ID 各自唯一，七类各 30 种，关号、类内序号、名称、分类和制作状态一致。",
        "",
        "## 技术结果",
        "",
        "- 210 张原生像素图及 130 组已验收原画、剪影均与冻结文件逐字节一致。76 个待制作条目的原画和剪影路径均为空。",
        "- 130 组已验收资源及 4 组待验样例均为 512 × 512 透明 RGBA PNG。逐组直接比较原画与剪影的 262,144 个透明度值，134 组均无差异。",
        "- 四组样例剪影所有非透明像素均为 #2B4056。下表边距依次为左、上、右、下，以透明度大于零的可见边界计，单位为像素。技术校验不替代物种形象及风格验收。",
        "",
        "| 关号 | 动物 | 资源 ID | 透明边距 | 原画 SHA-256 | 剪影 SHA-256 |",
        "|---:|---|---|---|---|---|",
    ]
    for r in animals:
        if r["status"] == "pending_review":
            lines.append(f"| {r['displayOrder']} | {r['name']} | {r['id']} | {r['hd']['margins']} | {r['hd']['sha256']} | {r['shadow']['sha256']} |")
    lines += ["", "## 场景与母版", ""]
    for s in scenes:
        meta = s["render"]
        lines.append(f"- {s['name']}，{meta['width']} × {meta['height']}，SHA-256 为 {meta['sha256']}。")
    lines += ["", "四个动物样例及两个场景的源母版保存在 art/masters。逐项来源路径、摘要、透明度摘要、可见区域和剪影颜色详见 asset-check.json。", ""]
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", type=Path)
    parser.add_argument("--root", type=Path, default=Path("D:/AnimalCatcher"))
    args = parser.parse_args()
    build(args.root.resolve(), args.target.resolve())
