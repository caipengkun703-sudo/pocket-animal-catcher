"""Check the 1.2.1 delivery against the actual Stage7 RC2 upload and selected inputs.
Run after the RC build, replay and screen tests. All release inputs are read-only.
Usage: python -X utf8 scripts/v1211/protect.py DELIVERY STAGE7 RC2_ZIP SELECTION IDE_COPY
"""
import hashlib
import json
from collections import Counter
from pathlib import Path
import re
import sys
import zipfile

if not __debug__:
    raise RuntimeError("Run without -O")
out, stage7, archive, selected, ide = map(Path, sys.argv[1:])
repo = Path(__file__).resolve().parents[2]
reports = out / "reports"
runtime = out / "wechat-release"
we = repo / "wechat-minigame"
sha = lambda raw: hashlib.sha256(raw).hexdigest()
read = lambda p: json.loads(p.read_bytes())
def checksum(p):
    with p.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()
def hashes(folder):
    return {p.relative_to(folder).as_posix(): checksum(p) for p in sorted(folder.rglob("*")) if p.is_file()}
def write(name, payload):
    (reports / name).write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf8")

request = read(stage7 / "upload-request.json")
commit = "ad2cb0b4f212422e96f22ef5bea0ae27a1e5e902"
assert request["version"] == "1.2.0" and request["commit"] == commit
manifest = stage7 / "upload-precheck.sha256"
assert checksum(manifest) == "dd7b3a70a36bad90f063f1b482751505a2e068bab5fd13d53599cc9cb132c4d1"
old = {k: h for h,k in (line.split("  ", 1) for line in manifest.read_text(encoding="utf-8-sig").splitlines())}
assert len(old) == 480
arch_sha = checksum(archive)
assert arch_sha == "ef1ebb192348482058757d161d80aef7dd75844bd7f9a8f8255f832c714032b6"
with zipfile.ZipFile(archive) as z:
    raw = {k: z.read("wechat-release/"+k) for k in old}
    assert {p: sha(b) for p,b in raw.items()} == old
    # Only the approved content, save adapter, version, build and tests can differ.
    changed = []
    protected = {}
    for member in z.namelist():
        if not member.startswith("source/") or member.endswith("/"):
            continue
        key = member[7:]
        before = sha(z.read(member))
        if before != checksum(repo / key):
            changed.append(key)
        else:
            protected[key] = before
    assert set(changed) == {"package.json", "package-lock.json", "scripts/v1600/candidate.mjs",
        "scripts/v1601/home-test.mjs", "tests/wechat-capture-practice.test.mjs",
        "wechat-minigame/build.mjs", "wechat-minigame/content/Tutorial-00.json",
        "wechat-minigame/src/content-save.ts", "wechat-minigame/src/operations-session.ts",
        "wechat-minigame/src/version.ts", "wechat-minigame/tests/capture-practice-browser.mjs"}, changed
assert hashes(selected) == hashes(repo / "campaign/v121-chick")
new = hashes(runtime)
assert new == hashes(we / "dist-wechat-rc") == hashes(ide)
assert new.keys() == old.keys()
diff = [k for k in old if old[k] != new[k]]
assert sorted(diff) == ["game.js","project.config.json"],diff
config = read(runtime / "project.config.json")
assert config == dict(json.loads(raw["project.config.json"]),projectname="animal-catcher-121-chick",description="口袋动物捕捉 V1.2.1")
assert config["appid"]=="wx56489b7ba013ff7a"
game = read(runtime / "game.json")
assert game["openDataContext"] == "ranking-open-data"
code = (runtime / "game.js").read_text(encoding="utf8")
units = read(we / "ad-units.production.json")
assert len(units)==6 and len(set(units.values()))==3
for body in [code,raw["game.js"].decode()]:
    assert sorted(re.findall("adunit-[a-f0-9]{16}",body))==sorted(units.values())
    for key in ["createRewardedVideoAd","adAmount:1","getOpenDataContext","scope.WxFriendInteraction",
                "requirePrivacyAuthorize","createGameClubButton","pixel:180"]:
        assert key in body,key
    for bad in ["重新体验捕捉","practice-book","VConsole","preview-chick","Chick-Play"]:
        assert bad not in body,bad
# Both games ship the protocol validator which reads the optional property.
# Reject actual solution data, not the validator's property reads.
assert code.count("referenceSolution")==raw["game.js"].decode().count("referenceSolution")
assert not re.search(r'\breferenceSolution\b["\x27]?\s*:',code)
for kind in ("trial","R001"):
    cols=read(selected/kind/"proof.json")["path"]
    assert json.dumps(cols,separators=(",",":")) not in code
assert "1.2.1" in code
sub = [item["root"] for item in game["subpackages"]]
def sizes(pairs):
    grouped = Counter()
    for key,n in pairs.items():
        grouped[next((prefix for prefix in sub if key.startswith(prefix)),"main")] += n
    return {**grouped,"total":sum(pairs.values())}
before_size = sizes({k:len(b) for k,b in raw.items()})
after_size = sizes({k:(runtime/k).stat().st_size for k in new})
for k in sub:
    assert before_size[k] == after_size[k] > 0
catalog = we / "generated/runtime-stage53.json"
entries = read(catalog)
assert len(entries) == 210 and b'referenceSolution' not in catalog.read_bytes()
for role in ["collection","silhouette"]:
    paths = {e[role]+".bin" for e in entries}
    assert len(paths) == 210 and paths <= new.keys()
islands = sorted(k for k in new if "island" in k and k.endswith("webp.bin"))
assert len(islands) == 7
labels = Counter(e["label"] for e in entries)
assert labels=={"轻松":32,"普通":48,"困难":83,"挑战":47}
categories = Counter(e["category"] for e in entries)
assert len(categories)==7 and set(categories.values())=={30}
replays = read(reports / "solve/replay-210.json")
assert checksum(catalog) == replays["packedSha256"]
assert not replays["baseline"] and replays["baseCommit"]==commit
assert len(replays["rows"])==len(entries)
for row in [replays["trial"], *replays["rows"]]:
    assert checksum(reports / "solve" / row["file"]) == row["proofSha256"]
    assert row["verified"] and row["remaining"]==0 and row["outcome"]=="win"
    if row["order"] is not None:
        assert row["fingerprint"] == entries[row["order"]-1]["fingerprint"]
for name,ref in [("old",old),("new",new)]:
    evidence=read(reports / "screens" / (name+"-screens.json"))
    assert evidence["passed"] and evidence["binary"]["sha256"]==ref["game.js"]
    for item in evidence["screens"]:
        assert checksum(reports / "screens" / item["file"]) == item["sha256"]
write("build-check.json",dict(base=commit,archive=arch_sha,uploadManifest=checksum(manifest),unchangedSource=len(protected),
    modifiedSource=changed,selection=hashes(selected),unchangedRuntime=len(new)-len(diff),changedRuntime=diff,
    oldSizes=before_size,sizes=after_size,ideFilesVerified=len(new),labels=labels,categories=categories,
    appid=config["appid"],units=units,islands=islands,catalog=checksum(catalog),live=dict(hashes=new)))
print(len(old),"Stage7 files,",len(protected),"unchanged source files,",len(new),"candidate files, changes:",diff)
print(before_size,after_size)
print("PASS")
