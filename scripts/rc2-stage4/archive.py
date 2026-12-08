"""Pack a tagged checkout, verified production files, rollback, and recorded evidence."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib, json, shutil, subprocess, sys, zipfile
root=Path(sys.argv[1]).resolve()
repo=Path.cwd()
release=root/'release'
release.mkdir(exist_ok=True)
target=root.parent/'pocket-animal-catcher-v1.0.0-rc2-release-candidate.zip'
def git(*args):
    return subprocess.check_output(['git',*map(str,args)],encoding='utf8').strip()
def sha(path):
    with path.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
def load(name):
    return json.loads((root/name).read_bytes())
head=git('rev-parse','HEAD')
branch=git('branch','--show-current')
tag='v1.0.0-rc.2'
assert not git('status','--porcelain')
assert git('rev-parse',tag+'^{commit}')==head and git('rev-parse','HEAD^')==load('baseline.json')['head']
assert not target.exists(),target
runtime=load('runtime-sha256.json')
dist=root/'production'
for path,digest in runtime.items():
    f=dist/path;f.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(repo/'wechat-minigame/dist'/path,f)
    assert sha(f)==digest
assert {f.relative_to(dist).as_posix() for f in dist.rglob('*') if f.is_file()}==runtime.keys()
history=release/'source-history.bundle'
work=root/'archive-in-progress.zip'
(release/'git-history.txt').write_text(git('log','-3','--format=%H %ad %s','--date=iso-strict')+'\n'+tag+'\n'+branch+'\n',encoding='utf8')
(release/'changed-files.txt').write_text(git('-c','core.quotepath=false','diff','--name-status','HEAD^..HEAD')+'\n',encoding='utf8')
with ThreadPoolExecutor(max_workers=2) as ex:
    a=ex.submit(git,'archive','--format=zip','-2','--output='+str(work),'HEAD')
    b=ex.submit(git,'bundle','create',history,'refs/heads/'+branch,'refs/tags/'+tag,'refs/tags/v1.0.0','refs/tags/v1.0.0-rc.1','HEAD')
    a.result();b.result()
bundle=git('bundle','verify',history)
(release/'build-info.json').write_text(json.dumps({'name':'口袋动物捕捉','version':'1.0.0','status':'RC2 待真机综合验收','commit':head,'branch':branch,'tag':tag,'baseline':git('rev-parse','HEAD^'),'sourceDirectory':str(repo),'devToolsImport':str(dist),'portableImport':'wechat-minigame/dist','game.js':runtime['game.js'],'files':len(runtime),'sourceHistorySha256':sha(history),'verify':bundle},ensure_ascii=False,indent=2),encoding='utf8')
backup=root/'stage31-rollback.zip'
assert sha(backup)==load('baseline.json')['rollbackSHA256']
evidence=[p for p in root.rglob('*') if p.is_file() and p.relative_to(root).parts[0] not in {'production','release','archive-in-progress.zip','stage31-rollback.zip','SHA256.txt','platform-source.html'}]
with zipfile.ZipFile(work,'a',compression=zipfile.ZIP_DEFLATED,compresslevel=2) as z:
    original=set(z.namelist())
    for path,digest in runtime.items():
        key='wechat-minigame/dist/'+path
        if key in original:assert hashlib.sha256(z.read(key)).hexdigest()==digest
        else:z.write(dist/path,key)
    for p in (repo/'wechat-minigame/generated').glob('*.json'):
        key=p.relative_to(repo).as_posix()
        if key not in original:z.write(p,key)
    for p in evidence:z.write(p,'验收材料/'+p.relative_to(root).as_posix())
    for p in release.iterdir():
        if p.is_file():z.write(p,'release/'+p.name,compress_type=zipfile.ZIP_STORED if p==history else zipfile.ZIP_DEFLATED)
    z.write(backup,'release/'+backup.name,compress_type=zipfile.ZIP_STORED)
with zipfile.ZipFile(work) as z:
    names=z.namelist();assert len(names)==len(set(names));assert z.testzip() is None
    for path,digest in runtime.items():assert hashlib.sha256(z.read('wechat-minigame/dist/'+path)).hexdigest()==digest
    assert len([key for key in names if key.startswith('验收材料/')])==len(evidence)
    assert '验收材料/index.html' in names
value=sha(work);work.rename(target)
(root/'SHA256.txt').write_text(value+'  '+target.name+'\n',encoding='utf8')
print(json.dumps({'zip':str(target),'bytes':target.stat().st_size,'sha256':value,'commit':head,'tag':tag,'runtimeFiles':len(runtime),'archiveEntries':len(names)},ensure_ascii=False))
