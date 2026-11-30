"""Audit the immutable content inputs against the specified distribution."""
import hashlib
import json
import sys
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[2]
archive = Path(sys.argv[1])
prefix = "animal-catcher-100-challenges/"
areas = ("campaign/expert100/", "assets/animal-library/", "packages/core/",
         "packages/level-format/", "packages/analysis/", "docs/expert100/",
         "public/expert100/release.json", "game/capture-animation.mjs")
rows = []
with zipfile.ZipFile(archive) as z:
    for name in z.namelist():
        if name.endswith("/") or not name.startswith(prefix):
            continue
        relative = name[len(prefix):]
        if not relative.startswith(areas):
            continue
        digest = hashlib.sha256(z.read(name)).hexdigest()
        if hashlib.sha256((root / relative).read_bytes()).hexdigest() != digest:
            raise ValueError(relative)
        rows.append({"file": relative, "sha256": digest})
with archive.open("rb") as src:
    digest = hashlib.file_digest(src, "sha256").hexdigest()
out = root / "docs/difficulty-v2/baseline.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps({"archive":archive.name,"sha256":digest,"files":rows},ensure_ascii=False),encoding="utf-8")
print("Matched",len(rows),"files from",archive.name,digest)
