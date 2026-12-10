"""Compare a built V1.0.1 RC1 to the archived shipping V1.0.0 manifests.
Run at the project root with the evidence output directory as the first argument.
"""
from pathlib import Path
import hashlib, json, sys, subprocess
d=Path(sys.argv[1]); dist=Path('wechat-minigame/dist')
read=lambda p:json.loads(p.read_text('utf-8-sig'))
sha=lambda b:hashlib.sha256(b).hexdigest()
def dump(file,data):file.write_bytes(json.dumps(data,ensure_ascii=False,indent=2).encode())
stable=read(d/'baseline/fingerprints.json'); proofs=read(d/'proofs/final-levels.json')
levels=read(Path('wechat-minigame/generated/runtime-campaign.json'))
assert len(levels)==len(stable['levels'])==proofs['count']==proofs['proofsPassed']==proofs['capacityPass']==125
rows=[]
for e,b,p in zip(levels,stable['levels'],proofs['rows']):
    new=sha(json.dumps(e,sort_keys=True,separators=(',',':')).encode())
    assert new==b['release'] and e['levelId']==p['levelId']==b['level'] and e['animalId']==b['animal']
    assert p['fingerprint']==e['fingerprint']==b['fingerprint'] and p['proofSha256']==b['proof']
    assert p['slots']==5 and not p['tools'] and p['rescues']==0 and p['proofPassed'] and p['pixels']==p['capacity']
    rows.append(dict(order=p['order'],level=p['levelId'],animal=e['animalId'],stable=b['release'],candidate=new,proof=p['proofSha256'],steps=p['pathLength']))
core=[]
for p in stable['protected']:
    current=sha(Path(p['file']).read_bytes())
    if p['file']!='wechat-minigame/src/player-audio.ts':assert p['sha256']==current,p['file']
    core.append({**p,'candidate':current,'equal':current==p['sha256'],'role':'presentation/win-audio-lifecycle' if p['file'].endswith('/player-audio.ts') else 'protected gameplay/data/platform'})
gamePaths=['packages/core','packages/visible-bonds','packages/runtime-rescue','packages/operations','packages/economy','game','campaign','wechat-minigame/ad-units.production.json','wechat-minigame/src/session.ts','wechat-minigame/src/operations-save.ts','wechat-minigame/src/operations-session.ts','wechat-minigame/src/wechat-video.ts','wechat-minigame/src/rewarded-ads.ts','wechat-minigame/src/capture-practice.ts']
subprocess.run(['git','diff','--quiet','v1.0.0','--',*gamePaths],check=True)
engine=[f for f in core if f['file'].startswith(('packages/core/','packages/visible-bonds/','packages/runtime-rescue/'))]
assert all(f['equal'] for f in engine)

old=read(d/'baseline/runtime-sha256.json');new={p.relative_to(dist).as_posix():sha(p.read_bytes()) for p in sorted(dist.rglob('*')) if p.is_file()}
assert old.keys()==new.keys()
changes=[k for k in new if old[k]!=new[k]]
assert set(changes)=={'assets/audio/sfx/win.mp3','project.config.json','game.js'},changes
assets=[k for k in new if 'collection.' in k or 'silhouette.' in k];assert len(assets)==250
dump(d/'runtime-sha256.json',new)
dump(d/'protection.json',dict(stableCommit='2c9e178022cf050398e6eb21eef78aca88fe6a3e',orderedLevels=rows,protected=core,engineFiles=len(engine),unchangedBroadManifest=sum(f['equal'] for f in core),verifiedGitPaths=gamePaths,rolesUnchanged=len(assets),categories=sorted({e['categoryId'] for e in levels}),changedRuntimeFiles=changes,otherFilesUnchanged=len(new)-len(changes),proofs125=True))
print(f'{len(rows)} level fingerprints, {len(core)} protected files, {len(assets)} gallery resources, {len(changes)} changed production files')
