"""Ship the art game and the complete tracked engineering project as a single archive."""
import hashlib
import json
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[2]
output = Path(sys.argv[1]).resolve()
def git(*args):
    return subprocess.check_output(['git', *args], cwd=root)
def hash_file(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()
def read_json(name):
    return json.loads((root/name).read_text(encoding='utf8'))

report = 'docs/cartoon-gallery-full'
assert read_json(report+'/browser.json')['accepted']
assert read_json(report+'/combined-browser.json')['accepted']
assert read_json(report+'/quality.json')['boardCount']==100
assert len(read_json('assets/cartoon-gallery/catalog.json')['animals'])==100
assert not git('status','--porcelain','--untracked-files=no')
tracked=[f.decode() for f in git('ls-files','-z').split(b'\0') if f]
for evidence in ('README.md', 'quality.json', 'replay.json', 'browser.json',
                 'combined-browser.json', 'first-capture.png', 'mobile-album.png',
                 'mobile-detail.png', 'full-collection-fixture.png', 'tests.log',
                 'editor-build.log', 'player-build.log', 'gallery-build.log',
                 'protected.log', 'browser-run.log'):
    assert report+'/'+evidence in tracked, 'Missing delivery evidence: '+evidence
output.parent.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(output,'x',zipfile.ZIP_DEFLATED,compresslevel=5) as archive:
    for relative in tracked:
        archive.write(root/relative,'project/'+relative)
    for f in sorted((root/'player-dist').rglob('*')):
        if f.is_file():
            archive.write(f,'player/'+f.relative_to(root/'player-dist').as_posix())
    archive.write(root/report/'README.md','README.md')
    archive.writestr('START-GAME.cmd',b'@echo off\r\ncd /d "%~dp0"\r\nnode project/scripts/v0242/serve-player.mjs 8253 player\r\npause\r\n')
    archive.writestr('git-history.txt',git('log','--format=%H %ad %s','--date=short'))
    # Ship the scoped branch history without copying local remotes or worktree metadata.
    branch=git('branch','--show-current').decode().strip()
    with tempfile.TemporaryDirectory() as tmp:
        bundle=Path(tmp)/'project.bundle'
        subprocess.run(['git','bundle','create',str(bundle),branch],cwd=root,check=True)
        subprocess.run(['git','bundle','verify',str(bundle)],cwd=root,check=True,stdout=subprocess.DEVNULL)
        archive.write(bundle,'git-history/project.bundle',compress_type=zipfile.ZIP_STORED)
with zipfile.ZipFile(output) as archive:
    assert archive.testzip() is None
    names=archive.namelist()
    assert len([n for n in names if n.startswith('player/content/assets/') and n.endswith('.webp')])==200
    assert sum(n.startswith('player/content/levels/') for n in names)==100
    assert len([n for n in names if n.startswith('project/')])==len(tracked)
    for animal in read_json('assets/cartoon-gallery/catalog.json')['animals']:
        for role,meta in animal['assets'].items():
            packed=archive.read('project/assets/cartoon-gallery/'+meta['path'])
            assert hashlib.sha256(packed).hexdigest()==meta['sha256']
            assert packed==archive.read('player/content/assets/'+meta['sha256']+'.webp')
print(json.dumps({'archive':output.name,'bytes':output.stat().st_size,'sha256':hash_file(output),'members':len(names),'head':git('rev-parse','HEAD').decode().strip()},indent=2))
