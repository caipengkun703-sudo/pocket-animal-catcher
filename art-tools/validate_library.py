"""Validate real PNG bytes and animal identity; never repairs or alters artwork."""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image

from color_science import palette_metrics

VARIANTS = {"small": (22, 300, 400), "medium": (26, 400, 500), "large": (28, 500, 600),
            "collection": (512, None, None), "silhouette": (512, None, None)}
SAMPLE_NAMES = {"小猪", "奶牛", "赤狐", "大熊猫", "狮子", "长颈鹿", "小丑鱼", "海豚"}


def default_database() -> Path:
    """Prefer the working game database; keep the standalone art zip runnable."""
    tools_root = Path(__file__).resolve().parent
    project_database = tools_root.parent / "packages" / "operations" / "animals.json"
    return project_database if project_database.is_file() else tools_root / "source-data" / "animals.json"


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def safe_path(root: Path, relative: str) -> Path:
    if not isinstance(relative, str) or not relative or "\\" in relative:
        raise ValueError("Path must be a nonempty relative path with forward slashes")
    candidate = (root / relative).resolve()
    if Path(relative).is_absolute() or not candidate.is_relative_to(root.resolve()):
        raise ValueError("Path escapes the asset root")
    return candidate


def inspect_png(path: Path, variant: str) -> tuple[dict, np.ndarray | None]:
    result = {"errors": [], "warnings": []}
    try:
        if path.read_bytes()[:8] != b"\x89PNG\r\n\x1a\n":
            raise ValueError("Not a PNG signature")
        with Image.open(path) as original:
            if original.format != "PNG":
                raise ValueError("Decoded format is not PNG")
            original.load()
            pixels = np.array(original.convert("RGBA"))
    except Exception as error:
        result["errors"].append(f"PNG_DECODE: {error}")
        return result, None
    height, width = pixels.shape[:2]
    size, low, high = VARIANTS[variant]
    alpha = pixels[:, :, 3]
    opaque = alpha == 255
    effective = int(opaque.sum())
    colors = Counter(tuple(map(int, pixel)) for pixel in pixels[:, :, :3][opaque])
    palette = [{"hex": "#%02X%02X%02X" % color, "count": count,
                "percentage": count * 100 / effective if effective else 0}
               for color, count in sorted(colors.items())]
    stats = palette_metrics([color["hex"] for color in palette])
    canonical = pixels.copy()
    canonical[alpha == 0] = 0  # invisible RGB does not make a different animal
    result.update({"width": width, "height": height, "effectivePixels": effective,
                   "transparentPixels": int((alpha == 0).sum()),
                   "semiTransparentPixels": int(((alpha != 0) & (alpha != 255)).sum()),
                   "colorCount": len(colors), "palette": palette,
                   "minDeltaE00": stats["minDeltaE00"], "pairwiseDeltaE00": stats["pairwiseDeltaE00"],
                   "meetsStretch30": stats["meetsStretch30"],
                   "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                   "decodedPixelSha256": hashlib.sha256(canonical.tobytes()).hexdigest(),
                   "alphaSha256": hashlib.sha256(alpha.tobytes()).hexdigest()})
    if (width, height) != (size, size):
        result["errors"].append(f"DIMENSIONS: expected {size}x{size}, got {width}x{height}")
    if result["semiTransparentPixels"]:
        result["errors"].append("ALPHA: contains partial transparency")
    if not result["transparentPixels"]:
        result["errors"].append("BACKGROUND: no transparent background pixels")
    expected_colors = 1 if variant == "silhouette" else 6
    if len(colors) != expected_colors:
        result["errors"].append(f"COLORS: expected {expected_colors}, got {len(colors)}")
    if low is not None and not low <= effective <= high:
        result["errors"].append(f"PIXELS: expected {low}..{high}, got {effective}")
    if variant != "silhouette":
        if not stats["passesMinimum20"]:
            result["errors"].append(f"DELTA_E: minimum {stats['minDeltaE00']} is below 20")
        elif not stats["meetsStretch30"]:
            result["warnings"].append("DELTA_E_STRETCH: meets 20 but has not reached optional 30")
        for color in palette:
            if color["percentage"] < 3:
                result["warnings"].append(f"SMALL_COLOR_REGION: {color['hex']} is {color['percentage']:.4f}% (<3% suggestion)")
    result["passed"] = not result["errors"]
    return result, pixels


def validate(root: Path, database_path: Path) -> dict:
    database = read_json(database_path)
    manifest = read_json(root / "manifest.json")
    expected = {animal["animalId"]: animal for animal in database["animals"]}
    report = {"schemaVersion": "1.0", "assetVersion": manifest.get("assetVersion"),
              "checkedAt": datetime.now(timezone.utc).isoformat(),
              "stage": manifest.get("stage"), "databaseSha256": hashlib.sha256(database_path.read_bytes()).hexdigest(),
              "manifestSha256": hashlib.sha256((root / "manifest.json").read_bytes()).hexdigest(),
              "measurement": {"colorSpace": "sRGB / CIELAB D65", "formula": "CIEDE2000 kL=kC=kH=1",
                              "mandatoryMinimumDeltaE00": 20, "optionalTargetDeltaE00": 30,
                              "suggestedMinimumColorPercentage": 3},
              "errors": [], "warnings": [], "animals": [],
              "manualReviewRequired": ["Animal recognizability and anatomical features", "Independent S/M/L contour optimization",
                                       "No meaningless filler, background fill, or dithering", "Single whole animal and art consistency",
                                       "Actual editor import compatibility", "CVD/grayscale visual review; simulation is not a guarantee"]}
    entries = manifest.get("animals", [])
    if not isinstance(entries, list):
        raise ValueError("manifest.animals must be an array")
    actual_ids = [entry.get("animalId") for entry in entries]
    if len(set(actual_ids)) != len(actual_ids):
        report["errors"].append("ANIMAL_IDS: duplicate manifest animal IDs")
    if set(actual_ids) != set(expected):
        report["errors"].append(f"ANIMAL_IDS: missing={sorted(set(expected)-set(actual_ids))}; extra={sorted(set(actual_ids)-set(expected))}")
    if len(expected) != 100 or manifest.get("expectedAnimals") != 100:
        report["errors"].append("ANIMAL_COUNT: database and manifest must represent 100 animals")
    if manifest.get("categories") != database.get("categories"):
        report["errors"].append("CATEGORIES: manifest categories must match the source database")
    ready_ids = {entry.get("animalId") for entry in entries if entry.get("status") == "ready"}
    if set(manifest.get("producedAnimalIds", [])) != ready_ids:
        report["errors"].append("PRODUCED_IDS: does not match ready entries")
    if manifest.get("stage") == 1:
        required_ids = {animal["animalId"] for animal in expected.values() if animal["name"] in SAMPLE_NAMES}
        if ready_ids != required_ids:
            report["errors"].append("STAGE1: ready animals must be exactly the eight requested samples")
    elif manifest.get("stage") == 2:
        if manifest.get("styleApproved") is not True:
            report["errors"].append("STAGE2: style approval is required before batch production")
        if manifest.get("expectedReadyAnimals") != len(ready_ids):
            report["errors"].append("STAGE2: declared ready count differs from actual files")
        if manifest.get("productionStatus") not in ("complete", "in-progress"):
            report["errors"].append("STAGE2: invalid production status")
        if manifest.get("productionStatus") == "complete" and ready_ids != set(expected):
            report["errors"].append("STAGE2: a complete library must contain all 100 ready animals")
    else:
        report["errors"].append("STAGE: expected 1 or 2")
    image_hashes, shape_hashes = {}, {}
    for entry in entries:
        aid = entry.get("animalId")
        item = {key: entry.get(key) for key in ("animalId", "name", "categoryId", "displayNumber", "status")}
        item.update({"errors": [], "warnings": [], "variants": {}})
        report["animals"].append(item)
        original = expected.get(aid)
        if original:
            for field in ("name", "categoryId", "displayNumber"):
                if entry.get(field) != original[field]:
                    item["errors"].append(f"IDENTITY: {field} differs from source")
        if entry.get("status") not in ("ready", "pending"):
            item["errors"].append("STATUS: must be ready or pending")
        if entry.get("status") != "ready":
            item["note"] = "Not produced yet; pending catalog entry with no artwork."
            continue
        files = entry.get("files", {})
        decoded = {}
        for variant in VARIANTS:
            try:
                path = safe_path(root, files.get(variant))
                stats, pixels = inspect_png(path, variant)
                stats["path"] = files.get(variant)
                item["variants"][variant] = stats
                if pixels is not None:
                    decoded[variant] = pixels
                for label, digest_map in (("decodedPixelSha256", image_hashes), ("alphaSha256", shape_hashes)):
                    if variant not in ("small", "medium", "large") or label not in stats:
                        continue
                    key = (variant, stats[label])
                    if key in digest_map:
                        field = "errors" if label == "decodedPixelSha256" else "warnings"
                        item[field].append(f"DUPLICATE_{label}: {variant} also belongs to {digest_map[key]}")
                    else:
                        digest_map[key] = aid
            except Exception as error:
                item["errors"].append(f"FILE_{variant}: {error}")
        for key in ("palette", "metadata"):
            try:
                content = read_json(safe_path(root, files.get(key)))
                if not isinstance(content, dict):
                    raise ValueError("Expected a JSON object")
                if key == "metadata":
                    compare_metadata(content, item)
            except Exception as error:
                item["errors"].append(f"FILE_{key}: {error}")
        if "collection" in decoded and "silhouette" in decoded:
            if not np.array_equal(decoded["collection"][:, :, 3], decoded["silhouette"][:, :, 3]):
                item["errors"].append("SILHOUETTE: alpha mask differs from collection")
        item["passed"] = not item["errors"] and all(not stats["errors"] for stats in item["variants"].values())
    errors = len(report["errors"]) + sum(len(a["errors"]) + sum(len(v["errors"]) for v in a["variants"].values()) for a in report["animals"])
    warnings = len(report["warnings"]) + sum(len(a["warnings"]) + sum(len(v["warnings"]) for v in a["variants"].values()) for a in report["animals"])
    report["summary"] = {"databaseAnimals": len(expected), "manifestAnimals": len(entries),
                         "readyAnimals": len(ready_ids), "pendingAnimals": sum(a.get("status") == "pending" for a in entries),
                         "decodedPngFiles": sum("sha256" in v for a in report["animals"] for v in a["variants"].values()),
                         "errors": errors, "warnings": warnings, "passed": errors == 0}
    return report


def compare_metadata(metadata: dict, item: dict) -> None:
    for field in ("animalId", "name", "categoryId", "displayNumber"):
        if field in metadata and metadata[field] != item[field]:
            item["errors"].append(f"METADATA: {field} does not match manifest")
    for variant, measured in item["variants"].items():
        claimed = metadata.get("variants", {}).get(variant, {})
        if not claimed:
            item["warnings"].append(f"METADATA: no variants.{variant} block to compare")
        for key in ("width", "height", "effectivePixels", "colorCount"):
            if key in claimed and key in measured and claimed[key] != measured[key]:
                item["errors"].append(f"METADATA: {variant}.{key} differs from decoded PNG")
        if claimed.get("minDeltaE00") is not None and measured.get("minDeltaE00") is not None:
            if abs(claimed["minDeltaE00"] - measured["minDeltaE00"]) > 0.0001:
                item["errors"].append(f"METADATA: {variant}.minDeltaE00 differs from measured value")
        if "palette" in claimed and isinstance(claimed["palette"], list) and claimed["palette"] and isinstance(claimed["palette"][0], dict):
            claimed_colors = {c["hex"].upper(): c for c in claimed["palette"]}
            actual_colors = {c["hex"]: c for c in measured.get("palette", [])}
            if set(claimed_colors) != set(actual_colors) or any(claimed_colors[c].get("count") != actual_colors[c]["count"] for c in actual_colors if c in claimed_colors):
                item["errors"].append(f"METADATA: {variant}.palette counts differ from measured values")


def preview_quality_data(report: dict) -> dict:
    """Small offline view of the latest measured report, not authoring metadata.

    Keep measurement/error fields needed by the reviewer; omit pairwise colour
    matrices, duplicate digests, source authoring details and any pixel arrays.
    """
    payload = {key: report.get(key) for key in ("schemaVersion", "assetVersion", "stage", "checkedAt", "databaseSha256", "manifestSha256", "summary")}
    payload.update({"errors": report.get("errors", []), "warnings": report.get("warnings", []), "animalsById": {}})
    fields = ("path", "width", "height", "effectivePixels", "colorCount", "semiTransparentPixels", "palette", "minDeltaE00", "sha256")
    for animal in report.get("animals", []):
        item = {"status": animal.get("status"), "passed": animal.get("passed") is True,
                "errors": animal.get("errors", []), "warnings": animal.get("warnings", []), "variants": {}}
        for name, stats in animal.get("variants", {}).items():
            measured = {key: stats[key] for key in fields if key in stats}
            measured.update({"passed": stats.get("passed") is True, "errors": stats.get("errors", []), "warnings": stats.get("warnings", [])})
            item["variants"][name] = measured
        payload["animalsById"][animal.get("animalId")] = item
    return payload


def write_report(report: dict, root: Path) -> None:
    (root / "quality-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    (root / "quality-data.js").write_text("window.ANIMAL_LIBRARY_QUALITY = " + json.dumps(preview_quality_data(report), ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    columns = ["animalId", "name", "categoryId", "displayNumber", "status", "variant", "path", "width", "height",
               "effectivePixels", "colorCount", "minDeltaE00", "passed", "palette", "errors", "warnings"]
    with (root / "quality-report.csv").open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        for animal in report["animals"]:
            for variant, stats in animal["variants"].items() if animal["variants"] else [("", {})]:
                row = {key: animal.get(key, "") for key in columns[:5]}
                row.update({key: stats.get(key, "") for key in columns[6:13]})
                row.update({"variant": variant, "passed": stats.get("passed", "pending" if animal["status"] == "pending" else False),
                            "palette": json.dumps(stats.get("palette", []), ensure_ascii=False),
                            "errors": " | ".join(animal["errors"] + stats.get("errors", [])),
                            "warnings": " | ".join(animal["warnings"] + stats.get("warnings", []))})
                writer.writerow(row)


def main() -> int:
    project = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=project / "assets" / "animal-library")
    parser.add_argument("--database", type=Path, default=default_database())
    args = parser.parse_args()
    try:
        report = validate(args.root.resolve(), args.database.resolve())
        write_report(report, args.root)
        print(json.dumps(report["summary"], ensure_ascii=False))
        return 0 if report["summary"]["passed"] else 1
    except Exception as error:
        print(f"VALIDATION_ERROR: {type(error).__name__}: {error}")
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
