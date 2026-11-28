"""Numerical reference checks and deliberate malformed-asset rejection tests.

Synthetic stripes in temporary folders are unit-test inputs, not animal artwork.
"""
import json
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

from color_science import CVD_MATRICES, delta_e2000, lab, palette_metrics, rgb, simulate_vision
from validate_library import default_database, inspect_png, safe_path, validate, write_report

HERE = Path(__file__).resolve().parent
PALETTE = ["#172B4D", "#FFF0C2", "#F07828", "#914BC3", "#1CC3AD", "#F16687"]


class ColorScienceTests(unittest.TestCase):
    def test_black_and_d65_white(self):
        self.assertEqual(lab("#000000"), (0, 0, 0))
        white = lab("#FFFFFF")
        self.assertAlmostEqual(white[0], 100, places=4)
        self.assertAlmostEqual(white[1], 0, places=3)
        self.assertAlmostEqual(white[2], 0, places=3)

    def test_symmetry_identity_and_finite_validation(self):
        a, b = lab("#123456"), lab("#ABCDEF")
        self.assertEqual(delta_e2000(a, a), 0)
        self.assertAlmostEqual(delta_e2000(a, b), delta_e2000(b, a), places=12)
        with self.assertRaises(ValueError):
            delta_e2000((float("nan"), 0, 0), (0, 0, 0))

    def test_palette_minimum_comes_from_all_fifteen_pairs(self):
        metrics = palette_metrics(PALETTE)
        self.assertEqual(len(metrics["pairwiseDeltaE00"]), 15)
        self.assertAlmostEqual(metrics["minDeltaE00"], 28.504181566924903, places=9)
        self.assertTrue(metrics["passesMinimum20"])
        self.assertFalse(metrics["meetsStretch30"])
        self.assertEqual(palette_metrics(["#123456", "#123456"])["minDeltaE00"], 0)

    def test_vision_previews_preserve_alpha_and_dimensions(self):
        array = np.array([[[255, 0, 0, 255], [128, 70, 11, 0]], [[0, 255, 0, 128], [0, 0, 255, 255]]], dtype=np.uint8)
        for mode in ("grayscale", *CVD_MATRICES):
            out = np.asarray(simulate_vision(Image.fromarray(array), mode))
            self.assertEqual(out.shape, array.shape)
            self.assertTrue(np.array_equal(out[:, :, 3], array[:, :, 3]))
            self.assertFalse(np.array_equal(out[:, :, :3], array[:, :, :3]))
        gray = np.asarray(simulate_vision(Image.fromarray(array), "grayscale"))
        self.assertTrue(np.array_equal(gray[:, :, 0], gray[:, :, 1]))
        self.assertTrue(np.array_equal(gray[:, :, 1], gray[:, :, 2]))

    def test_simulation_keeps_black_and_white_neutral(self):
        image = Image.new("RGBA", (2, 1), (0, 0, 0, 255))
        image.putpixel((1, 0), (255, 255, 255, 255))
        for mode in CVD_MATRICES:
            out = simulate_vision(image, mode)
            self.assertEqual(out.getpixel((0, 0)), (0, 0, 0, 255))
            self.assertEqual(out.getpixel((1, 0)), (255, 255, 255, 255))
        with self.assertRaises(ValueError):
            simulate_vision(image, "unknown")


# Each published reference pair is a separately reported, executed test.
REFERENCE_ROWS = [list(map(float, line.split())) for line in (HERE / "test-data" / "ciede2000testdata.txt").read_text().splitlines() if line.strip()]
assert len(REFERENCE_ROWS) == 34
for index, values in enumerate(REFERENCE_ROWS, 1):
    def reference_test(self, values=values):
        self.assertAlmostEqual(delta_e2000(values[:3], values[3:6]), values[6], delta=0.00005)
    setattr(ColorScienceTests, f"test_sharma_reference_{index:02d}", reference_test)


class PNGValidationTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)

    def fixture(self, variant="small", pixels=330):
        size = {"small": 22, "medium": 26, "large": 28}[variant]
        a = np.zeros((size * size, 4), dtype=np.uint8)
        for i in range(pixels):
            a[i] = (*rgb(PALETTE[i // ((pixels + 5) // 6) % 6]), 255)
        return Image.fromarray(a.reshape(size, size, 4))

    def inspect(self, image, variant="small"):
        path = self.root / "test.png"
        image.save(path)
        return inspect_png(path, variant)[0]

    def test_valid_six_color_png(self):
        result = self.inspect(self.fixture())
        self.assertTrue(result["passed"])
        self.assertEqual(result["effectivePixels"], 330)
        self.assertEqual(result["colorCount"], 6)
        self.assertEqual(sum(p["count"] for p in result["palette"]), 330)
        self.assertAlmostEqual(sum(p["percentage"] for p in result["palette"]), 100)

    def test_semtransparent_edge_rejected(self):
        image = self.fixture()
        image.putpixel((21, 21), (23, 43, 77, 128))
        self.assertTrue(any("ALPHA" in e for e in self.inspect(image)["errors"]))

    def test_wrong_size_and_count_rejected(self):
        self.assertTrue(any("DIMENSIONS" in e for e in self.inspect(self.fixture().resize((44, 44), Image.Resampling.NEAREST))["errors"]))
        self.assertTrue(any("PIXELS" in e for e in self.inspect(self.fixture(pixels=250))["errors"]))

    def test_fifth_or_seventh_color_rejected(self):
        image = self.fixture()
        image.putpixel((0, 0), (2, 4, 8, 255))
        self.assertTrue(any("COLORS" in e for e in self.inspect(image)["errors"]))

    def test_similar_colors_rejected(self):
        a = np.asarray(self.fixture()).copy()
        a[np.all(a[:, :, :3] == rgb(PALETTE[1]), axis=2), :3] = (24, 44, 78)
        self.assertTrue(any("DELTA_E:" in e for e in self.inspect(Image.fromarray(a))["errors"]))

    def test_small_color_region_is_warning_only(self):
        a = np.asarray(self.fixture()).copy()
        mask = np.all(a[:, :, :3] == rgb(PALETTE[5]), axis=2)
        a[mask, :3] = rgb(PALETTE[4])
        a[0, 0, :3] = rgb(PALETTE[5])
        result = self.inspect(Image.fromarray(a))
        self.assertTrue(result["passed"])
        self.assertTrue(any("SMALL_COLOR_REGION" in e for e in result["warnings"]))

    def test_fake_png_and_truncated_png_rejected(self):
        path = self.root / "fake.png"
        path.write_bytes(b"not a png")
        self.assertIsNone(inspect_png(path, "small")[1])
        self.fixture().save(path)
        path.write_bytes(path.read_bytes()[:30])
        self.assertIsNone(inspect_png(path, "small")[1])

    def test_invisible_rgb_does_not_evade_duplicate_hash(self):
        image = self.fixture()
        first = self.inspect(image)
        image.putpixel((21, 21), (123, 45, 67, 0))
        second = self.inspect(image)
        self.assertEqual(first["decodedPixelSha256"], second["decodedPixelSha256"])

    def test_path_traversal_rejected(self):
        with self.assertRaises(ValueError):
            safe_path(self.root, "../escape.png")
        with self.assertRaises(ValueError):
            safe_path(self.root, "..\\escape.png")
        self.assertEqual(safe_path(self.root, "nested/asset.png"), self.root / "nested" / "asset.png")

    def test_stage1_pending_is_not_missing_failure(self):
        db = json.loads(default_database().read_text(encoding="utf-8"))
        animals = [{**a, "status": "pending"} for a in db["animals"]]
        manifest = {"stage": 1, "expectedAnimals": 100, "categories": db["categories"], "producedAnimalIds": [], "animals": animals}
        (self.root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        report = validate(self.root, default_database())
        self.assertEqual(report["summary"]["pendingAnimals"], 100)
        self.assertTrue(all(not a["errors"] for a in report["animals"]))
        self.assertTrue(any(e.startswith("STAGE1:") for e in report["errors"]))
        write_report(report, self.root)
        self.assertTrue((self.root / "quality-report.csv").exists())

    def stage2_manifest(self, **overrides):
        db = json.loads(default_database().read_text(encoding="utf-8"))
        manifest = {"stage": 2, "expectedAnimals": 100, "categories": db["categories"],
                    "producedAnimalIds": [], "animals": [{**a, "status": "pending", "files": None} for a in db["animals"]],
                    "styleApproved": True, "expectedReadyAnimals": 0, "productionStatus": "in-progress", **overrides}
        (self.root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        return validate(self.root, default_database())

    def test_in_progress_batch_is_explicitly_incomplete(self):
        report = self.stage2_manifest()
        self.assertEqual(report["summary"]["readyAnimals"], 0)
        self.assertEqual(report["summary"]["pendingAnimals"], 100)
        self.assertTrue(report["summary"]["passed"])

    def test_complete_label_cannot_hide_unproduced_animals(self):
        report = self.stage2_manifest(productionStatus="complete")
        self.assertFalse(report["summary"]["passed"])
        self.assertTrue(any("all 100 ready animals" in e for e in report["errors"]))

    def test_ready_count_cannot_be_fabricated(self):
        report = self.stage2_manifest(expectedReadyAnimals=100)
        self.assertFalse(report["summary"]["passed"])
        self.assertTrue(any("declared ready count" in e for e in report["errors"]))

    def test_phase_two_requires_recorded_style_approval(self):
        report = self.stage2_manifest(styleApproved=False)
        self.assertFalse(report["summary"]["passed"])
        self.assertTrue(any("style approval" in e for e in report["errors"]))

    def test_duplicate_or_changed_animal_identity_rejected(self):
        self.stage2_manifest()
        path = self.root / "manifest.json"
        manifest = json.loads(path.read_text(encoding="utf-8"))
        manifest["animals"][1] = dict(manifest["animals"][0])
        manifest["animals"][0]["name"] = "Changed identity"
        path.write_text(json.dumps(manifest), encoding="utf-8")
        report = validate(self.root, default_database())
        self.assertFalse(report["summary"]["passed"])
        self.assertTrue(any("duplicate" in e for e in report["errors"]))
        self.assertTrue(any(any("IDENTITY" in e for e in a["errors"]) for a in report["animals"]))

    def offline_ready_fixture(self, count=1):
        """Synthetic unit fixtures, not animal artwork or produced assets."""
        self.stage2_manifest()
        manifest = json.loads((self.root / "manifest.json").read_text(encoding="utf-8"))
        for animal in manifest["animals"][:count]:
            animal["status"] = "ready"
            aid = animal["animalId"]
            directory = self.root / aid
            directory.mkdir()
            animal["files"] = {v: f"{aid}/{v}.png" for v in ("small", "medium", "large", "collection", "silhouette")}
            for variant, pixels in (("small", 330), ("medium", 450), ("large", 550)):
                self.fixture(variant, pixels).save(directory / f"{variant}.png")
            collection = Image.new("RGBA", (512, 512))
            collection.paste(self.fixture("large", 550).resize((448, 448), Image.Resampling.NEAREST), (32, 32))
            collection.save(directory / "collection.png")
            silhouette = Image.new("RGBA", (512, 512), PALETTE[0])
            silhouette.putalpha(collection.getchannel("A"))
            silhouette.save(directory / "silhouette.png")
            for name in ("palette", "metadata"):
                animal["files"][name] = f"{aid}/{name}.json"
                (directory / f"{name}.json").write_text(json.dumps({"errors": [], "variants": {v: {"passed": True, "errors": []} for v in ("small", "medium", "large", "collection", "silhouette")}}), encoding="utf-8")
        manifest["producedAnimalIds"] = [a["animalId"] for a in manifest["animals"][:count]]
        manifest["expectedReadyAnimals"] = count
        (self.root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        return manifest

    def read_offline_quality(self):
        script = (self.root / "quality-data.js").read_text(encoding="utf-8")
        prefix = "window.ANIMAL_LIBRARY_QUALITY = "
        self.assertTrue(script.startswith(prefix))
        return json.loads(script[len(prefix):].strip().removesuffix(";"))

    def test_offline_quality_exposes_real_corrupt_png_even_with_old_passing_metadata(self):
        manifest = self.offline_ready_fixture()
        animal = manifest["animals"][0]
        metadata = self.root / animal["files"]["metadata"]
        before = metadata.read_bytes()
        (self.root / animal["files"]["small"]).write_bytes(b"not a PNG")
        report = validate(self.root, default_database())
        write_report(report, self.root)
        q = self.read_offline_quality()["animalsById"][animal["animalId"]]
        self.assertFalse(q["passed"])
        self.assertFalse(q["variants"]["small"]["passed"])
        self.assertTrue(any("PNG_DECODE" in e for e in q["variants"]["small"]["errors"]))
        self.assertEqual(q["variants"]["small"]["path"], animal["files"]["small"])
        self.assertEqual(metadata.read_bytes(), before)

    def test_offline_quality_carries_duplicate_animal_failure_above_valid_variant(self):
        manifest = self.offline_ready_fixture(2)
        report = validate(self.root, default_database())
        write_report(report, self.root)
        q = self.read_offline_quality()["animalsById"][manifest["animals"][1]["animalId"]]
        self.assertFalse(q["passed"])
        self.assertTrue(q["variants"]["small"]["passed"])
        self.assertTrue(any("DUPLICATE_decodedPixelSha256" in e for e in q["errors"]))
        self.assertFalse(report["summary"]["passed"])

    def test_offline_quality_pending_assets_are_not_declared_checked(self):
        report = self.stage2_manifest()
        write_report(report, self.root)
        q = self.read_offline_quality()
        self.assertTrue(all(not a["passed"] and not a["variants"] for a in q["animalsById"].values()))
        self.assertEqual(q["summary"]["pendingAnimals"], 100)

    def test_offline_quality_contains_measured_counts_without_pairwise_payload(self):
        manifest = self.offline_ready_fixture()
        report = validate(self.root, default_database())
        write_report(report, self.root)
        q = self.read_offline_quality()
        variant = q["animalsById"][manifest["animals"][0]["animalId"]]["variants"]["small"]
        self.assertTrue(variant["passed"])
        self.assertEqual(variant["effectivePixels"], 330)
        self.assertEqual(sum(c["count"] for c in variant["palette"]), 330)
        self.assertNotIn("pairwiseDeltaE00", variant)
        self.assertNotIn("decodedPixelSha256", variant)
        self.assertEqual(q["manifestSha256"], report["manifestSha256"])
        self.assertEqual(q["checkedAt"], report["checkedAt"])

    def test_offline_quality_retains_global_incomplete_stage_failure(self):
        report = self.stage2_manifest(productionStatus="complete")
        write_report(report, self.root)
        q = self.read_offline_quality()
        self.assertFalse(q["summary"]["passed"])
        self.assertTrue(any("all 100 ready animals" in e for e in q["errors"]))


if __name__ == "__main__":
    unittest.main(verbosity=2)
