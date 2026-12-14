"""Read-only delivery check. Python 3.10+ standard library, no connection or game repo needed."""
from pathlib import Path
from hashlib import sha256
import json,csv,gzip,zipfile
from collections import Counter
from math import isclose
root=Path(__file__).resolve().parents[1]
def raw(p):return (root/p).read_bytes()
def digest(p):return sha256(raw(p)).hexdigest()
def read(p):return json.loads(raw(p))
if not __debug__: raise SystemExit("Run without -O, so all verification assertions are active.")
if (root/'SHA256SUMS.txt').is_file():
    for line in (root/'SHA256SUMS.txt').read_text(encoding='utf8').splitlines():
        value,rel=line.split('  ',1)
        assert digest(rel)==value,rel
ids=read('audit/identity.json')
art=read('qa/art.json')
ed=read('qa/editor.json')
wx=read('wx/desktop-checks.json')
web=read('trial/evidence/browser.json')
assert len(art)==len(ids)==len(ed['files'])==len(web['samples'])==10
assert ed['passed'] and web['passed'] and web['hash']==digest('index.html')
assert len(web['ui'])==60 and len(web['comparisons'])==10
assert wx['gameSha256']==digest('wx/dist/game.js') and len(wx['rows'])==100
assert digest('backup/official-125.zip')=='bd0bc6416c1076247ec2a352e935facd1422ebc8662ade26ee22284821f452d5'
with zipfile.ZipFile(root/'backup/official-125.zip') as z:
    assert len(z.namelist())==126 and z.testzip() is None
assert len(list(csv.DictReader(raw('analysis/simulation.csv').decode('utf-8-sig').splitlines())))==160
seeds={s:set() for s in ('new','old')}
steps=Counter()
for item,pic,draft in zip(ids,art,ed['files'],strict=True):
    id=item['sample']
    assert id==pic['id']==draft['id']
    assert item['levelId']==pic['levelId'] and item['animalId']==pic['animalId']
    assert draft['rgbaDifferences']==0 and draft['traceEquivalent'] and draft['queueMatch']
    assert pic['components4']==1 and pic['minDeltaE00']>=30
    for name,h in pic['files'].items():assert digest('art/'+name)==h
    assert item['old']['fingerprint']!=item['new']['fingerprint']
    for s in seeds:
        stem='data/'+s+'/'+id
        level,stats,proof=(read(stem+suffix+'.json') for suffix in ('','.stats','.proof'))
        assert item[s]['levelSHA256']==digest(stem+'.json')
        assert item[s]['proofSHA256']==digest(stem+'.proof.json')
        assert proof['fingerprint']==stats['fingerprint']==item[s]['fingerprint']
        assert level['id']==item['levelId'] and level['order']==item['internalOrder']
        assert stats['animalId']==item['animalId']
        assert proof['capacity']==level['rules']['slotCapacity']==5
        assert not any(proof[k] for k in ('ad','rescue','usesTools'))
        assert proof['frames'][-1]['status']=='win' and proof['frames'][-1]['remainingPixels']==0
        assert proof['steps']==len(proof['path'])==stats['steps']==len(proof['frames'])-1
        assert proof['path']==[f['column'] for f in proof['frames'][1:]]
        assert all(f['pressure']['allocationOccupancy']<=5 for f in proof['frames'])
        assert all(b['freeBefore']>=2 for b in proof['bonds']['selected'])
        for a in proof['bonds']['activations']:
            (c1,r1),(c2,r2)=a['positions']
            assert {r1,r2}=={0,1} and abs(c1-c2)==1
        assert len(level['queue'])==4 and all(level['queue'])
        balls=[b for col in level['queue'] for b in col]
        assert len(set(b['id'] for b in balls))==len(balls)==stats['balls']
        bins=[level['board']['cells'].count(i) for i in range(6)]
        assert bins==[sum(b['n'] for b in balls if b['c']==i) for i in range(6)] and min(bins)>0
        assert bins==(pic if s=='new' else pic['old'])['perColor']
        assert any(r['id']==id and r['version']==s and r['replay'] and r['steps']==proof['steps'] for r in wx['rows'])
        if s=='new':
            b=web['samples'][id]
            assert b['hash']==web['hash'] and b['fingerprint']==proof['fingerprint']
            assert b['outcome']=='win' and b['left']==0 and b['steps']==proof['steps']
            assert b['maxSimultaneousTargets']>=2 and b['parallelPaintCount']>0
        steps[s]+=proof['steps']
        wins=[0]*4
        for group in 'AB':
            directory='analysis/'+s+'/'
            info=read(directory+id+'-'+group+'.json')
            log=directory+info['trialLog']
            assert info['traceSha256']==digest(log)
            record=json.loads(gzip.decompress(raw(log)))
            assert record['fingerprint']==info['fingerprint']==proof['fingerprint']
            assert len(record['traces'])==4 and record['group']==group and record['id']==level['id']
            for k,traces in enumerate(record['traces']):
                p=info['policies'][k]
                assert len(traces)==p['runs']==1000
                assert p['strategy']==stats['policies'][k]['strategy']
                counts=Counter(t['failure'] for t in traces)
                assert counts['none']==p['wins']
                assert all(counts[tag]==n for tag,n in p['failures'].items())
                wins[k]+=counts['none']
                for key in ['steps','pressure','pairs','remaining']:
                    assert sum(t[key] for t in traces)==p['totals'][key]
                for t in traces:
                    assert t['seed'] not in seeds[s] and t['steps']==len(t['path'])
                    seeds[s].add(t['seed'])
                    assert (t['remaining']==0)==(t['failure']=='none')
        for k,p in enumerate(stats['policies']):
            assert p['wins']==wins[k] and isclose(p['winRate'],wins[k]/2000)
    print(id,pic['valid'],'pixels',item['old']['steps'],'->',item['new']['steps'],'steps OK')
assert seeds['new']==seeds['old'] and len(seeds['new'])==80000
print('PASS: paired 80000 + 80000 runs, proof steps',dict(steps))
