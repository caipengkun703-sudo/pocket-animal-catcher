"""Independently decode and hash shipped art. The baseline can be captured on an extracted commit."""
import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "art-tools"))
from color_science import delta_e2000, lab

parser = argparse.ArgumentParser()
parser.add_argument("phase", choices=["baseline", "final", "inventory", "batch", "artbatch"])
parser.add_argument("--root", type=Path, default=Path.cwd())
parser.add_argument("--output", type=Path, default=Path("docs/v0300-stage2/audit"))
parser.add_argument("--ids", nargs="+", default=[])
options = parser.parse_args()
root = options.root.resolve()
out = options.output.resolve()
out.mkdir(parents=True, exist_ok=True)
read = lambda path: json.loads((root / path).read_bytes())
digest = lambda data: hashlib.sha256(data).hexdigest()
def require(condition, message):
    if not condition:
        raise AssertionError(message)
def image_record(path):
    data = (root / path).read_bytes()
    with Image.open(root / path) as im:
        im.load()
        pixel = im.convert("RGBA")
    visible=pixel.copy()
    visible.paste((0,0,0,0),(0,0,*pixel.size),pixel.getchannel("A").point(lambda a: 255 if a==0 else 0))
    return pixel, {"visibleRGBA":digest(visible.tobytes()),"file":str(path).replace(chr(92),"/"), "bytes":len(data), "sha256":digest(data), "rgbaSha256":digest(pixel.tobytes()), "size":list(pixel.size)}

base = read("packages/operations/animals.json")
catalog = read("assets/cartoon-gallery/catalog.json")["animals"]
pixel_catalog = {a["animalId"]:a for a in read("assets/animal-library/manifest.json")["animals"]}
zoo = read("campaign/v0300/stage1/roster.json")
zoo_slots = {a["animalId"]:a for a in zoo["names"]}
samples = {a["animalId"]:a for a in zoo["samples"]}
base_by_id = {a["animalId"]:a for a in base["animals"]}
all_ids = list(base_by_id) + list(zoo_slots)
all_names = [a["name"] for a in base["animals"]+zoo["names"]]
require(len(all_ids)==125 and len(set(all_ids))==125,"Repeated ID")
require(len(all_names)==125 and len(set(all_names))==125,"Repeated name")
require(len(catalog)==100 and len(pixel_catalog)==100,"Formal catalog count")
records = {}
def record_animal(a, collection, silhouette, check_board=None, extra_paths=()):
    ident = a["animalId"]
    portrait,collect = image_record(collection)
    shadow,sil = image_record(silhouette)
    require(portrait.size==shadow.size==(512,512),ident+": gallery dimensions")
    alpha=portrait.getchannel("A").tobytes()
    require(alpha==shadow.getchannel("A").tobytes(),ident+": silhouette alpha mismatch")
    require(min(alpha)==0 and max(alpha)>0,ident+": alpha transparency")
    pixels=np.asarray(shadow)
    flat=np.unique(pixels[pixels[:,:,3]>0,:3],axis=0)
    require(len(flat)==1,ident+": silhouette not single colored")
    c_rgb=np.asarray(portrait)
    require(len(np.unique(c_rgb[c_rgb[:,:,3]>0,:3],axis=0))>6,ident+": gallery must use cartoon art")
    row={"name":a["name"],"categoryId":a["categoryId"],"collection":collect,"silhouette":sil,
         "matchingAlpha":True,"visibleSilhouetteRGB":list(map(int,flat[0]))}
    if extra_paths:
        extra={}
        for role,path in extra_paths:
            _,extra[role]=image_record(path)
        row["sourceImages"]=extra
    if check_board is not None:
        path,level=check_board
        art,artfile=image_record(path)
        w,h=level["board"]["width"],level["board"]["height"]
        require(art.size==(w,h),ident+": wrong board size")
        palette=[tuple(bytes.fromhex(c.lstrip("#"))) for c in level["palette"]]
        require(len(palette)==6 and len(set(palette))==6,ident+": bad palette")
        cells=[]
        for r,g,b,a8 in np.asarray(art).reshape(-1,4):
            require(a8 in (0,255),ident+": semitransparent board")
            cells.append(-1 if a8==0 else palette.index((r,g,b)))
        require(cells==level["board"]["cells"],ident+": board differs from PNG")
        usage=Counter(cells)
        require(all(usage[i]>0 for i in range(6)),ident+": unused color")
        colors_lab=[lab(c) for c in level["palette"]]
        minimum=min(delta_e2000(colors_lab[i],colors_lab[j]) for i in range(6) for j in range(i))
        if ident not in samples:
            require(minimum>=20,ident+": low contrast "+str(minimum))
        count=len(cells)-usage[-1]
        row["board"]={**artfile,"usedPixels":count,"usedColors":6,"palette":level["palette"],"counts":[usage[i] for i in range(6)],
                      "minimumDeltaE00":round(minimum,4),"squarePixelsNative":True,"withinRecommendedPixelCount":400<=count<=650}
    records[ident]=row

for a in catalog:
    ident=a["animalId"]
    if options.phase in ("batch","artbatch"):
        continue
    require(base_by_id[ident]["name"]==a["name"] and base_by_id[ident]["categoryId"]==a["categoryId"],ident)
    folder=Path("assets/cartoon-gallery")/ident
    additions=[(role,Path("assets/animal-library")/pixel_catalog[ident]["files"][role]) for role in ["small","medium","large","collection","silhouette"]]
    for role in ["collection","silhouette"]:
        info=a["assets"][role]
        path=Path("assets/cartoon-gallery")/info["path"]
        require(digest((root/path).read_bytes())==info["sha256"],str(path))
        additions.append((role+"WebP",path))
    record_animal(a,folder/"collection.png",folder/"silhouette.png",extra_paths=additions)
for ident,a in zoo_slots.items():
    is_sample=ident in samples
    if not is_sample and options.phase=="baseline":
        continue
    if options.phase in ("batch","artbatch") and ident not in options.ids:
        continue
    pkg="assets/zoo-stage1" if is_sample else "assets/zoo-stage2"
    folder=Path(pkg)/ident
    leveldir=Path("campaign/v0300/difficulty-v2/selected" if is_sample else "campaign/v0300/stage2/levels")
    if options.phase in ("artbatch","inventory") and not is_sample:
        board=read(folder/"board.json")
        require(board["animalId"]==ident,ident)
        level={"board":board,"palette":board["palette"]}
    else:
        entry=read(leveldir/(ident+".json"))
        require(entry["animalId"]==ident,ident)
        level=entry["level"]
    extra=[] if is_sample else [(role+"WebP",folder/(role+".webp")) for role in ["collection","silhouette"]]
    record_animal({**a,"categoryId":"zoo"},folder/"collection.png", folder/"silhouette.png",(folder/"level.png",level),extra)
    if not is_sample:
        for role in ["collection", "silhouette"]:
            png=Image.open(root/folder/(role+".png")).convert("RGBA")
            packed=Image.open(root/folder/(role+".webp")).convert("RGBA")
            require(png.size==packed.size and png.getchannel("A").tobytes()==packed.getchannel("A").tobytes(),ident+": packaged WebP outline mismatch")
        meta=read(folder/"metadata.json")
        require(meta["name"]==a["name"] and meta["categoryId"]=="zoo" and meta["caption"].strip(),ident+": bad metadata")
        board_result=records[ident]["board"]
        require(board_result["counts"]==meta["counts"] and board_result["usedPixels"]==meta["opaquePixels"],ident+": inconsistent color counts")
        require(abs(board_result["minimumDeltaE00"]-meta["minimumDeltaE00"])<.01,ident+": color difference summary mismatch")
        require(meta["animalId"]==ident and [meta["width"],meta["height"]]==board_result["size"],ident+": inconsistent identity or size")
for role in ["collection","silhouette"]:
    hashes=Counter(r[role]["visibleRGBA"] for r in records.values())
    require(len(hashes)==len(records),"Duplicated "+role)
boards=[r["board"]["visibleRGBA"] for r in records.values() if "board" in r]
require(len(set(boards))==len(boards),"Duplicated zoo board")
old_boards={v["visibleRGBA"] for r in records.values() for k,v in r.get("sourceImages",{}).items() if k in ["small","medium","large"]}
require(not old_boards.intersection(boards),"Zoo board duplicates an established puzzle")
report={"phase":options.phase,"originalCommit":"447f2d84a7703c3d8304528badb28680c3d3ebd5","uniqueIds":len(set(all_ids)),
        "uniqueNames":len(set(all_names)),"decodedArtSets":len(records),"categories":dict(Counter(a["categoryId"] for a in records.values())),
        "assets":records}
if options.phase in ("inventory","final"):
    # Normalized silhouette overlap can reveal reused/resized poses missed by file hashes.
    # Similarity alone does not establish taxonomic or artistic duplication.
    masks={}
    for ident,r in records.items():
        with Image.open(root/r["silhouette"]["file"]) as im:
            alpha=im.convert("RGBA").getchannel("A").point(lambda n:255 if n>=128 else 0)
            mask=alpha.crop(alpha.getbbox()).resize((64,64),Image.Resampling.BOX)
            masks[ident]=np.asarray(mask)>=128
    pairs=[]
    for ident in zoo_slots:
        mask=masks[ident]
        others=[]
        for other,reference in masks.items():
            if other==ident: continue
            for aligned,mirrored in [(reference,False),(np.fliplr(reference),True)]:
                overlap=float(np.logical_and(mask,aligned).sum())/float(np.logical_or(mask,aligned).sum())
                others.append((overlap,other,mirrored))
        overlap,nearest,flipped=max(others)
        pairs.append({"animalId":ident,"closest":nearest,"mirrored":flipped,"normalizedMaskIoU":round(overlap,4)})
    report["closestNormalizedSilhouettes"]=pairs
    original=json.loads((out/"baseline-art.json").read_bytes())["assets"]
    for ident,row in original.items():
        require(row==records[ident],ident+": baseline source/portrait/silhouette pixels or bytes changed")
    require(len(records)==125 and all(n==25 for n in report["categories"].values()),"Formal totals")
suffix=(options.phase+"-"+"-".join(a[-3:] for a in options.ids)) if options.phase in ("batch","artbatch") else options.phase
(out/(suffix+"-art.json")).write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(f"{options.phase}: decoded {len(records)} gallery pairs with identical alpha, unique artwork, {len(boards)} zoom-free native boards, {report['categories']}")
