"""Independent, read-only comparison of Stage3.1 records and Stage3.2 selected baseline.
Python 3 + Pillow. No code is imported from the game, engine or release scripts.
"""
import argparse
import copy
import hashlib
import json
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

if not __debug__:
    raise RuntimeError("Checks require Python assertions. Disable -O and PYTHONOPTIMIZE.")

votes = {135: ("N07", 31), 144: ("N16", 32.5), 145: ("N17", 41),
         159: ("N30", 41), 163: ("N34", 32), 164: ("N35", 42)}
sample_orders = [126, 127, 130, 151, 170]
names = ["轻松", "普通", "困难", "挑战"]
expected_labels = dict(zip(names, [25, 41, 69, 40]))
expected_cats = {k: 25 for k in "domestic forest grassland ocean zoo prehistoric insect".split()}
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--source", type=Path, default=Path("D:/AnimalCatcher/v120-stage3.1-review"))
parser.add_argument("--target", type=Path, default=Path("D:/AnimalCatcher/animal-catcher-175-v1.2.0-final"))
parser.add_argument("--archive", type=Path)
parser.add_argument("--preflight", action="store_true")
args = parser.parse_args()
review = args.source.resolve()
old = review / "candidate-175"
new = args.target.resolve()
load = lambda path: json.loads(path.read_bytes())
digest = lambda data: hashlib.sha256(data).hexdigest()
hashfile = lambda path: digest(path.read_bytes())
baseline = old / "reports/candidate-175.json"
assert hashfile(baseline) == "7db93eb63909997d67f886cc423cc3abb3610b70c3acdecc1e1eb81b3518c679"
src = load(baseline)["levels"]
pairs = {row["order"]: row for row in load(review / "validation/comparison.json")["levels"]}
assert set(pairs) == {132, *votes}
assert [x["displayOrder"] for x in src if x.get("sample")] == sample_orders
assert src[131]["V2"] == 44
dst = None if args.preflight else load(new/"reports/final-175.json")["levels"]
assert len(src) == 175 and (not dst or len(dst) == 175)
for k in ("id", "levelId", "animalId", "displayOrder"):
    assert len({x[k] for x in src}) == 175
log = Counter()
prepared = []

def check_sha(root):
    seen = set()
    for row in (root/"SHA256SUMS.txt").read_text(encoding="utf-8-sig").splitlines():
        expected, file = row[:64], row[66:]
        assert file not in seen and (root/file).resolve().is_relative_to(root), file
        assert hashfile(root/file) == expected, file
        seen.add(file)
    all_files = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()}
    assert all_files == seen | {"SHA256SUMS.txt"}, seen ^ all_files
    return len(seen)

def file_at(root, ref):
    path = root / ref["file"]
    assert path.resolve().is_relative_to(root)
    assert hashfile(path) == ref["sha256"], str(path)
    return path

def balls(queue):
    return [[(b["id"], b["c"], b["n"]) for b in lane] for lane in queue]

def totals(balls):
    sums = Counter()
    for b in balls:
        assert b["c"] in range(6) and b["n"] > 0
        sums[b["c"]] += b["n"]
    return sums

def check_proof(level, proof, n):
    assert proof["capacity"] == 5 and not (proof["usesTools"] or proof["ad"] or proof["rescue"])
    assert len(proof["frames"]) == len(proof["path"]) + 1
    queue = level["queue"]
    cells = level["board"]["cells"]
    width = level["board"]["width"]
    activated, parallel, selected = {}, set(), set()
    for i, frame in enumerate(proof["frames"]):
        state = frame["state"]
        same = state["q"]
        assert frame["step"] == i and frame["visibleQueue"] == [col[:3] for col in same]
        assert len(state["a"]) == len(cells)
        assert state["a"].count(-1) + frame["remainingPixels"] == len(cells)
        pos = {b["id"]:(c,j) for c,col in enumerate(same) for j,b in enumerate(col)}
        if i == 0:
            assert state["a"] == cells and not state["ss"] and balls(same) == balls(queue)
        else:
            pick = frame["selected"]
            taken = {b["column"] for b in pick}
            before = proof["frames"][i-1]["state"]
            empty = 5 - len(before["ss"])
            assert frame["column"] == proof["path"][i-1] and frame["column"] in taken
            assert 1 <= len(pick) == len(taken) <= min(empty, 2)
            front = before["q"]
            assert balls(same) == balls([lane[int(c in taken):] for c,lane in enumerate(front)])
            for b in pick:
                head = front[b["column"]][0]
                assert (b["id"], b["c"], b["n"]) == (head["id"],head["c"],head["n"])
                assert b["id"] not in selected
                selected.add(b["id"])
            if len(pick) == 2:
                key = tuple(sorted(b["id"] for b in pick))
                assert key in activated and key not in parallel
                assert sorted(front[c][0]["bond"] for c in taken) == list(key)
                parallel.add(key)
            else:
                assert not front[frame["column"]][0].get("bond")
            # Independently conserve the nonempty board tail and each colour per step.
            # Removed cells must form the bottom prefix of each nonempty column.
            prior, now = before["a"], state["a"]
            removed = Counter()
            remaining = set()
            for j, color in enumerate(prior):
                if now[j] == color:
                    if color >= 0:
                        remaining.add(j%width)
                else:
                    assert color >= 0 and now[j] == -1
                    removed[color] += 1
            for c in remaining:
                seen = False
                for j in range(c,len(prior),width):
                    if prior[j] >= 0:
                        if now[j] == -1: seen = True
                        else: assert not seen, (n,i,c)
            assert sum(removed.values()) == frame["removed"]
            assert totals(before["ss"]+pick) == totals(state["ss"]) + removed
        for col in same:
            for b in col:
                partner = b.get("bond")
                if not partner:
                    continue
                u,w = pos[partner]
                assert same[u][w].get("bond") == b["id"]
                key = tuple(sorted((b["id"],partner)))
                if key not in activated:
                    v,z = pos[b["id"]]
                    assert abs(u-v)==1 and {z,w}=={0,1}
                    activated[key] = i
        assert len(state["ss"]) <= 5 and frame["pressure"]["allocationOccupancy"] <= 5
        log["frames"] += 1
    assert frame["status"] == "win" and frame["remainingPixels"] == 0 and not state["ss"]
    assert selected == {b["id"] for lane in queue for b in lane}
    assert activated == {tuple(sorted(p["ids"])):p["step"] for p in proof["bonds"]["activations"]}
    assert set(activated) == parallel
    assert len(parallel) == len(proof["bonds"]["selected"])
    log["simultaneousPairPicks"] += len(parallel)
    log["proofSteps"] += len(proof["path"])
    log["terminalWins"] += 1

def check_level(old_row,n):
    assert old_row["displayOrder"] == n
    ident = old_row["id"]
    row = dst[n-1] if dst is not None else copy.deepcopy(old_row)
    if n in votes:
        assert votes[n][0] == ident and pairs[n]["original"]["fingerprint"] == old_row["fingerprint"]
        prop = pairs[n]["proposal"]
        if args.preflight:
            row.update({k:prop[k] for k in ["V1","V2","label","fingerprint"]})
            row["win"]=prop["rates"]
        assert row["V2"] == votes[n][1] and row["fingerprint"] == prop["fingerprint"]
        assert row["fingerprint"] != old_row["fingerprint"]
        assert row["win"] == prop["rates"]
        log["proposalRefs"] += 1
    else:
        assert row["fingerprint"] == old_row["fingerprint"] and row["V2"] == old_row["V2"]
        log["retainedRefs"] += 1
    for k in ("id","name","category","animalId","levelId","displayOrder","internalOrder","label","rank","pixels","width","height","balls","colors"):
        assert row[k] == old_row[k],(n,k)
    artfiles={}
    assert set(old_row["art"]) == set(row["art"])
    for key,ref in old_row["art"].items():
        original=file_at(old,ref)
        working=original if args.preflight else file_at(new,row["art"][key])
        assert original.read_bytes() == working.read_bytes()
        artfiles[key]=working
        log["unchanged_"+key]+=1
    if n >= 126:
        image=old/"stage3-50/art"/(ident+"-large.png")
        if not args.preflight:
            assert image.read_bytes()==(new/image.relative_to(old)).read_bytes()
        log["previews"]+=1
    files={}
    for key,ext in (("data",".json"),("proof",".proof.json"),("stats",".stats.json")):
        source=file_at(old,old_row[key]) if n not in votes else review/"proposal/data"/(ident+ext)
        working=source if args.preflight else file_at(new,row[key])
        assert source.read_bytes() == working.read_bytes(),(n,key,"incorrect source")
        files[key]=working
        log["source_matches_"+key]+=1
    q,p,t=(load(files[k]) for k in ["data","proof","stats"])
    if n in votes:
        expected=load(file_at(old,old_row["data"]))
        for col,one,two in pairs[n]["changes"]:
            lane=expected["queue"][col-1]
            first,second=lane[one-1],lane[two-1]
            assert not any(b.get(k) for b in (first,second) for k in ["bond","pendingBond"])
            lane[one-1],lane[two-1]=second,first
            log["unboundSwaps"]+=1
        assert expected==q
    assert q["id"]==row["levelId"] and q["order"]==row["internalOrder"]
    assert p["fingerprint"]==t["fingerprint"]==row["fingerprint"]
    assert t["score"]==row["V1"]==t["scoring"]["value"]
    assert len(t["groups"])==2 and sum(g["scoreV2"] for g in t["groups"]) / 2 == row["V2"]
    assert [round(100*g["wins"]/g["runs"],5) for g in t["policies"]]==row["win"]
    rank=1+sum(row["V2"]>limit for limit in [20,30,40])
    assert row["rank"]==rank and row["label"]==names[rank-1]
    m=load(artfiles["matrix"])
    assert m["palette"]==q["palette"] and m["name"]==row["name"]
    assert len(m["palette"])==len(set(m["palette"]))==6
    cells=[-1 if c=="." else int(c) for line in m["rows"] for c in line]
    assert q["board"]["cells"]==cells
    assert q["board"]["width"]==row["width"] and q["board"]["height"]==row["height"]
    with Image.open(artfiles["pixel"]) as img:
        assert img.size==(row["width"],row["height"])
        colors=[bytes.fromhex(x[1:])+b"\xff" for x in q["palette"]]+[bytes(4)]
        assert b"".join(colors[j] for j in cells) == img.convert("RGBA").tobytes()
    if "hd" in artfiles:
        with Image.open(artfiles["hd"]) as hd, Image.open(artfiles["shadow"]) as sh:
            assert hd.size==sh.size
            assert hd.convert("RGBA").getchannel("A").tobytes()==sh.convert("RGBA").getchannel("A").tobytes()
    queue=[x for lane in q["queue"] for x in lane]
    assert len(q["queue"])==4 and len(queue)==len({v["id"] for v in queue})==row["balls"]
    counted=Counter(c for c in cells if c>=0)
    assert counted==totals(queue) and len(counted)==6 and sum(counted.values())==row["pixels"]
    assert [counted[i] for i in range(6)]==row["colors"]
    assert q["rules"]["slotCapacity"]==5 and q["rules"]["visibleRows"]==3
    assert len(p["path"])==row["steps"]
    check_proof(q,p,n)
    log["pixels"]+=row["pixels"]
    return {"order":n,"id":ident,"animal":row["name"],"animalId":row["animalId"],"category":row["category"],
            "selected":"proposal" if n in votes else "original","V1":row["V1"],"V2":row["V2"],"tier":row["label"],
            "fp":row["fingerprint"],"level":hashfile(files["data"]),"proof":hashfile(files["proof"]),"steps":row["steps"],
            "pixel":hashfile(artfiles["pixel"]),"matrix":hashfile(artfiles["matrix"])}

log["source_manifest"]=check_sha(review)
for n,x in enumerate(src,1):
    try:
        prepared.append(check_level(x,n))
    except BaseException:
        print("failed at",n,x["name"])
        raise
assert Counter(row["tier"] for row in prepared)==expected_labels
assert Counter(row["category"] for row in prepared)==expected_cats
assert log["terminalWins"]==175 and log["unboundSwaps"]==7
assert log["frames"]==9758 and log["simultaneousPairPicks"]==261
assert log["unchanged_hd"]==log["unchanged_shadow"]==130
assert log["pixels"]==111858
output={"phase":"sources-only" if args.preflight else "selected-final",
        "method":"Source comparisons and independent proof-frame invariants. No new strategy simulation. No game engine import.",
        "categories":expected_cats, "tiers":expected_labels,"checks":dict(log),"records":prepared}
if dst is not None:
    preflight=load(Path(__file__).with_name("expected.json"))
    assert preflight["records"]==prepared
    output["comparisonAgainstExpected"]=len(prepared)
    log["final_manifest"]=check_sha(new)
    idx=load(new/"reports/final-175.json")
    assert idx["stage31Adopted"]==list(votes) and idx["stage31Kept"]==[132]
    assert idx["production"] is False and idx["baseline"]=="animal-catcher-175-v1.2.0-final"
    assert idx["labels"]==expected_labels and idx["counts"]==expected_cats
    assert hashfile(new/"reports/final-175.json")==load(new/"reports/freeze.json")["finalIndexSha256"]
    assert not (new/"reports/candidate-175.json").exists()
    cat_names=["家养动物","森林动物","草原动物","海洋动物","动物园","史前动物","昆虫王国"]
    for code,localized,item in zip(expected_cats,cat_names,idx["categories"],strict=True):
        assert item["code"]==code and item["name"]==localized
        assert item["displayOrders"]==[x["displayOrder"] for x in dst if x["category"]==code]
        assert all(x["categoryName"]==localized for x in dst if x["category"]==code)
    for file,count in [("catalog",50),("order",50),("roster",45),("paths/summary",50)]:
        collection=load(new/f"stage3-50/{file}.json")
        assert len(collection)==len({x["id"]for x in collection})==count
        for x in collection:
            y=dst[x["order"]-1]
            for k,v in x.items():
                assert y[k]==v,(x["order"],file,k,v,y.get(k))
            log["index_entries"]+=1
    for rec in dst[125:]:
        n,ident=rec["displayOrder"],rec["id"]
        kind="historical" if rec["sample"] else "new"
        prefix=Path("stage3-50")/"analysis"/kind
        assert rec["stage31Adopted"]==(n in votes)
        assert rec["stage31OriginalFingerprint"]==src[n-1]["fingerprint"]
        for suffix in ("-A.json","-B.json","-A.json.gz","-B.json.gz","-branches.json"):
            filename=ident+suffix
            expected=review/"proposal"/"analysis"/kind/filename if n in votes else old/prefix/filename
            assert expected.read_bytes()==(new/prefix/filename).read_bytes(),(n,suffix)
            log["archived_traces_or_branches"]+=1
        path=Path("stage3-50/paths/results")/(ident+".json")
        expected=review/"paths/proposal"/(ident+".json") if n in votes else old/path
        assert expected.read_bytes()==(new/path).read_bytes(),(n,"path")
        log["archived_paths"]+=1
    if args.archive:
        finalhash=hashfile(args.archive)
        assert finalhash==Path(str(args.archive)+".sha256").read_text(encoding="utf-8-sig").split()[0]
        with ZipFile(args.archive) as z:
            nameset={p.relative_to(new).as_posix() for p in new.rglob("*") if p.is_file()}
            zi=[name for name in z.namelist() if not name.endswith("/")]
            prefix="" if "SHA256SUMS.txt" in zi else new.name+"/"
            assert len(zi)==len(nameset) and set(zi)=={prefix+x for x in nameset}
            for file in nameset: assert z.read(prefix+file)==(new/file).read_bytes(),file
            output["zip"]={"sha256":finalhash,"verified":len(zi)}
    output["checks"]=dict(log)
    output["finalIndexSHA256"]=hashfile(new/"reports/final-175.json")
print(output["phase"],dict(log))
Path(__file__).with_name("expected.json" if args.preflight else "crosscheck.json").write_text(json.dumps(output,ensure_ascii=False,indent=1)+"\n",encoding="utf8")
