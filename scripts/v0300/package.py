"""Archive the committed source plus the verified lab build; no dependency or private local data."""
import hashlib, subprocess, sys, zipfile
from pathlib import Path
root=Path(__file__).resolve().parents[2]
out=Path(sys.argv[1]).resolve()
if out.exists():raise SystemExit('Choose a new package location')
tmp=out.with_name(out.name+'.partial')
if tmp.exists():raise SystemExit('Previous partial package needs inspection')
def git(*args):return subprocess.check_output(['git','-C',str(root),*args])
if git('status','--porcelain','--untracked-files=no').strip():raise SystemExit('Commit source and reports before packaging')
subprocess.run(['git','-C',str(root),'archive','--format=zip','-3','--output='+str(tmp),'HEAD'],check=True)
docs=root/'docs/v0300-stage1'
dist=root/'wechat-minigame/dist-zoo'
with zipfile.ZipFile(tmp,'a',compression=zipfile.ZIP_DEFLATED,compresslevel=3) as z:
    for p in sorted(dist.rglob('*')):
        if p.is_file() and p.name!='project.private.config.json':
            z.write(p,p.relative_to(root).as_posix())
    z.writestr('docs/v0300-stage1/git-history.txt',git('log','--date=short','--pretty=format:%h %ad %s'))
    z.writestr('docs/v0300-stage1/changed-files.txt',git('diff','--name-status','43ec138','HEAD'))
with zipfile.ZipFile(tmp) as z:
    assert z.testzip() is None
    for p in ['game.js','game.json','project.config.json']:
        with z.open('wechat-minigame/dist-zoo/'+p) as f:
            assert hashlib.sha256(f.read()).digest()==hashlib.sha256((dist/p).read_bytes()).digest()
    assert len([n for n in z.namelist() if n.startswith('campaign/v0300/stage1/levels/') and n.endswith('.json')])==5
tmp.rename(out)
print(out,out.stat().st_size,hashlib.file_digest(out.open('rb'),'sha256').hexdigest())
