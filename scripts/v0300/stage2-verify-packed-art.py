"""Compare every distributed WeChat PNG with its exact art source after decode."""
import hashlib
import json
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[2]
dist = root / "wechat-minigame/dist"
report = root / "docs/v0300-stage2/integration"
report.mkdir(parents=True, exist_ok=True)
roster = json.loads((root / "campaign/v0300/stage2/roster.json").read_bytes())
old = json.loads((root / "assets/cartoon-gallery/catalog.json").read_bytes())
sources = {a["animalId"]: root / "assets/cartoon-gallery" / a["animalId"] for a in old["animals"]}
for a in roster["animals"]:
    sources[a["animalId"]] = root / "assets" / ("zoo-stage1" if a["sample"] else "zoo-stage2") / a["animalId"]
rows = []
for animal, base in sources.items():
    for role in ("collection", "silhouette"):
        paths = list(dist.glob("*/" + animal + "-" + role + ".png"))
        assert len(paths) == 1, f"{animal}: {role} occurs {len(paths)} times"
        source = base / (role + ".png")
        with Image.open(source) as original, Image.open(paths[0]) as built:
            assert original.size == built.size == (512,512)
            expected = original.convert("RGBA").tobytes()
            actual = built.convert("RGBA").tobytes()
        assert expected == actual, (animal, role)
        rows.append({"animalId":animal, "role":role, "path":paths[0].relative_to(dist).as_posix(),
                     "sourceBytes":source.stat().st_size,"packedBytes":paths[0].stat().st_size,
                     "rgbaSha256":hashlib.sha256(actual).hexdigest()})
out = {"sourceAnimals":len(sources),"pairs":len(rows)//2,"pixelsCompared":len(rows)*512*512,
       "differentPixels":0,"width":512,"height":512,"rows":rows}
(report / "packed-pixels.json").write_text(json.dumps(out,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf8")
print(f"{len(rows)} PNGs, {out['pixelsCompared']:,} RGBA pixels, 0 differences")
