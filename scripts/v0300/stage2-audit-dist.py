"""Audit the static web payload against source pixels and the same 125 level IDs/fingerprints in WeChat."""
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
from PIL import Image

root=Path.cwd()
fs=lambda p: (root/p).read_bytes()
load=lambda p: json.loads(fs(p))
digest=lambda d: sha256(d).hexdigest()
def compare_images(source,pack):
    with Image.open(root/source) as a, Image.open(root/pack) as b:
        assert a.size==b.size==(512,512),(source,pack)
        a=a.convert("RGBA"); b=b.convert("RGBA")
        assert a.getchannel("A").tobytes()==b.getchannel("A").tobytes(),(source,pack,"alpha")
        for im in (a,b):
            im.paste((0,0,0,0),(0,0,*im.size),im.getchannel("A").point(lambda n:255 if n==0 else 0))
        assert a.tobytes()==b.tobytes(),(source,pack,"visible RGB")
def require(condition,why):
    if not condition: raise AssertionError(why)
audit=Path("docs/v0300-stage2/audit")
proof={r["levelId"]:r for r in load(audit/"final-levels.json")["rows"]}
wxroot=Path("wechat-minigame/dist")
webroot=Path("player-dist/content")
pointer=load(webroot/"current.json")
manifest=load(webroot/"releases"/str(pointer["releaseId"])/"manifest.json")
assert manifest["sha256"]==pointer["sha256"]
web=manifest["manifest"]
assert len(web["animals"])==len(web["levels"])==125
weblevels={e["animalId"]:e for e in web["levels"]}
art_rows={e["animalId"]:e for e in web["animals"]}
wx=load("wechat-minigame/generated/runtime-campaign.json")
assert len(wx)==125
assert list(weblevels)==[s["animalId"] for s in wx]
assert Counter(a["categoryId"] for a in wx)==Counter({"domestic":25,"forest":25,"grassland":25,"ocean":25,"zoo":25})
roles={a["sha256"]:(".webp" if a["mime"]=="image/webp" else ".png") for a in web["assets"]}
config=load(wxroot/"game.json")
app_config=load(wxroot/"project.config.json")
before=load(audit/"baseline-wechat.json")
assert digest(app_config["appid"].encode())==before["appIdSha256"]
assert app_config["compileType"]=="game"
samples={a["animalId"] for a in load("campaign/v0300/stage1/roster.json")["samples"]}
seen_paths=set()
rows=[]
for idx,s in enumerate(wx,1):
    aid=s["animalId"]
    level=weblevels[aid]
    case=proof[level["levelId"]]
    assert s["fingerprint"]==case["fingerprint"]==level["sha256"] and s["levelId"]==case["levelId"]
    assert s["version"]==level["version"]==case["version"] and level["sortOrder"]==idx
    assert set(s).isdisjoint(["proof","path","referenceSolution","analysisSummary","solverPath"])
    payload=fs(webroot/"levels"/(level["sha256"]+".json"))
    assert digest(payload)==level["sha256"]
    raw=json.loads(payload)
    assert raw["id"]==level["levelId"] and set(raw).isdisjoint(["proof","referenceSolution","analysisSummary","solutionPath"])
    src=Path("assets/zoo-stage1" if aid in samples else "assets/zoo-stage2" if s["categoryId"]=="zoo" else "assets/cartoon-gallery")/aid
    assets={}
    for role in ["collection","silhouette"]:
        wxpath=wxroot/s[role]
        suffix=roles[art_rows[aid]["assets"][role]]
        webpath=webroot/"assets"/(art_rows[aid]["assets"][role]+suffix)
        assert wxpath.is_file() and wxpath.stat().st_size>0,wxpath
        compare_images(src/(role+suffix),webpath)
        assert digest(fs(webpath))==art_rows[aid]["assets"][role]
        assert s[role] not in seen_paths
        seen_paths.add(s[role])
        assets[role]={"wechatFile":s[role],"wechatBytes":wxpath.stat().st_size,"webFile":webpath.name,
                      "webBytes":webpath.stat().st_size,"webSourcePixelsEqual":True}
    rows.append({"order":idx,"levelId":s["levelId"],"animalId":aid,"fingerprint":s["fingerprint"],"sourcesVerified":assets})
packages=[s["root"].strip("/").split("/")[0] for s in config["subpackages"]]
size=Counter()
for p in wxroot.rglob("*"):
    if not p.is_file() or p.name=="project.private.config.json":continue
    rel=p.relative_to(wxroot)
    for ban in ["node_modules","campaign","reports","docs","editor","backend",".git","solutions","solver"]:
        require(ban not in rel.parts,"Development directory in production: "+str(rel))
    group=rel.parts[0] if rel.parts[0] in packages else "main"
    size[group]+=p.stat().st_size
total=sum(size.values())
assert size["main"]<=4*1024*1024 and total<=30*1024*1024
result={"stages":len(rows),"webGalleryImagesCompared":len(seen_paths),"wechatPathsAndFingerprintsChecked":len(seen_paths),"webRelease":pointer,"wechatGroupsBytes":dict(size),
        "historicalAppIdMatches":True,"wechatTotalBytesWithoutPrivateProjectConfig":total,"baselineWechatBytes":before["beforeTotalBytes"],"baselineMainBytes":before["beforeGroupsBytes"]["main"],"source":"Static web images: decoded visible RGBA and exact alpha. Stage hashes on both clients compared against replayed proof registry. WeChat image pixel-by-pixel results are in integration/packed-pixels.json.","levels":rows}
(audit/"packaged-content.json").write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
print("125 production levels cross-checked across WeChat and static web; 250 static web gallery files match authored art.",size["main"],total)
