"""Archive the committed source plus the verified lab build; no dependency or private local data."""
import argparse, hashlib, json, subprocess, zipfile
from pathlib import Path
root=Path(__file__).resolve().parents[2]
parser=argparse.ArgumentParser()
parser.add_argument('output',type=Path)
parser.add_argument('--difficulty-v2',action='store_true')
args=parser.parse_args()
out=args.output.resolve()
if out.exists():raise SystemExit('Choose a new package location')
tmp=out.with_name(out.name+'.partial')
if tmp.exists():raise SystemExit('Previous partial package needs inspection')
def git(*args):return subprocess.check_output(['git','-C',str(root),*args])
if git('status','--porcelain','--untracked-files=no').strip():raise SystemExit('Commit source and reports before packaging')
subprocess.run(['git','-C',str(root),'archive','--format=zip','-3','--output='+str(tmp),'HEAD'],check=True)
docs=root/'docs/v0300-stage1'
dist=root/'wechat-minigame'/('dist-zoo-difficulty-v2' if args.difficulty_v2 else 'dist-zoo')
evidence=docs/'difficulty-v2' if args.difficulty_v2 else docs
prefix=evidence.relative_to(root).as_posix()
if args.difficulty_v2:
    binary=hashlib.file_digest((dist/'game.js').open('rb'),'sha256').hexdigest()
    campaign=root/'campaign/v0300/difficulty-v2/selected'
    stages=list(campaign.glob('*.json'))
    assert len(stages)==5
    for source in stages:
        entry=json.loads(source.read_bytes())
        check=json.loads((evidence/'touch'/entry['animalId']/'report.json').read_bytes())
        assert check['passed'] and check['fingerprint']==entry['proof']['fingerprint']
        assert check['binary']['sha256']==binary
with zipfile.ZipFile(tmp,'a',compression=zipfile.ZIP_DEFLATED,compresslevel=3) as z:
    for p in sorted(dist.rglob('*')):
        if p.is_file() and p.name!='project.private.config.json':
            z.write(p,p.relative_to(root).as_posix())
    z.writestr(prefix+'/git-history.txt',git('log','--date=short','--pretty=format:%h %ad %s'))
    z.writestr(prefix+'/changed-files.txt',git('diff','--name-status','6766243' if args.difficulty_v2 else '43ec138','HEAD'))
with zipfile.ZipFile(tmp) as z:
    assert z.testzip() is None
    for p in ['game.js','game.json','project.config.json']:
        with z.open((dist/p).relative_to(root).as_posix()) as f:
            assert hashlib.sha256(f.read()).digest()==hashlib.sha256((dist/p).read_bytes()).digest()
    assert len([n for n in z.namelist() if n.startswith('campaign/v0300/stage1/levels/') and n.endswith('.json')])==5
tmp.rename(out)
print(out,out.stat().st_size,hashlib.file_digest(out.open('rb'),'sha256').hexdigest())
