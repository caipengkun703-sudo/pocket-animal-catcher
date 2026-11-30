"""Compare the unchanged offline product with the original V0.23.8 release archive."""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
RELEASE_SHA256 = "fd563caf8c68e62ef525faee5f1716c01fc7deb2d07576f373379a61766cbf61"
AREAS = ("assets", "campaign", "editor", "examples", "game", "levels", "packages", "public", "tests")


def digest(path):
    with path.open("rb") as src:
        h = hashlib.sha256()
        while chunk := src.read(1024 * 1024):
            h.update(chunk)
        return h.hexdigest()


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("archive", type=Path)
args = parser.parse_args()
if digest(args.archive) != RELEASE_SHA256:
    raise SystemExit("V0.23.8 archive checksum differs from release")
current = {p.relative_to(ROOT).as_posix() for area in AREAS for p in (ROOT / area).rglob("*") if p.is_file()}
counts = {}
with ZipFile(args.archive) as archive:
    entries = {p for p in archive.namelist() if p.split("/")[0] in AREAS and not p.endswith("/")}
    if current != entries:
        raise SystemExit(f"File set changed: {sorted(current ^ entries)}")
    for p in sorted(current):
        if hashlib.sha256(archive.read(p)).hexdigest() != digest(ROOT / p):
            raise SystemExit(f"Content changed: {p}")
        area = p.split("/")[0]
        counts[area] = counts.get(area, 0) + 1
print(json.dumps({"baseline": args.archive.name, "archiveSHA256": RELEASE_SHA256,
                  "sourceCommit": "64776f72d73f68a769c3e5348851f639821759eb",
                  "checkedFiles": len(current), "directories": counts, "differentFiles": 0}, indent=2))
