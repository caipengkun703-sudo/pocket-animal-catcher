"""Produce the Stage4.3 art-only registry and byte-preserving copies from verified sources."""
import io
import json
import sys
import zipfile
from pathlib import Path

from PIL import Image

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'v1420/audit'))
import audit

ROOT = Path("D:/AnimalCatcher")
OUTPUT = ROOT / "animal-catcher-210-art-v1.2.0-final"
S42 = ROOT / "v120-stage4.2-review"
S41 = ROOT / "v120-stage4.1-review"
FROZEN = ROOT / audit.DATASET
STABLE = Path.home() / ".codex/worktrees/v110-friend-ranking/pocket-animal-catcher"
UPLOAD = ROOT / "v110-release/wechat-upload"
ARCHIVE = ROOT / "pocket-animal-catcher-v1.2.0-stage4.2-review.zip"
ZIP_SHA = "3f67f07d36cfe98b6c141777d8d226a02c0be04427950910a070e7a7375d178a"
LIST_SHA = "3b9c4135a664238ffe51f4e60507cae1a5ae3167066c272bf40585216607075a"
ISLANDS = {
    "domestic": "assets/rc2/island.webp",
    "forest": "assets/rc2/islands/forest.webp",
    "grassland": "assets/rc2/islands/grassland.webp",
    "ocean": "assets/rc2/islands/ocean.webp",
    "zoo": "assets/rc2/islands/zoo.webp",
}
check, sha, dump = audit.require, audit.sha, audit.encode


def read(p):
    return json.loads(p.read_bytes())


def store(rel, b):
    p = OUTPUT / rel
    check(p.resolve().is_relative_to(OUTPUT), p)
    if p.exists():
        check(p.read_bytes() == b, f"同名文件内容有差异，请保留 {p} 并另核来源")
        return
    p.parent.mkdir(parents=True, exist_ok=True)
    with p.open("xb") as stream:
        stream.write(b)


def source42():
    check(sha(ARCHIVE.read_bytes()) == ZIP_SHA, ARCHIVE)
    checksums = audit.checked_manifest(S42, LIST_SHA)
    with zipfile.ZipFile(ARCHIVE) as z:
        check(len(z.namelist()) == len(checksums) + 1, ARCHIVE)
        check(sha(z.read("SHA256SUMS.txt")) == LIST_SHA, ARCHIVE)
        for rel, expected in checksums.items():
            check(sha(z.read(rel)) == expected, rel)
        return json.loads(z.read("art/manifest.json"))


def islands(latest, production):
    templates = read(audit.REPO/"wechat-minigame/art/rc2/visuals.json")
    stable = read(STABLE/"wechat-minigame/art/rc2/visuals.json")
    check(templates["islands"] == stable["islands"] == ISLANDS, "RC2 岛屿索引")
    paths = production["protected"]["release"]
    result = []
    for category, path in ISLANDS.items():
        rel = "wechat-minigame/art/rc2/textures/" + path.removeprefix("assets/rc2/")
        data = (STABLE / rel).read_bytes()
        inbuild = path + ".bin"
        check(data == (audit.REPO/rel).read_bytes() == (UPLOAD/inbuild).read_bytes(), rel)
        check(sha(data) == paths[inbuild], inbuild)
        file = f"art/islands/{category}.webp"
        name = audit.CATEGORIES[category][0]
        with Image.open(io.BytesIO(data)) as im:
            check(im.format == "WEBP" and im.mode == "RGBA", category)
            alpha = im.getchannel("A")
            render = dict(file=file, sha256=sha(data), bytes=len(data), width=im.width, height=im.height,
                          alphaSha256=sha(alpha.tobytes()))
        result.append(dict(id=category, name=name, category=category, categoryName=name,
                           status="approved", render=render, master=None))
        store(file, data)
    for item in latest["scenes"]:
        check(item["status"] == "approved", item)
        ref = item["render"]
        data = (S42 / ref["file"]).read_bytes()
        check(data == (S41/ref["file"]).read_bytes() and sha(data) == ref["sha256"], ref)
        store(ref["file"], data)
        result.append(item)
    check([r["category"] for r in result] == list(audit.CATEGORIES), "七类浮岛映射")
    return result


def assemble():
    current = source42()
    check(sha((FROZEN/"SHA256SUMS.txt").read_bytes()) == audit.FROZEN_SHA, FROZEN)
    table = dict(line.split("  ", 1)[::-1] for line in (FROZEN/"SHA256SUMS.txt").read_text("utf8").splitlines())
    for file in ("index.json", "reports/production.json"):
        check(sha((FROZEN/file).read_bytes()) == table[file], file)
    levels = read(FROZEN/"index.json")["levels"]
    production = read(FROZEN/"reports/production.json")
    check(len(levels) == len(current["animals"]) == 210, "关卡数")
    check(current["counts"] == audit.COUNTS, current["counts"])
    for r, source in zip(current["animals"], levels):
        check(all(r[k] == source[k] for k in audit.INDEX_KEYS), r["id"])
        for kind in ("pixel", "hd", "shadow"):
            ref = r[kind]
            name = ref["file"]
            b = (S42/name).read_bytes()
            check(sha(b) == ref["sha256"] and len(b) == ref["bytes"], name)
            if kind == "pixel":
                check(ref["sha256"] == source["art"]["pixel"]["sha256"], name)
            store(name, b)
        r["status"] = "approved"
    result = dict(stage="4.3", dataset=audit.DATASET, baseline=OUTPUT.name, version="1.2.0",
                  status="approved", counts=dict(approved=210, pending_review=0, to_create=0),
                  statusLabels={"approved": "已验收并冻结"}, animals=current["animals"],
                  scenes=islands(current, production))
    store("art/manifest.json", dump(result))
    print("210 groups + 7 scenes assembled", OUTPUT / "art/manifest.json")


if __name__ == "__main__":
    assemble()
