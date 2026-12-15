"""One-way Stage3.1 archive from a clean Git checkout and a verified, read-only Stage3 candidate snapshot."""
from pathlib import Path
import hashlib,subprocess,zipfile,json,shutil,sys,re
from html.parser import HTMLParser
from urllib.parse import urlsplit
src=Path(__file__).resolve().parent
repo=src.parents[1]
out=Path(sys.argv[1] if len(sys.argv)>1 else 'D:/AnimalCatcher/v120-stage3.1-review').resolve()
dest=out.parent/'pocket-animal-catcher-v1.2.0-stage3.1-review.zip'
frozen=out/'candidate-175'
baseline='2e7c381129027a15d4d68bcc65a5859e9612cb31'
def run(*args):
    return subprocess.check_output(args,cwd=repo).decode('utf8').strip()
def git(*args):
    return run('git',*args)
def sha(data):
    return hashlib.sha256(data).hexdigest()
def digest(p):
    return sha(p.read_bytes())
def store(p,b):
    p.parent.mkdir(parents=True,exist_ok=True)
    if p.exists():
        assert p.read_bytes()==b,p
    else:
        with p.open('xb') as f:f.write(b)
def write(p,t):
    store(p,(t.strip()+'\n').encode('utf8'))
def verify(path):
    files={}
    for ln in (path/'SHA256SUMS.txt').read_text(encoding='utf8').splitlines():
        h,f=ln[:64],ln[66:]
        assert f not in files and (path/f).resolve().is_relative_to(path)
        assert h==digest(path/f),f
        files[f]=h
    return files
def sources(dir):
    return sorted(x.relative_to(dir).as_posix() for x in dir.rglob('*') if x.is_file())
def pack(path,folder,files):
    with zipfile.ZipFile(path,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for f in files:
            z.write(folder/f,arcname=f)
    with zipfile.ZipFile(path) as z:
        assert sorted(z.namelist())==sorted(files)
        for f in files:
            assert sha(z.read(f))==digest(folder/f),f
if __name__=='__main__':
    assert not dest.exists() and not Path(str(dest)+'.sha256').exists()
    assert not git('status','--porcelain')
    assert digest(out.parent/'pocket-animal-catcher-v1.2.0-stage3-review.zip')=='10c35bf323532c47529e70dd157de4a99833274294b4d0769ab784034840a55e'
    assert digest(frozen/'reports/candidate-175.json')=='7db93eb63909997d67f886cc423cc3abb3610b70c3acdecc1e1eb81b3518c679'
    assert len(verify(frozen))==1594 and len(sources(frozen))==1595
    assert not [f for f in sources(out) if not f.startswith('candidate-175/')]
    branch=git('branch','--show-current')
    head=git('rev-parse','HEAD')
    files=git('ls-files','--','samples/v1310').splitlines()
    assert sorted(files)==sorted(git('diff','--name-only',baseline,head).splitlines())
    assert all(x.startswith('samples/v1310/') for x in files)
    assert not git('-c','core.whitespace=cr-at-eol','diff','--check',baseline,head)
    for f in files:
        store(out/Path(f).relative_to('samples/v1310'),(repo/f).read_bytes())
    gitlog=git('log','--format=%H  %aI  %s',baseline+'..'+head)
    write(out/'reports/GIT.txt',f"""Stage3.1   {branch}
Stage3     {baseline}
Stage3.1   {head}
{gitlog}

{git('diff','--shortstat',baseline,head)}

Only new offline review files under samples/v1310/. No production edits.
The unmerged proposals have no effect on the candidate tree. Retain candidate-175 and use the previous package to roll back the review.

{git('diff','--name-status',baseline,head)}""")
    assert sorted(sources(out/'wx/dist'))==['game.js','game.json','project.config.json']
    pack(out/'wechat-stage3.1-compare.zip',out/'wx/dist',sources(out/'wx/dist'))
    def trial(p,shaKey,item):
        d=json.loads((out/p).read_text(encoding='utf8'))
        assert d[shaKey]==digest(out/item)
        assert sum(x['steps'] for x in d['replays'])==1120
    trial('web/checks/browser-results.json','menuSha256','web/index.html')
    trial('web/checks/browser-results.json','sha256','web/play.html')
    trial('wx/checks/desktop-checks.json','gameSHA256','wx/dist/game.js')
    class Links(HTMLParser):
        def handle_starttag(self,tag,attrs):
            if tag=='a':
                u=urlsplit(dict(attrs)['href'])
                assert not u.scheme and not u.netloc and (out/'reports'/u.path).exists(),u
    Links().feed((out/'reports/review.html').read_text(encoding='utf8'))
    for f in ['README.md','reports/tests.md']:
        for u in re.findall(r'\]\(([^)]+)\)',(out/f).read_text(encoding='utf8')):
            if u!='SHA256SUMS.txt': assert ((out/f).parent/u).exists(),u
    write(out/'reports/offline-replay.txt',run('node',str(frozen/'verify-175.mjs'))+'\n'+run('node',str(out/'verify-review.mjs')))
    files=sources(out)
    write(out/'SHA256SUMS.txt','\n'.join(f'{digest(out/f)}  {f}' for f in files))
    assert sorted(verify(out))==files
    print(run('node',str(out/'verify-review.mjs')),flush=True)
    pack(dest,out,sources(out))
    write(Path(str(dest)+'.sha256'),digest(dest)+'  '+dest.name)
    print('Verified',len(files)+1,'files',dest,dest.stat().st_size,digest(dest))
