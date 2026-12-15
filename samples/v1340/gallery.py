"""Stage4 gallery inventory. Only data approved with Stage3.3 is included."""
import argparse
import csv
import hashlib
import io
import json
import os
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

INDEX = "5e53b3d4d306734aced88e31c99da3252f44bcf8e628deab2fbe10c4b6f53879"
REPORTS = {
    "gallery-210.csv": "12300448e2786f6ac010a632cca05096de9b888a263ec3585b9326eba9efcdba",
    "stage4-80.csv": "1901c395f992a49b414f7e867ec9a5bc51a958dbbbbd3dba543917f773075f27",
    "gallery-status.json": "89dd8141cb3b56b7699fc56cf5f5d8c16305d501211f84db9c0bf1343a55c643",
}
LABEL = {"approved": "已验收，原样保留", "pending_review": "Stage4.1 样例待人工验收", "to_create": "待制作"}
APPROVED = set(range(1, 126)) | {126, 127, 130, 151, 170}
PENDING = {128: "迅猛龙", 149: "猛犸象", 152: "蜜蜂", 175: "光明女神蝶"}


def check(ok, key):
    if not ok:
        raise ValueError(f"Gallery data mismatch: {key}")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def verified(path, digest):
    data = path.read_bytes()
    check(sha(data) == digest, path)
    return data


def inspect(root, ref, size, external=False):
    data = verified(root / ref["file"], ref["sha256"])
    with Image.open(io.BytesIO(data)) as img:
        check(img.format == "PNG" and img.size == size, ref["file"])
        if size == (512, 512):
            check(img.mode == "RGBA", ref["file"])
        alpha = img.convert("RGBA").getchannel("A")
        low, high = alpha.getextrema()
        check(low == 0 and high >= (253 if size == (512, 512) else 255), ref["file"])
        key, prefix = ("externalFile", "art/") if external else ("file", "content/")
        return {key: prefix + ref["file"], "sha256": ref["sha256"],
                "width": img.width, "height": img.height, "alphaSha256": sha(alpha.tobytes())}


def json_save(path, data):
    path.write_bytes((json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode())


def csv_save(path, items):
    fields = ["全局关号", "分类", "类内序号", "名称", "动物ID", "关卡ID", "图鉴状态", "原画及剪影位置",
              "原生像素图", "高清原画", "未解锁剪影或预览剪影", "原生图SHA256", "高清SHA256",
              "剪影SHA256", "高清与剪影共同透明度SHA256"]
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(fields)
        for r in items:
            px, hd, sh = r["pixel"], r["hd"] or {}, r["shadow"] or {}
            loc = {"approved": "冻结包内", "pending_review": "外部 Stage4.1 样例包", "to_create": "空位"}[r["status"]]
            writer.writerow([r["displayOrder"], r["categoryName"], r["categoryOrder"], r["name"],
                             r["animalId"], r["levelId"], LABEL[r["status"]], loc, px["file"],
                             hd.get("file") or hd.get("externalFile"), sh.get("file") or sh.get("externalFile"),
                             px["sha256"], hd.get("sha256"), sh.get("sha256"), hd.get("alphaSha256")])
    with path.open("r", encoding="utf-8-sig", newline="") as stream:
        data = list(csv.DictReader(stream))
    check([r["动物ID"] for r in data] == [r["animalId"] for r in items], path)


def build(content, target, review, stage41):
    src = json.loads(verified(content / "index.json", INDEX))
    refs = {f: verified(review / "reports" / f, digest) for f, digest in REPORTS.items()}
    status = json.loads(refs["gallery-status.json"])
    src41 = json.loads(verified(stage41 / "art/manifest.json", status["source41Digest"]))
    check(src41["indexSha256"] == src["sourceIndex"]["sha256"] and src41["base"] == src["baseline"], "Stage4.1 source")
    check(src41["stage"] == "4.1" and src41["status"] == "review", "Stage4.1 status")
    samples = {s["animalId"]: s for s in src41["art"] if "animalId" in s}
    check(len(samples) == 4 and status["reusePendingReview"] == list(PENDING), "Stage4.1 sample count")

    def table(name):
        return list(csv.DictReader(io.StringIO(refs[name].decode("utf-8-sig"))))
    csv210, csv80 = table("gallery-210.csv"), table("stage4-80.csv")
    check(len(src["levels"]) == len(csv210) == 210, "catalog count")
    check(csv80 == [r for r in csv210 if int(r["全局关号"]) not in APPROVED], "Stage4 scope")

    records = {}
    for order, (level, previous) in enumerate(zip(src["levels"], csv210), 1):
        row = {k: level[k] for k in ("animalId", "levelId", "name", "displayOrder",
                                     "category", "categoryName", "categoryOrder")}
        key = row["animalId"]
        check(key not in records and row["displayOrder"] == order, key)
        for dst, cn in [("animalId", "动物ID"), ("levelId", "关卡ID"), ("name", "名称"),
                        ("displayOrder", "全局关号"), ("categoryName", "分类"), ("categoryOrder", "类内序号")]:
            check(str(row[dst]) == previous[cn], (key, cn))
        art = level["art"]
        pixel = inspect(content, art["pixel"], (level["width"], level["height"]))
        check(pixel["sha256"] == previous["关卡原生图SHA256"], key)
        check(("hd" in art) == ("shadow" in art) == (order in APPROVED), key)
        check((key in samples) == (order in PENDING), key)
        hd = shadow = None
        if order in APPROVED:
            tag = "approved"
            hd, shadow = (inspect(content, art[k], (512, 512)) for k in ("hd", "shadow"))
        elif order in PENDING:
            tag = "pending_review"
            ref = samples[key]
            check(ref["levelFingerprint"] == level["fingerprint"] and ref["levelId"] == level["levelId"], key)
            check(ref["name"] == row["name"] == PENDING[order] and ref["order"] == order, key)
            check(ref["pixel"]["sha256"] == pixel["sha256"] and ref["id"] == level["id"], key)
            hd, shadow = (inspect(stage41 / "art", ref[k], (512, 512), True) for k in ("render", "previewMask"))
            check(hd["alphaSha256"] == ref["alphaSha256"], key)
        else:
            tag = "to_create"
        if hd is not None:
            check(hd["alphaSha256"] == shadow["alphaSha256"], key)
        check((hd or {}).get("sha256", "") == previous["高清SHA256"], key)
        check((shadow or {}).get("sha256", "") == previous["剪影或预览剪影SHA256"], key)
        if order > 175:
            check(tag == "to_create", key)
        records[key] = dict(row, status=tag, pixel=pixel, hd=hd, shadow=shadow)

    rows = list(records.values())
    check(len({r["levelId"] for r in rows}) == 210, "levelId")
    counts = dict(Counter(r["status"] for r in rows))
    check(counts == {"approved": 130, "pending_review": 4, "to_create": 76}, counts)
    check(status["protected"] == 130 and status["scope"] == 80 and status["notYetMade"] == 76, status)
    categories = []
    for group in src["categories"]:
        subset = [r for r in rows if r["category"] == group["code"]]
        check([r["displayOrder"] for r in subset] == group["displayOrders"], group["code"])
        check([r["categoryOrder"] for r in subset] == list(range(1, 31)), group["code"])
        categories.append(dict(code=group["code"], name=group["name"],
                               **{tag: sum(r["status"] == tag for r in subset) for tag in LABEL}))
    check(len(categories) == 7, "categories")
    target.mkdir(parents=True, exist_ok=True)
    json_save(target / "index.json", {
        "version": "1.2.0", "stage": "3.4", "sourceIndexSha256": INDEX, "statusLabels": LABEL,
        "externalPackage": "pocket-animal-catcher-v1.2.0-stage4.1-art-review.zip",
        "externalManifestSha256": status["source41Digest"], "counts": counts, "byAnimalId": records})
    check(json.loads((target / "index.json").read_bytes())["byAnimalId"] == records, "index readback")
    csv_save(target / "gallery-210.csv", rows)
    csv_save(target / "stage4-80.csv", [r for r in rows if r["status"] != "approved"])
    csv_save(target / "pending-4.csv", [r for r in rows if r["status"] == "pending_review"])
    csv_save(target / "to-create-76.csv", [r for r in rows if r["status"] == "to_create"])
    json_save(target / "validation.json", {
        "stage33IndexSha256": INDEX, "stage33Reports": REPORTS,
        "stage41ManifestSha256": status["source41Digest"], "verifiedRows": len(rows),
        "counts": counts, "categories": categories, "verifiedInternalPixelPng": 210,
        "verifiedInternalPairs": 130, "verifiedExternalPreviewPairs": 4, "pairsIncluded": 130,
        "pairFormat": "512x512 RGBA PNG", "checks": ["identity", "displayOrder", "categoryOrder",
        "presence", "sha256", "decodedDimensions", "alphaChannelEquality", "csvReadback", "indexReadback"],
        "missingRequiredFiles": 0, "result": "PASS"})
    lines = [
        "# Stage4 图鉴资源制作清单",
        "",
        "关卡像素画已验收。图鉴按动物 ID 关联，保持关卡原顺序。每组由高清原画和对应剪影组成。",
        "",
        "|分类|已验收保留|样例待验收|待制作|合计|",
        "|---|---:|---:|---:|---:|"]
    lines += [f"|{g['name']}|{g['approved']}|{g['pending_review']}|{g['to_create']}|30|" for g in categories]
    lines += [
        "|总计|130|4|76|210|",
        "",
        "- `gallery-210.csv` 为全部 210 种动物总表。`index.json` 的 `byAnimalId` 可直接按 ID 查找。",
        "- `stage4-80.csv` 列出 80 组后续需求。`pending-4.csv` 单列迅猛龙、猛犸象、蜜蜂和光明女神蝶，已有样例，待人工确认。",
        "- `to-create-76.csv` 列出尚需制作的 76 组，其中 41 组来自第 126—175 关，35 组来自第 176—210 关。未制作的原画和剪影在 JSON 中均为 null，在 CSV 中留空。",
        "",
        "`pixel`、`hd`、`shadow` 对应原生图、高清原画和剪影。`file` 从本冻结包根目录定位，`externalFile` 仅从原 Stage4.1 样例包解压根目录定位。4 组外部样例的剪影是预览稿，未随本包交付，未纳入已验收资源。",
        "",
        "本轮逐一对照 Stage3.3 的清单与哈希。包内 130 组、外部 4 组预览均已读取实物，确认原画和剪影均为 512×512 RGBA PNG，逐像素透明度相同。`validation.json` 记录核验范围。文件校验结果不代替人工美术验收。",
    ]
    (target / "README.md").write_bytes(("\n".join(lines) + "\n").encode())
    print("Stage4 gallery verification PASS", counts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, nargs="?")
    parser.add_argument("--store", type=Path, default=Path(os.getenv("POCKET_DELIVERIES", "D:/AnimalCatcher")))
    parser.add_argument("--test", action="store_true")
    args = parser.parse_args()
    src33 = args.store / "v120-stage3.3-review"
    src41 = args.store / "v120-stage4.1-art-review"
    if args.test:
        with TemporaryDirectory(prefix="animal-gallery34-") as tmp:
            build(src33 / "candidate-210", Path(tmp), src33, src41)
    elif args.root:
        build(args.root / "content", args.root / "gallery", src33, src41)
    else:
        parser.error("supply the freeze root or --test")
