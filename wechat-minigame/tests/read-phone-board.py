"""Read the 26x26 cell centers in the supplied, annotated 441x961 phone capture."""
from pathlib import Path
from PIL import Image
import hashlib
import json
root=Path(__file__).resolve().parents[2]
folder=root/"docs/v0262.1"
source=folder/"phone-before.png"
game=json.loads((root/"wechat-minigame/generated/campaign.json").read_bytes())[4]
pal=[tuple(bytes.fromhex(h[1:])) for h in game["level"]["palette"]]
im=Image.open(source).convert("RGB")
assert im.size == (441,961)
n=game["level"]["board"]["width"]
assert n==26
cells=[]
for row in range(n):
    for col in range(n):
        rgb=im.getpixel((int(76+(col+.5)*11),int(183+(row+.5)*11)))
        assert rgb in [*pal,(230,233,219)], (row,col,rgb)
        cells.append(pal.index(rgb) if rgb in pal else -1)
assert sum(v>=0 for v in cells)==414
report={"sourceSha256":hashlib.sha256(source.read_bytes()).hexdigest(),"levelId":game["levelId"],
        "method":"26 by 26 board, interior center RGB per cell, 11 pixel pitch. Background RGB (230,233,219).",
        "origin":[76,183],"pitch":11,"cells":cells}
(folder/"phone-board.json").write_bytes((json.dumps(report,indent=2)+"\n").encode())
print("414 remaining pixels measured at the 676 cell centers.")
