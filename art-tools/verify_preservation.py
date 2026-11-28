"""Actual Git byte comparison for preserved sample art and the game baseline."""
from pathlib import Path
from datetime import datetime, timezone
import json,hashlib,subprocess
PROJECT=Path(__file__).resolve().parent.parent
ROOT=PROJECT/'assets'/'animal-library'
def sha(data):return hashlib.sha256(data).hexdigest()
def git(*args):return subprocess.check_output(['git',*args],cwd=PROJECT)
phase='8a36eef';game='f9a337b21d97e3103abb72189e6765096fc5a71c'
old=json.loads(git('show',f'{phase}:assets/animal-library/manifest.json'))
checks=[]
for a in old['animals']:
    if a['status']!='ready':continue
    for path in sorted((ROOT/a['categoryId']/a['animalId']).rglob('*')):
        if not path.is_file():continue
        rel=path.relative_to(PROJECT).as_posix()
        before=git('show',phase+':'+rel);after=path.read_bytes()
        checks.append({'file':rel,'baselineSha256':sha(before),'actualSha256':sha(after),'unchanged':before==after})
assert len(checks)==88 and all(c['unchanged'] for c in checks)
changed=git('diff','--name-only',game).decode('utf8').splitlines()
outside=[p for p in changed if not p.startswith(('art-tools/','assets/animal-library/'))]
assert not outside,outside
protected=json.loads((ROOT/'reports/regression/protected-sha256.json').read_text(encoding='utf8'))
for p in protected['files']:
    p['actualSha256']=sha((PROJECT/p['file']).read_bytes());p['unchanged']=p['actualSha256']==p['baselineSha256']
assert len(protected['files'])==39 and all(p['unchanged'] for p in protected['files'])
protected['checkedAt']=datetime.now(timezone.utc).isoformat()
(ROOT/'reports/regression/protected-sha256.json').write_text(json.dumps(protected,ensure_ascii=False,indent=2),encoding='utf8')
report={'checkedAt':datetime.now(timezone.utc).isoformat(),'gameBaseline':game,'sampleArtBaseline':git('rev-parse',phase).decode().strip(),
        'originalAnimalCount':8,'originalCorePngCount':40,'originalFilesCompared':len(checks),'allOriginalFilesUnchanged':True,
        'changedGameFiles':outside,'protectedFilesUnchanged':39,'passed':True,'files':checks}
(ROOT/'reports/full/preservation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({k:v for k,v in report.items() if k!='files'}))
