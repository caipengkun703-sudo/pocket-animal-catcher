"""Compare protected content and original tests with the exact V0.24.0 delivery ZIP."""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]
BASE_SHA = "16b4c90b3e28ad4c1ca9909a48e3596d486094b55e27b37519a53654b202e425"
DIRECTORIES = ("assets/animal-library", "campaign", "levels", "public/expert100", "public/expert100-v2",
               "examples", "packages/core", "packages/level-format", "packages/analysis")
TESTS = ("tests", "backend/tests")

def digest(stream):
    return hashlib.file_digest(stream, "sha256").hexdigest()

def compare(archive):
    with archive.open("rb") as f:
        if digest(f) != BASE_SHA:
            raise ValueError("Expected the original animal-catcher-v0240-final.zip")
    differences, groups = [], {}
    with ZipFile(archive) as z:
        members = {i.filename for i in z.infolist() if not i.is_dir()}
        for group in (*DIRECTORIES, *TESTS):
            expected = {p for p in members if p.startswith(group + "/")}
            if not expected:
                raise ValueError("Missing baseline group: " + group)
            current = {p.relative_to(ROOT).as_posix() for p in (ROOT / group).rglob("*") if p.is_file()}
            extras = sorted(current - expected)
            if group not in TESTS:
                differences.extend(extras)
            for name in sorted(expected):
                if name not in current:
                    differences.append(name)
                    continue
                with z.open(name) as old, (ROOT / name).open("rb") as now:
                    if digest(old) != digest(now):
                        differences.append(name)
            groups[group] = dict(originalFiles=len(expected), addedTests=extras if group in TESTS else [])
    return dict(baselineArchiveSHA256=BASE_SHA, groups=groups, mismatches=differences, passed=not differences)

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("zip", type=Path)
    p.add_argument("--output", type=Path, required=True)
    args = p.parse_args()
    result = compare(args.zip)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False))
    raise SystemExit(0 if result["passed"] else 1)
