"""Decode and compare the 250 delivered pictures against their approved source artwork."""
import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument("source", type=Path)
parser.add_argument("build", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
root = args.source
catalog = json.loads((root / "assets/cartoon-gallery/catalog.json").read_bytes())["animals"]
zoo = json.loads((root / "campaign/v0300/stage2/roster.json").read_bytes())["animals"]
animals = [(a["animalId"], a["categoryId"], root / "assets/cartoon-gallery" / a["animalId"]) for a in catalog]
animals.extend((a["animalId"], "zoo", root / "assets" / ("zoo-stage1" if a["sample"] else "zoo-stage2") / a["animalId"]) for a in zoo)
assert len(animals) == len(set(animal for animal, _, _ in animals)) == 125
groups = {}
rows = []
for animal, group, folder in animals:
    groups[group] = groups.get(group, 0) + 1
    for role in ("collection", "silhouette"):
        matches = list(args.build.glob("*/" + animal + "-" + role + ".png"))
        assert len(matches) == 1, (animal, role, matches)
        with Image.open(folder / (role + ".png")) as original, Image.open(matches[0]) as built:
            assert original.size == built.size == (512, 512), (animal, role)
            expected = original.convert("RGBA").tobytes()
            actual = built.convert("RGBA").tobytes()
            assert expected == actual, (animal, role)
        rows.append({"animalId": animal, "category": group, "role": role, "file": matches[0].relative_to(args.build).as_posix(), "rgbaSha256": hashlib.sha256(actual).hexdigest()})
assert sorted(groups.values()) == [25] * 5 and len(rows) == 250
report = {"animals": len(animals), "categories": groups, "filesChecked": len(rows), "pixelsCompared": len(rows) * 512 * 512, "differentPixels": 0, "buildGameJsSha256": hashlib.sha256((args.build / "game.js").read_bytes()).hexdigest(), "rows": rows}
args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
print(f"{len(rows)} gallery assets, {report['pixelsCompared']:,} pixels matched.")
