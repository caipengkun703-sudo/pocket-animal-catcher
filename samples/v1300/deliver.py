"""Assemble an independent review-only tree. Never touches the stable package or WeChat CLI."""
from pathlib import Path
import hashlib, json, shutil, subprocess, sys, zipfile
root=Path(__file__).resolve().parent
repo=root.parents[1]
base='f2d8c8100a91e2bdae9256262581ec3a3311c74c'
out=Path(sys.argv[1]) if len(sys.argv)>1 else Path('D:/AnimalCatcher/v120-stage3-review')
freeze=out/'remaster-125-v2-final'
filename=out.parent/'pocket-animal-catcher-v1.2.0-stage3-review.zip'
assets=out.parent/'pocket-animal-catcher-v1.2.0-stage3-pixels45.zip'
def sha(file):return hashlib.sha256(file.read_bytes()).hexdigest()
def git(*args):
    return subprocess.check_output(['git','-c','core.quotepath=false',*args],cwd=repo).decode('utf8').strip()
assert git('branch','--show-current')=='feature/v1.2.0-animal-expansion'
assert not git('status','--porcelain','--','samples/v1240','samples/v1300')
assert sha(freeze/'manifest.json')=='f3863c6d958109ddd3be26ad8b649a4cd0ec26d77bc7c71511069f340f19fd80'
assert not filename.exists() and not assets.exists(),'Refuse to overwrite an earlier ZIP'
files=git('diff','--name-only',base,'HEAD').splitlines()
assert all(p.startswith(('samples/v1240/','samples/v1300/')) for p in files)
assert not any(set(p.split('/')) & {'smoke','pilot','partial.json'} for p in files)
assert len(files)>650
def cp(path,t):
    assert not t.is_relative_to(freeze) and t.is_relative_to(out)
    t.parent.mkdir(parents=True,exist_ok=True)
    if t.exists(): assert sha(path)==sha(t),str(t)+' already exists with different bytes'
    else: shutil.copyfile(path,t)
for path in files:
    src=repo/path
    if src.name.startswith('.'):continue
    if src.suffix in ['.mjs','.js','.css','.py'] and src.name not in ['game.js','verify-175.mjs']:
        cp(src,out/'sources'/path)
    elif path.startswith('samples/v1240/'):
        cp(src,out/'reports'/'stage2.4'/src.name)
    elif src.name=='home.html':cp(src,out/'sources'/path)
    else:
        part=src.relative_to(root)
        direct=part.parts[0] in ['web','wx','reports','README.md','verify-175.mjs']
        cp(src,(out if direct else out/'stage3-50')/part)
for i in range(1,6):
    name=f'S{i:02d}'
    for suffix in ('.png','.json','-large.png','-shadow.png','-hd.png'):
        cp(root.parent/'v120'/'art'/(name+suffix),out/'stage3-50/art'/(name+suffix))
    for suffix in ('.json','.proof.json','.stats.json'):
        cp(root.parent/'v120'/'data'/(name+suffix),out/'stage3-50/data'/(name+suffix))
    for suffix in ('-A.json','-B.json','-A.json.gz','-B.json.gz','-branches.json'):
        cp(root.parent/'v120'/'analysis'/(name+suffix),out/'stage3-50/analysis/historical'/(name+suffix))
record='分支 '+git('branch','--show-current')+'\n基线 '+base+'\n稳定版 v1.1.0 '+git('rev-parse','v1.1.0^{commit}')+'\n\n'+git('log','--reverse','--format=%H %s',base+'..HEAD')+'\n\n'+git('diff','--shortstat',base,'HEAD')+'\n\n'+git('diff','--name-status',base,'HEAD')+'\n'
(out/'reports/GIT.txt').write_text(record,encoding='utf8')
assert len(list((out/'wx/dist').iterdir()))==3
assert len(list((out/'stage3-50/art').glob('N??.png')))==45
assert len(list((out/'stage3-50/data').glob('N??.json')))==45
assert len(list((out/'stage3-50/data').glob('N??.proof.json')))==45
assert (out/'web/play.html').is_file() and (out/'web/index.html').is_file()
assert (out/'stage3-50/design/ART.md').exists()
def manifest(files):
    return ''.join(sha(f)+'  '+str(f.relative_to(out).as_posix())+'\n' for f in files)
def pack(target,files):
    with zipfile.ZipFile(target,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as archive:
        for path in files:archive.write(path,path.relative_to(out).as_posix())
    with zipfile.ZipFile(target) as z:
        assert len(z.namelist())==len(set(z.namelist()))==len(files)
        for path in files:
            assert hashlib.sha256(z.read(path.relative_to(out).as_posix())).hexdigest()==sha(path)
    check=sha(target)
    target.with_suffix('.zip.sha256').write_text(check+'  '+target.name+'\n',encoding='ascii')
    print(target,len(files),target.stat().st_size,check,flush=True)
def finish():
    sums=out/'SHA256SUMS.txt'
    files=sorted(f for f in out.rglob('*') if f.is_file() and f!=sums)
    assert not any(set(p.relative_to(out).parts)&{'node_modules','pilot','smoke','.git','partial.json','project.private.config.json'} for p in files)
    sums.write_text(manifest(files),encoding='utf8')
    subprocess.run(['node',str(out/'verify-175.mjs')],cwd=out,check=True)
    if '--check-only' in sys.argv:return
    pack(filename,files+[sums])
    px=[f for f in files if f.parent==out/'stage3-50/art' and f.name.startswith('N')]
    assert len(px)==135
    pack(assets,px+[out/'stage3-50/design/ART.md',out/'stage3-50/design/art-checks.json',out/'web/views/prehistoric-25.png',out/'web/views/insects-25.png'])
finish()
