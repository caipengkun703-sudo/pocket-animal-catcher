"""Compare the shipped art, proofs, both campaigns, and core rules with the V2 ZIP."""
from hashlib import sha256
from pathlib import Path
import json
import sys
import zipfile

root = Path(__file__).resolve().parents[2]
report = root / "docs/v0238"
areas = ("campaign/expert100/", "campaign/expert100-v2/", "assets/animal-library/",
         "packages/core/", "packages/level-format/", "levels/", "public/expert100/", "public/expert100-v2/")
reference = report / "frozen-files.json"
if len(sys.argv) == 2:
    path = Path(sys.argv[1])
    with path.open("rb") as fp:
        digest = sha256()
        for block in iter(lambda: fp.read(1024 * 1024), b""):
            digest.update(block)
    assert digest.hexdigest() == "4c84ec2afc896d0e07a51bfecf6cbe71d625c55c5cc8286d426a93383be9cec2", "Unexpected V2 baseline archive"
    with zipfile.ZipFile(path) as archive:
        files = {n: sha256(archive.read(n)).hexdigest() for n in archive.namelist()
                 if n.startswith(areas) and not n.endswith("/")}
    assert files
    reference.write_text(json.dumps({"archive": path.name, "sha256": digest.hexdigest(), "files": files},
                                    ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
files = json.loads(reference.read_text(encoding="utf-8"))["files"]
present = {f.relative_to(root).as_posix() for area in areas for f in (root / area).rglob("*") if f.is_file()}
assert present == set(files), "Extra or missing frozen content"
for name, digest in files.items():
    assert sha256((root / name).read_bytes()).hexdigest() == digest, name
def data(name):
    return json.loads((root / name).read_text(encoding="utf-8"))
entries = data("public/expert100-v2/release.json")["payload"]["entries"]
animals = data("assets/animal-library/manifest.json")["animals"]
assert len(entries) == len(animals) == 100
assert {e["animalId"] for e in entries} == {a["animalId"] for a in animals}
assert len({e["levelId"] for e in entries}) == 100
for i, e in enumerate(entries, 1):
    assert e["enabled"] and e["sortOrder"] == i
    assert e["level"] == data(f"campaign/expert100-v2/levels/{i:03}.json")
    assert e["proof"] == data(f"campaign/expert100-v2/proofs/{i:03}.json")
pngs = sum(1 for a in animals for path in a["files"].values() if path.endswith(".png"))
assert pngs == 500
print(json.dumps({"baseline": "ef6989b", "unchangedFiles": len(files), "assetsPNG": pngs,
                  "levels": len(entries), "identicalProofs": 100, "stableAnimalIds": 100}))
