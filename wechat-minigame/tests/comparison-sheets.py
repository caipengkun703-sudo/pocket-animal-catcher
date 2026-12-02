"""Create labelled comparison sheets from real screenshots and an actual WeChat-host recording."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import hashlib
import json
import os
import subprocess

ROOT = Path(__file__).resolve().parents[2]
DOC = ROOT / "docs" / "v0261.1"
OUT = DOC / "comparison"
PAIRS = OUT / "pairs"
SOURCES = [
    ("home", "首页"), ("levels", "关卡选择"), ("initial", "第 1 关开局"),
    ("capture", "第 1 关吸附"), ("bond", "绑定球"), ("win", "首次通关"),
    ("lose", "挑战失败"), ("settings", "设置"),
]
FONT = Path(os.environ.get("AC_CJK_FONT", "C:/Windows/Fonts/msyh.ttc"))
assert FONT.exists(), "Set AC_CJK_FONT to a Chinese TrueType font"
def font(size):
    return ImageFont.truetype(str(FONT), size)

def note(draw, p, text, size, color):
    draw.text(p, text, font=font(size), fill=color, anchor="lm")

def sample(video, timestamp, dest):
    subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-ss",str(timestamp),
                    "-i",str(video),"-frames:v","1",str(dest)],check=True)
    return Image.open(dest).convert("RGB")

PAIRS.mkdir(parents=True, exist_ok=True)
web = json.loads((OUT/"web/record.json").read_text("utf-8"))
wx = json.loads((OUT/"wechat/record.json").read_text("utf-8"))
motion = json.loads((DOC/"motion/wechat.json").read_text("utf-8"))
assert wx["digest"] == motion["gameJsSha256"]
record = {"canvas": [390,757], "gameJsSha256": wx["digest"], "pairs": {}}
for name, title in SOURCES:
    sources = [OUT/side/(name+".png") for side in ("web","wechat")]
    imgs = [Image.open(p).convert("RGB") for p in sources]
    assert all(img.size==(390,757) for img in imgs)
    sheet = Image.new("RGB",(824,846),"#f6f5ed")
    d = ImageDraw.Draw(sheet)
    note(d,(16,20),title,22,"#234337")
    note(d,(16,54),"正式网页版",16,"#416951")
    note(d,(418,54),"微信小游戏 · Canvas",16,"#416951")
    sheet.paste(imgs[0],(16,72));sheet.paste(imgs[1],(418,72))
    filename=name+".png";sheet.save(PAIRS/filename)
    record["pairs"][name] = {str(p.relative_to(OUT)).replace("\\","/"):hashlib.sha256(p.read_bytes()).hexdigest() for p in sources}

# Enlarge actual source pixels without smoothing. The browser and simulator use different confirmed
# queues; these are analogue interactions in the two clients, not synchronized identical game states.
video = DOC/"motion/wechat-single.mp4"
sheet = Image.new("RGB",(1118,427),"#f6f5ed");d=ImageDraw.Draw(sheet)
note(d,(16,21),"第 1 关 · 微信小游戏吸附录屏实帧",20,"#234337")
for i,t in enumerate((0.40,0.65,0.85)):
    temp=PAIRS/("extracted-"+str(i)+".png")
    frame=sample(video,t,temp);assert frame.size==(390,844)
    frame=frame.crop((27,355,207,516)).resize((360,322),Image.Resampling.NEAREST)
    x=16+i*366
    note(d,(x,62),f"{t:.2f} 秒",16,"#416951");sheet.paste(frame,(x,84));temp.unlink()
sheet.save(PAIRS/"capture-filmstrip.png")
record["filmstrip"]={"source":"../motion/wechat-single.mp4","sourceSha256":hashlib.sha256(video.read_bytes()).hexdigest(),
                     "timestampsSeconds":[0.40,0.65,0.85],"rectangle":[27,355,207,516],"nearestNeighborScale":2}
(OUT/"sheets.json").write_text(json.dumps(record,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
