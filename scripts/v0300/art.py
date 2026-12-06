"""Compile the artist-edited native grids. A-F follow the roster palette; dots are transparent."""
import json
import sys
from itertools import combinations
from pathlib import Path

from PIL import Image, ImageColor

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "art-tools"))
from color_science import delta_e2000, lab


def compile_sprite(sample):
    folder = ROOT / "assets/zoo-stage1" / sample["animalId"]
    rows = (folder / "sprite.txt").read_text(encoding="ascii").splitlines()
    width, height = sample["width"], sample["height"]
    if len(rows) != height or any(len(row) != width for row in rows):
        raise ValueError(f"Wrong grid dimensions for {folder.name}")
    symbols = ".ABCDEF"
    cells = [symbols.index(pixel) - 1 for row in rows for pixel in row]
    counts = [cells.count(index) for index in range(6)]
    palette = sample["palette"]
    separation = min(delta_e2000(lab(a), lab(b)) for a, b in combinations(palette, 2))
    if min(counts) < 1 or separation < 20:
        raise ValueError(f"Invalid six-color palette for {folder.name}")
    colors = [ImageColor.getrgb(color) + (255,) for color in palette]
    image = Image.new("RGBA", (width, height))
    image.putdata([colors[index] if index >= 0 else (0, 0, 0, 0) for index in cells])
    image.save(folder / "level.png", optimize=True)
    metadata = dict(sample, displayNumber=100 + int(folder.name[-3:]), categoryId="zoo",
                    category="动物园动物", minimumDeltaE00=round(separation, 3),
                    counts=counts, opaquePixels=sum(counts), cells=cells, artRevision=2,
                    source="原创像素构图，原生网格逐格修整。sprite.txt 为最终关卡图源。")
    (folder / "metadata.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    print(folder.name, counts, round(separation, 2))


if __name__ == "__main__":
    roster = json.loads((ROOT / "campaign/v0300/stage1/roster.json").read_text(encoding="utf-8"))
    for sample in roster["samples"]:
        compile_sprite(sample)
