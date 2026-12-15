"""Check final review references and produce the independent, verified Stage4.2 archive."""
from pathlib import Path
from hashlib import sha256
from html.parser import HTMLParser
from urllib.parse import urlsplit
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
import subprocess
import json
import re
import sys
import shutil

src = Path(__file__).resolve().parent
repo = src.parents[1]
root = Path('D:/AnimalCatcher')
out = root/'v120-stage4.2-review'
archive = root/'pocket-animal-catcher-v1.2.0-stage4.2-review.zip'
reports = out/'reports'
frozen = root/'animal-catcher-210-v1.2.0-final'
prior = root/'v120-stage4.1-review'
if archive.exists():
    raise FileExistsError(archive)


def run(*args):
    return subprocess.check_output(args, cwd=repo).decode('utf8').strip()


def read(file):
    return json.loads(file.read_bytes())


def digest(file):
    return sha256(file.read_bytes()).hexdigest()


def check_link(file, ref):
    url = urlsplit(ref)
    assert not url.scheme and not url.netloc, ref
    if url.path and not url.path.startswith('data:'):
        p = (file.parent/url.path).resolve()
        assert p.is_relative_to(out) and p.is_file(), (file,ref)


class Links(HTMLParser):
    def handle_starttag(self, tag, attrs):
        for key,v in attrs:
            if key in ('href','src'):
                check_link(self.file,v)


shutil.copyfile(src/'REPORT.md',out/'REPORT.md')
shutil.copyfile(src.parent/'v1411/verify.py',out/'verify.py')
before = read(prior/'reports/guard.json')['commit']
scope = run('git','diff','--name-only',before,'--').splitlines()
assert scope and all(p.startswith('samples/v1420/') for p in scope)
assert not run('git','status','--porcelain')
git = dict(branch=run('git','branch','--show-current'),commit=run('git','rev-parse','HEAD'),
           base=before,sourceChanges=scope)
# Run protection and image audits again after the UI test and before signing the delivery.
original = digest(out/'art/manifest.json')
print(run(sys.executable,'-B','-X','utf8',str(src/'audit/audit.py'),'full'))
assert digest(out/'art/manifest.json')==original
art = read(out/'art/manifest.json')
runtime = json.loads((out/'data.js').read_text('utf8').strip().removeprefix('window.GALLERY=').removesuffix(';'))
frozen_rows = read(frozen/'index.json')['levels']
new = read(reports/'prompts.json')['art']
source = root/'v120-stage4.2-work/masters'
assert len(new)==len({r['masterSha'] for r in new})==76
assert len(art['animals'])==len(runtime['animals'])==len(frozen_rows)==210
assert [r['animalId'] for r in new] == [r['animalId'] for r in art['animals'] if r['status']=='pending_review']
for a,b,c in zip(art['animals'],runtime['animals'],frozen_rows):
    for k in ['animalId','name','id','levelId']:
        assert a[k]==b[k]==c[k]
    assert a['status']==b['status']
    assert [a['category'],a['displayOrder'],a['categoryOrder']]==[b['group'],b['n'],b['pos']]
    assert [a[k] for k in ('displayOrder','categoryOrder','category','categoryName','V2','label')]==[c[k] for k in ('displayOrder','categoryOrder','category','categoryName','V2','label')]
    for key in ['hd','shadow','pixel']:
        assert a[key]['file']==b[key] and digest(out/b[key])==a[key]['sha256']
for n in new:
    a=art['animals'][n['n']-1]
    assert n['animalId']==a['animalId'] and n['name']==a['name']
    assert n['hdSha']==a['hd']['sha256'] and n['shadowSha']==a['shadow']['sha256']
    assert n['alphaSha']==a['hd']['alphaSha256']==a['shadow']['alphaSha256']
    assert n['masterSha']==digest(source/(str(n['n'])+'.png'))
    assert n['prompt']==(source/(str(n['n'])+'.txt')).read_text('utf8').strip()
assert (out/'previews/selection.png').is_file()
boards=read(out/'boards/check.json')
ui=read(reports/'ui-check.json')
assert len(boards['boards'])==35 and not boards['errors'] and boards['offline']
assert digest(out/'overview.html')==boards['overviewSha256']
assert not ui['errors'] and not ui['leaks']
assert [ui[k] for k in ['cards','detailCount','pixelViews','steps','shortcuts']]==[840,840,420,152,49]
for item in boards['boards']+ui['shots']:
    assert digest(out/item['file'])==item['sha256']
assert len(ui['shots'])==32
for k in ['gallery.js','gallery.css','index.html']:
    assert digest(out/k)==digest(src/'ui'/k)
assert len(list((out/'art/animals').glob('*.png')))==420
assert len(list((out/'art/pixels').glob('*.png')))==210
assert len(list((out/'boards').glob('*.png')))==35
assert len(list((out/'previews').glob('*.png')))==33
metadata=dict(version='1.2.0',stage='4.2',scope='standalone art review',git=git,artSha256=original,
    retained=134,awaitingHumanReview=76,verifiedMappings=210,overviewPNGs=35,viewportScreenshots=32,
    nativePhoneTest=False,productionIntegration=False,uploaded=False,sourceListSha256=digest(frozen/'gallery/to-create-76.csv'))
(reports/'build.json').write_bytes((json.dumps(metadata,indent=2,ensure_ascii=False)+'\n').encode())
manifest=out/'SHA256SUMS.txt'
files=sorted(f for f in out.rglob('*') if f.is_file() and f!=manifest)
manifest.write_bytes(''.join(digest(f)+'  '+f.relative_to(out).as_posix()+'\n' for f in files).encode())
for f in [x for x in files if x.suffix=='.md']:
    for url in re.findall(r'\]\(([^)]+)\)',f.read_text('utf8')):
        check_link(f,url)
for f in [x for x in files if x.suffix=='.html']:
    parser=Links()
    parser.file=f
    parser.feed(f.read_text('utf8'))
    parser.close()
with TemporaryDirectory(dir=root,prefix='check-stage42-') as tmp:
    path=Path(tmp)/archive.name
    with ZipFile(path,'x',compression=ZIP_DEFLATED,compresslevel=6) as z:
        for f in files+[manifest]:
            z.write(f, f.relative_to(out).as_posix())
    with ZipFile(path) as z:
        assert z.testzip() is None
        assert len(z.namelist())==len(files)+1==len(set(z.namelist()))
        unpack=Path(tmp)/'review'
        z.extractall(unpack)
        assert digest(unpack/'SHA256SUMS.txt')==digest(manifest)
        print(run(sys.executable,'-B',str(unpack/'verify.py')))
    path.rename(archive)
Path(str(archive)+'.sha256').write_bytes((digest(archive)+'  '+archive.name+'\n').encode())
print('Verified ZIP', len(files)+1,archive.stat().st_size,digest(archive))
