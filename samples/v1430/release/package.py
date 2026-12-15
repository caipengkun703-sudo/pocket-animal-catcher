"""Assemble the standalone review folder using an existing read-only baseline."""
import argparse, hashlib, os, re, shutil, subprocess, sys, tempfile, zipfile
from pathlib import Path

root=Path(__file__).resolve().parents[3]
here=Path(__file__).resolve().parent
home=Path(os.environ.get('PAC_ROOT','D:/AnimalCatcher'))
out=home/'v120-stage4.3-final'
art='animal-catcher-210-art-v1.2.0-final'
filename='pocket-animal-catcher-v1.2.0-stage4.3-final.zip'
bundle=home/filename

def digest(p):
    m=hashlib.sha256()
    with p.open('rb') as f:
        for block in iter(lambda:f.read(1048576),b''):
            m.update(block)
    return m.hexdigest()

def run(*args):
    return subprocess.check_output(args,cwd=root,encoding='utf8').strip()

def files(path):
    return {p.relative_to(path).as_posix():p for p in path.rglob('*') if p.is_file()}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--check-only',action='store_true')
    test=parser.parse_args().check_only
    if bundle.exists() and not test:
        raise FileExistsError(bundle)
    if not (out/art).exists():
        shutil.copytree(home/art,out/art)
    existing=files(home/art)
    if set(existing)!=set(files(out/art)) or any(digest(p)!=digest(out/art/n) for n,p in existing.items()):
        raise ValueError("Baseline copy differs")
    shutil.copyfile(here.parent/'REPORT.md',out/'REPORT.md')
    shutil.copyfile(here/'verify.py',out/'verify.py')
    revision=run('git','log','-1','--format=%H%n%aI%n%s','--','samples/v1430') or 'working copy'
    log=run('git','diff','--name-status','cc1dfd0','HEAD','--','samples/v1430')
    (out/'reports/revision.txt').write_text(run('git','branch','--show-current')+'\n'+revision+'\n'+log+'\n','utf8')
    for p in out.rglob('*.md'):
        for url in re.findall(r'\]\(([^)]+)\)',p.read_text('utf8')):
            if url.startswith(('http:', 'https:', '#')) or (p==out/'REPORT.md' and url=='SHA256SUMS.txt'):continue
            if not (p.parent/url.split('#')[0]).exists():
                raise ValueError((p.name,url))
    items=files(out)
    path=out/'SHA256SUMS.txt'
    path.write_text(''.join(f'{digest(p)}  {n}\n' for n,p in sorted(items.items()) if p!=path),'utf8')
    if test:
        subprocess.run([sys.executable,'-B','-X','utf8',str(out/'verify.py')],check=True)
        return
    temp=home/(filename+'.partial')
    with zipfile.ZipFile(temp,'x',zipfile.ZIP_DEFLATED,compresslevel=6) as zipf:
        for n,p in sorted(files(out).items()):
            zipf.write(p,out.name+'/'+n)
    checkdir=Path(tempfile.mkdtemp(prefix='unpacked-',dir=home/'v120-stage4.3-tools'))
    with zipfile.ZipFile(temp) as zipf:
        zipf.extractall(checkdir)
    dest=checkdir/out.name
    if digest(dest/path.name)!=digest(path):
        raise ValueError('Damaged manifest')
    subprocess.run([sys.executable,'-B','-X','utf8',str(dest/'verify.py')],check=True)
    env=dict(os.environ,PAC_OUT=str(dest))
    subprocess.run(['node',str(here.parent/'test/unpack.mjs')],cwd=root,env=env,check=True)
    temp.rename(bundle)
    line=digest(bundle)+'  '+filename
    (home/(filename+'.sha256')).write_text(line+'\n','utf8')
    print(bundle.stat().st_size,line,dest)

if __name__=='__main__':main()
