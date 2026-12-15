"""Read-only verification of animal-catcher-210-art-v1.2.0-final. Python 3.9+ and Pillow."""
import argparse
import csv
import hashlib
import json
from collections import Counter
from pathlib import Path

EXPECTED_MANIFEST = "6c74a5edc584cc00459c7fd11ddb4c1da31ff98edf18c37e3cd10b47ad636464"
BASELINE = "animal-catcher-210-art-v1.2.0-final"
CATEGORIES = {
    "domestic": "家养动物", "forest": "森林动物", "grassland": "草原动物", "ocean": "海洋动物",
    "zoo": "动物园", "prehistoric": "史前动物", "insect": "昆虫王国",
}
NO_EDIT = {128, 149, 152, 175}


def check(ok, msg):
    if not ok:
        raise ValueError("校验失败 " + str(msg))


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def read(p):
    return json.loads(p.read_bytes())


def checksum_audit(folder):
    sums = folder / "SHA256SUMS.txt"
    seen = set()
    for line in sums.read_text("utf-8").splitlines():
        expected, rel = line.split("  ", 1)
        file = folder / rel
        check(file.resolve().is_relative_to(folder) and file.is_file() and rel not in seen, rel)
        check(expected == digest(file), "SHA-256 " + rel)
        seen.add(rel)
    check(digest(folder / "art/manifest.json") == EXPECTED_MANIFEST, "冻结清单身份")
    for rel in ("art/manifest.json", "gallery/index.json", "gallery/gallery-210.csv", "gallery/islands.csv",
                "verify.py", "REPORT.md", "FREEZE.md", "reports/sources.json", "reports/validation.json"):
        check(rel in seen, rel)
    for p in (folder / "art").rglob("*"):
        if p.is_file() and p.suffix.lower() in (".webp", ".png", ".json"):
            check(p.relative_to(folder).as_posix() in seen, p)
    return len(seen)


def cohort(n):
    if n in NO_EDIT:
        return "Stage4.1"
    if n <= 125 or n in {126, 127, 130, 151, 170}:
        return "原130组"
    return "Stage4.2"


ANIMAL_HEADER = ["全局关号", "动物ID", "关卡ID", "资源ID", "名称", "分类ID", "分类", "类内序号",
                 "V2", "难度", "资源来源", "验收状态", "高清原画", "未解锁剪影", "原生像素画", "浮岛",
                 "原画SHA256", "剪影SHA256", "像素画SHA256", "原画与剪影透明度SHA256", "浮岛SHA256"]
SCENE_HEADER = ["分类ID", "分类", "场景名称", "展示文件", "宽", "高", "字节", "SHA256", "验收状态"]


def rows_for_tables(manifest):
    islands = {s["id"]: s["render"] for s in manifest["scenes"]}
    rows = [ANIMAL_HEADER]
    for a in manifest["animals"]:
        hd, sh, px = a["hd"], a["shadow"], a["pixel"]
        scene = islands[a["category"]]
        row = [a["displayOrder"], a["animalId"], a["levelId"], a["id"], a["name"], a["category"],
               a["categoryName"], a["categoryOrder"], a["V2"], a["label"], cohort(a["displayOrder"]), "已验收并冻结",
               hd["file"], sh["file"], px["file"], scene["file"], hd["sha256"], sh["sha256"],
               px["sha256"], hd["alphaSha256"], scene["sha256"]]
        rows.append(list(map(str, row)))
    scene_rows = [SCENE_HEADER]
    for s in manifest["scenes"]:
        r = s["render"]
        row = [s["category"], s["categoryName"], s["name"], r["file"], r["width"], r["height"], r["bytes"],
               r["sha256"], "已验收并冻结"]
        scene_rows.append(list(map(str, row)))
    return {"gallery/gallery-210.csv": rows, "gallery/islands.csv": scene_rows}


def build_registry(manifest):
    rows, islands = manifest["animals"], manifest["scenes"]
    return dict(version="1.2.0", stage="4.3", baseline=BASELINE, dataset=manifest["dataset"], status="approved",
                totals=dict(animals=210, islands=7), byAnimalId={a["animalId"]: a for a in rows},
                byLevelId={a["levelId"]: a["animalId"] for a in rows},
                byDisplayOrder=[a["animalId"] for a in rows],
                categories={key: dict(categoryName=name, island=next(s for s in islands if s["category"] == key),
                                      animalIds=[r["animalId"] for r in sorted(rows, key=lambda r: r["categoryOrder"])
                                                 if r["category"] == key]) for key, name in CATEGORIES.items()})


def deep_audit(folder):
    from PIL import Image

    check(digest(folder / "art/manifest.json") == EXPECTED_MANIFEST, "冻结资产索引摘要")
    data = read(folder / "art/manifest.json")
    rows, islands = data["animals"], data["scenes"]
    check(data["baseline"] == BASELINE and data["status"] == "approved", BASELINE)
    check(len(rows) == data["counts"]["approved"] == 210 and len(islands) == 7, "资源总量")
    check(read(folder / "gallery/index.json") == build_registry(data), "图鉴登记表")
    for rel, expected in rows_for_tables(data).items():
        with (folder / rel).open(encoding="utf-8-sig", newline="") as f:
            check(list(csv.reader(f)) == expected, rel)
    check([s["id"] for s in islands] == list(CATEGORIES), "分类与浮岛")
    for name in ("animalId", "levelId", "name", "id"):
        check(len({r[name] for r in rows if r[name]}) == len(rows), "重复或缺失 " + name)
    check([a["displayOrder"] for a in rows] == list(range(1, 211)), "关号顺序")
    for key, name in CATEGORIES.items():
        cat = [r for r in rows if r["category"] == key]
        check([a["categoryOrder"] for a in cat] == list(range(1, 31)), name)
        check(all(a["categoryName"] == name for a in cat), name)
    files = set()
    hashes = set()
    totals = Counter()
    silhouettes = set()

    def inspect(ref, kind, expected):
        rel = ref["file"]
        check(rel == expected and rel not in files, "图像路径 " + rel)
        files.add(rel)
        file = folder / rel
        check(file.is_file() and not file.is_symlink() and file.stat().st_size == ref["bytes"], file)
        checksum = digest(file)
        check(checksum == ref["sha256"] and checksum not in hashes, "重复或被修改 " + rel)
        hashes.add(checksum)
        totals[kind] += ref["bytes"]
        fmt = "PNG" if file.suffix == ".png" else "WEBP"
        if fmt == "PNG":
            with file.open("rb") as f:
                check(f.read(26)[24:26] == b"\x08\x06", "8 位 RGBA " + rel)
            with Image.open(file) as im:
                im.verify()
        with Image.open(file) as im:
            check(im.format == fmt and im.mode == "RGBA" and im.n_frames == 1, rel)
            check(im.size == (ref["width"], ref["height"]), "尺寸 " + rel)
            alpha = im.getchannel("A")
            plane = alpha.tobytes()
            check(alpha.getextrema()[0] == 0 and alpha.getextrema()[1] >= 253, "透明通道 " + rel)
            check(hashlib.sha256(plane).hexdigest() == ref["alphaSha256"], "透明度摘要 " + rel)
            if kind in ("hd", "shadow"):
                check(im.size == (512, 512) and min(ref["margins"]) > 0, "图鉴尺寸或边界 " + rel)
                x, y, right, bottom = alpha.getbbox()
                check([x, y, 512 - right, 512 - bottom] == ref["margins"], "留白 " + rel)
            if kind == "shadow":
                colors = {f"#{r:02X}{g:02X}{b:02X}" for _, (r, g, b, a) in im.getcolors(512*512) if a}
                check(len(colors) == ref["shadowColorCount"] and sorted(colors)[:8] == ref["shadowColors"], rel)
            return plane

    for a in rows:
        check(a["status"] == "approved", a["animalId"])
        key = a["id"]
        inspect(a["pixel"], "pixel", f"art/pixels/{key}.png")
        px = inspect(a["hd"], "hd", f"art/animals/{key}-hd.png")
        py = inspect(a["shadow"], "shadow", f"art/animals/{key}-shadow.png")
        check(px == py, "原画与剪影轮廓 " + key)
        check(a["hd"]["alphaSha256"] not in silhouettes, "重复轮廓 " + key)
        silhouettes.add(a["hd"]["alphaSha256"])
        if cohort(a["displayOrder"]) != "原130组":
            check(a["shadow"]["shadowColors"] == ["#2B4056"], key)
    for s in islands:
        category = s["id"]
        check(s["status"] == "approved" and s["category"] == category and s["categoryName"] == CATEGORIES[category], s)
        ext = ".png" if category in ("prehistoric", "insect") else ".webp"
        inspect(s["render"], "islands", f"art/islands/{category}{ext}")
    delivered = {p.relative_to(folder).as_posix() for p in (folder / "art").rglob("*")
                 if p.is_file() and not p.name.startswith(".") and p.name.lower() != "thumbs.db"}
    check(files | {"art/manifest.json"} == delivered and len(files) == 637, "图像文件清单")
    return dict(hd=210, shadow=210, pixel=210, islands=7, uniqueAssetPaths=len(files), uniqueContents=len(hashes),
                allIdsUnique=True, approved=210, pending=0, placeholders=0, brokenReferences=0,
                byCategory=Counter(r["category"] for r in rows), byOrigin=Counter(cohort(r["displayOrder"]) for r in rows),
                alphaComparisons=512*512*210, alphaDifferences=0, bytesByType=totals, totalBytes=sum(totals.values()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--hash-only", action="store_true", help="只执行文件摘要核验，无需 Pillow")
    args = parser.parse_args()
    base = Path(__file__).resolve().parent
    print("SHA-256 OK", checksum_audit(base))
    if not args.hash_only:
        result = deep_audit(base)
        check(result == read(base / "reports/validation.json"), "复验结果不一致")
        print("PASS", BASELINE, json.dumps(result, ensure_ascii=False))
