"""Check the actual 512px PNGs supplied to the WeChat packer against the approved gallery."""
import hashlib
import json
from collections import Counter
from pathlib import Path
from PIL import Image, ImageChops

root = Path(__file__).resolve().parents[2]
game = root / "wechat-minigame"
catalog = json.loads((root / "assets/cartoon-gallery/catalog.json").read_bytes())["animals"]
stages = json.loads((game / "generated/campaign.json").read_bytes())
animals = {a["animalId"]: a for a in catalog}
assert len(animals) == len(stages) == 100
assert {s["animalId"] for s in stages} == animals.keys()
rows = []
missing = []
for stage in stages:
    animal = animals[stage["animalId"]]
    assert all(animal[key] == stage[key] for key in ("categoryId", "name", "displayNumber"))
    row = {"animalId": animal["animalId"], "name": animal["name"], "categoryId": animal["categoryId"], "levelId":stage["levelId"]}
    alphas = []
    for role in ("collection","silhouette"):
        original = root / "assets/cartoon-gallery" / animal["animalId"] / (role+".png")
        actual = game / "dist" / stage[role]
        if not actual.is_file() or not original.is_file():
            missing.append(str(actual))
            continue
        with Image.open(actual) as im, Image.open(original) as source:
            assert im.format == source.format == 'PNG' and im.size == source.size
            rgba = im.convert('RGBA')
            assert rgba.tobytes() == source.convert('RGBA').tobytes(), str(actual)
        assert rgba.size == (512,512)
        alpha = rgba.getchannel("A")
        lo,hi = alpha.getextrema()
        assert lo == 0 and hi > 0
        alphas.append(alpha)
        row[role] = {"path":stage[role],"bytes":actual.stat().st_size,
                     "sha256":hashlib.sha256(actual.read_bytes()).hexdigest()}
    if len(alphas)==2:
        assert ImageChops.difference(*alphas).getbbox() is None, animal["animalId"]
        row["identicalAlpha"] = True
    rows.append(row)
groups = dict(Counter(r["categoryId"] for r in rows))
assert len(groups)==4 and set(groups.values())=={25}
report = {"animals":len(rows),"categories":groups,"missing":missing,"rows":rows}
(root / "docs/v0263/resources/gallery-integrity.json").write_bytes((json.dumps(report,ensure_ascii=False,indent=2)+"\n").encode())
if missing:
    raise SystemExit("Missing art: "+", ".join(missing))
print("100 animals; 200 decoded RGBA images identical to approved artwork; all portrait/silhouette alpha channels match.")
