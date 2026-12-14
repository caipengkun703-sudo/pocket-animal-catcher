"""Standalone delivery-integrity check, not a substitute for the engine replay."""
from pathlib import Path
import hashlib,json,zipfile,csv,re
root=Path(__file__).resolve().parents[1]
def load(name):return json.loads((root/name).read_text('utf-8-sig'))
def sha(path):return hashlib.sha256((root/path).read_bytes()).hexdigest()
if not __debug__:raise RuntimeError('Run without optimization')
manifest=root/'SHA256SUMS.txt'
if manifest.exists():
    entries=manifest.read_text('utf8').splitlines()
    for line in entries:
        h,k=line.split('  ',1)
        assert (root/k).resolve().is_relative_to(root) and sha(k)==h,k
    print('Verified SHA-256',len(entries))
for doc in ('README.md','五批生产记录.md','audit/README.md','wx/README.md'):
    file=root/doc
    for rel in re.findall(r'\]\(([^)]+)\)',file.read_text('utf8')):
        if '://' not in rel and (manifest.exists() or rel not in ('SHA256SUMS.txt','Git.txt')):
            assert (file.parent/rel).exists(),(doc,rel)
assert len(list(csv.reader((root/'125关人工验收.csv').open(encoding='utf-8-sig'))))==126
ids=load('audit/identity.json')
report=load('analysis/REPORT.json')
assert len(ids)==len(report['records'])==125
assert len({s['levelId'] for s in ids})==len({s['animalId'] for s in ids})==125
assert sum(s['frozen'] for s in ids)==10
assert report['runs']==dict(new=920000,old=920000,total=1840000)
assert load('analysis/paired-summary.json')['uniqueSeeds']==920000
assert load('wx/desktop-checks.json')['gameSha256']==sha('wx/dist/game.js')
assert sha('index.html')==load('trial/evidence/browser.json')['hash']
count={'old':0,'new':0}
for i,(r,m) in enumerate(zip(ids,report['records']),1):
    k=r['sample']
    assert k==m['id']==f'R{i:03d}' and r['order']==i
    for side in ('old','new'):
        stem='data/'+side+'/'+k
        a=load(stem+'.json')
        b=load(stem+'.proof.json')
        assert a['id']==r['levelId']==m['levelId'] and a['order']==r['internalOrder']
        assert sha(stem+'.json')==r[side]['levelSHA256'] and sha(stem+'.proof.json')==r[side]['proofSHA256']
        assert m[side]['fingerprint']==r[side]['fingerprint']==b['fingerprint']
        assert len(a['palette'])==6 and len(a['queue'])==4
        cells=a['board']['cells']
        assert [cells.count(c) for c in range(6)]==[sum(ball['n'] for q in a['queue'] for ball in q if ball['c']==c) for c in range(6)]
        assert b['capacity']==5 and not (b['usesTools'] or b['ad'] or b['rescue'])
        assert len(b['path'])==b['steps']==len(b['frames'])-1==r[side]['steps']
        assert b['frames'][-1]['remainingPixels']==b['remainingPixels']==0 and b['peak']<=5
        count[side]+=b['steps']
for i in range(1,6):
    block=f'Batch0{i}'
    assert sha('batches/'+block+'.html')==load('trial/evidence/'+block+'.json')['hash']
    for a in load('qa/'+block+'.json'):
        assert a['minDeltaE00']>=30 and a['components4']==1
        for name,h in a['files'].items():assert sha('art/'+name)==h
with zipfile.ZipFile(root/'backup/official-125.zip') as z:assert not z.testzip() and len(z.namelist())==126
print('OK | 125 pairs, 5 batches | proof steps',count)
