"""Create and read back the planning hand-off, including the playable static directory."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root=Path(__file__).resolve().parents[2]
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("output",type=Path)
out=parser.parse_args().output.resolve()
out.mkdir(parents=True,exist_ok=True)
destination=out/"animal-catcher-v0251-stage1.zip"
if destination.exists():raise SystemExit("Choose a new output directory")
def git(*args):
    return subprocess.check_output(["git",*args],cwd=root)
if git("status","--porcelain"):raise SystemExit("Commit the stage worktree before packaging")
members={}
def add(path,name):members[name]=path.read_bytes()
def tree(folder,prefix):
    for p in sorted((root/folder).rglob("*")):
        if p.is_file():add(p,prefix+"/"+p.relative_to(root/folder).as_posix())

tree("stage1-dist","play")
tree("docs/v0251","review")
tree("campaign/v0251","campaign/v0251")
tree("scripts/v0251","scripts/v0251")
add(root/"scripts/v0242/serve-player.mjs","tools/serve-player.mjs")
add(root/"tests/v0251-queue.test.mjs","tests/v0251-queue.test.mjs")
add(root/"docs/v0250/distribution/animal-catcher-v0250-player-web.zip","dev-backup/animal-catcher-v0250-player-web.zip")
members["README.md"]=("# 动物捕捉器 V0.25.1 第一阶段\n\n解压后双击 `Start-Playtest.cmd`，打开[本机试玩](http://127.0.0.1:8251/play/?campaign=internal)。\n\n[试玩说明及实测结果](review/README.md) · [逐关难度曲线](review/curve.html) · [100 关 CSV](review/levels.csv) · [优化工具说明](review/tool.md)\n").encode("utf-8")
members["Start-Playtest.cmd"]=b"@echo off\r\ncd /d \"%~dp0\"\r\necho Open http://127.0.0.1:8251/play/?campaign=internal\r\nnode tools/serve-player.mjs 8251 play\r\nif errorlevel 1 pause\r\n"
members["git-history/commits.txt"]=git("log","--format=%H %s","aa9eb33..HEAD")
members["git-history/changes.txt"]=git("-c","core.quotePath=false","diff","--name-status","aa9eb33..HEAD")
bundle=out/"stage1-incremental.bundle"
subprocess.run(["git","bundle","create",str(bundle),"aa9eb33..HEAD"],cwd=root,check=True)
subprocess.run(["git","bundle","verify",str(bundle)],cwd=root,check=True)
add(bundle,"git-history/stage1-incremental.bundle")
head=git("rev-parse","HEAD").decode().strip()
members["git-history/base-and-head.json"]=json.dumps({"baseline":git("rev-parse","aa9eb33").decode().strip(),"head":head}).encode()
sha=lambda b:hashlib.sha256(b).hexdigest()
members["SHA256SUMS.txt"]="".join(sha(b)+"  "+k+"\n" for k,b in sorted(members.items())).encode()
with ZipFile(destination,"x",ZIP_DEFLATED,compresslevel=7) as z:
    for k,b in sorted(members.items()):z.writestr(k,b)
with ZipFile(destination) as z:
    assert z.testzip() is None and set(z.namelist())==set(members)
    for k,b in members.items():assert z.read(k)==b,k
report={"archive":destination.name,"bytes":destination.stat().st_size,"sha256":sha(destination.read_bytes()),"checkedFiles":len(members),"head":head,"passed":True}
(out/"package-verification.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
print(json.dumps(report))
