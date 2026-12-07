"""Pack a tested and tagged RC, its upload directory, dev-only package and complete Git history."""
import argparse
import hashlib
import json
import subprocess
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DOCS = Path("docs/v100-rc")
TAG = "v1.0.0-rc.1"
BASE = "3c647e9"
PROD = "pocket-animal-catcher-v100-wechat-production.zip"
RELEASE = "pocket-animal-catcher-v100-release-candidate.zip"

def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])

def sha(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()

def read(name):
    return json.loads((ROOT / DOCS / name).read_bytes())

def native_zip(directory, target):
    files = sorted(p for p in directory.rglob("*") if p.is_file() and p.name != "project.private.config.json")
    with zipfile.ZipFile(target,"w",zipfile.ZIP_DEFLATED,compresslevel=4) as z:
        for path in files:
            z.write(path,path.relative_to(directory).as_posix())
    with zipfile.ZipFile(target) as z:
        assert z.testzip() is None and {"game.js","game.json","project.config.json"} <= set(z.namelist())
        return {p.relative_to(directory).as_posix():sha(p) for p in files}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination",type=Path)
    dest=parser.parse_args().destination.resolve()
    if any((dest/n).exists() for n in [PROD, RELEASE]):
        raise SystemExit("Release file already exists; choose a fresh destination.")
    dest.mkdir(parents=True,exist_ok=True)
    head=git("rev-parse","HEAD").decode().strip()
    assert git("rev-parse",TAG+"^{}").decode().strip()==head
    assert not git("status","--porcelain","--untracked-files=no").strip()
    prod=ROOT/"wechat-minigame/dist"
    verified=read("verified-build.json")
    assert verified["gameJsSha256"]==sha(prod/"game.js")
    assert len(verified["levels"])==125 and verified["rewardedVideo"]["placementCount"]==3
    assert read("regression/final-levels.json")["proofs"]==125
    assert read("regression/upgrade-save.json")["continuedTo121AndReopened"]
    assert read("stability/canvas-stability.json")["passed"]
    interaction=read("interaction/interaction.json")
    assert interaction["passed"] and interaction["binary"]["sha256"]==verified["gameJsSha256"]
    assert {c["tool"] for c in interaction["cases"] if c.get("entry")=="zero-stock-ad"}=={"undo","extra","grab","net"}
    for movie in interaction["movies"]:
        assert sha(ROOT/DOCS/"interaction"/(movie["name"]+".mp4"))==movie["sha256"]
    assert read("release-isolation.json")["gameJsSha256"]==verified["gameJsSha256"]
    assert (ROOT/DOCS/"devices/iphone-level009-extra.jpg").is_file()
    assert 0<read("wechat-preview-info.json")["size"]["total"]<=30*1024**2
    with tempfile.TemporaryDirectory(dir=dest,prefix="rc-pack-") as temp:
        tmp=Path(temp)
        prod_files=native_zip(prod,tmp/PROD)
        assert len(prod_files)==verified["files"]
        development=tmp/"wechat-development-test.zip"
        native_zip(ROOT/"wechat-minigame/dist-test",development)
        portable=tmp/"source-history.bundle"
        git("bundle","create",str(portable),git("symbolic-ref","HEAD").decode().strip(),"refs/tags/"+TAG,"HEAD")
        git("bundle","verify",str(portable))
        archive=tmp/RELEASE
        git("archive","--format=zip","-3","--output="+str(archive),"HEAD")
        manifest={"commit":head,"tag":TAG,"base":BASE,"uploadDirectory":"wechat-minigame/dist","productionZipSha256":sha(tmp/PROD),"files":prod_files}
        with zipfile.ZipFile(archive,"a",zipfile.ZIP_DEFLATED,compresslevel=4) as z:
            for name in prod_files:
                z.write(prod/name,"wechat-minigame/dist/"+name)
            for path in [tmp/PROD,development,portable]:
                z.write(path,"release/"+path.name,compress_type=zipfile.ZIP_STORED)
            z.writestr("release/manifest.json",json.dumps(manifest,ensure_ascii=False,indent=2))
            z.writestr("release/git-history.txt",git("log","--date=iso-strict","--pretty=format:%h %ad %s"))
            z.writestr("release/changed-files.txt",git("-c","core.quotepath=false","diff","--name-status",BASE,head))
        with zipfile.ZipFile(archive) as z:
            assert z.testzip() is None and len(z.namelist())==len(set(z.namelist()))
            assert not any(n.endswith(("/appid.local.txt","/project.private.config.json","/ad-units.local.json")) for n in z.namelist())
            assert hashlib.sha256(z.read("wechat-minigame/dist/game.js")).hexdigest()==verified["gameJsSha256"]
        (tmp/PROD).rename(dest/PROD)
        archive.rename(dest/RELEASE)
    for name in (PROD,RELEASE):
        print(name,(dest/name).stat().st_size,sha(dest/name))

if __name__=="__main__":
    main()
