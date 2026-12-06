"""Compare the rejected and revised playable sprite rasters at the same pixel pitch."""
from pathlib import Path
import json

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs/v0300-stage1/art2"
ROWS = json.loads((ROOT / "campaign/v0300/stage1/roster.json").read_text(encoding="utf-8"))["samples"]


def font(size):
    for path in ("C:/Windows/Fonts/msyh.ttc", "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"):
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    raise RuntimeError("Install Microsoft YaHei or Noto Sans CJK for the Chinese labels.")


def center_sprite(sheet, path, cx, cy, scale):
    with Image.open(path) as img:
        sprite = img.convert("RGBA").resize((img.width * scale, img.height * scale), Image.Resampling.NEAREST)
    sheet.paste(sprite, (cx - sprite.width // 2, cy - sprite.height // 2), sprite)


def level(row):
    return ROOT / "assets/zoo-stage1" / row["animalId"] / "level.png"


def render():
    bg, ink, muted = "#f4f1e6", "#294535", "#526957"
    sheet = Image.new("RGB", (1080, 535), bg)
    pen = ImageDraw.Draw(sheet)
    pen.text((24, 16), "五个试玩关 · 像素画修订", fill=ink, font=font(28))
    for i, row in enumerate(ROWS):
        x = 18 + i * 210
        pen.rounded_rectangle((x, 75, x + 202, 478), 12, fill="#fffdf3")
        center_sprite(sheet, OUT / "before" / (row["animalId"] + ".png"), x + 101, 179, 5)
        pen.line((x + 14, 272, x + 188, 272), fill="#dfdfcd", width=1)
        center_sprite(sheet, level(row), x + 101, 369, 5)
        pen.text((x + 101, 490), row["name"], anchor="mt", font=font(20), fill=ink)
    pen.text((517, 26), "上排为上轮试玩图，下排为本次重画。两排均为原生像素的 5 倍显示。", fill=muted, font=font(15))
    sheet.save(OUT / "before-after.png")
    sheet = Image.new("RGB", (900, 600), bg)
    pen = ImageDraw.Draw(sheet)
    for label, i, (cx, cy) in zip("ABCDE", (3, 1, 4, 0, 2), ((150,155),(450,155),(750,155),(300,440),(600,440))):
        pen.rounded_rectangle((cx-138,cy-138,cx+138,cy+138), 18, fill="#fffdf3")
        center_sprite(sheet, level(ROWS[i]), cx, cy-8, 7)
        pen.text((cx,cy+108), label, anchor="mt", font=font(16), fill=muted)
    sheet.save(OUT / "blind.png")


if __name__ == "__main__":
    render()
