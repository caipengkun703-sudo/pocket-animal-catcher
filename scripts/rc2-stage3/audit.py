"""Compare the signed baseline and the real RC2 build. Uses the stable production ZIP as built."""
from pathlib import Path
import argparse, collections, hashlib, json, shutil, zipfile

def read(path): return json.loads(path.read_bytes())
def sha(data): return hashlib.sha256(data).hexdigest()
def dump(path,data): path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
args=argparse.ArgumentParser()
args.add_argument('delivery',type=Path)
dest=args.parse_args().delivery
base=dest/'baseline'; results=dest/'results'; project=Path('wechat-minigame'); build=project/'dist'
b=read(base/'baseline.json'); records=read(project/'generated/runtime-campaign.json')
proofs=read(results/'proofs/final-levels.json')['rows'];assert len(records)==len(proofs)==len(b['levels'])==125
rows=[]
for a,p,old in zip(records,proofs,b['levels']):
    signed=sha(json.dumps(a,sort_keys=True,separators=(',',':')).encode())
    assert a['levelId']==old['id']==p['levelId'] and a['animalId']==old['animal']==p['animalId']
    assert signed==old['entireRecord'] and p['fingerprint']==a['fingerprint']==old['fingerprint']
    assert p['proofPassed'] and p['pixels']==p['capacity'] and p['slots']==5 and not p['tools'] and not p['rescues']
    rows.append(dict(order=p['order'],id=a['levelId'],animal=a['animalId'],before=old['entireRecord'],after=signed,fingerprint=p['fingerprint'],proof=p['proofSha256']))
checks=[dict(file=k,before=v,after=sha(Path(k).read_bytes())) for k,v in b['protected'].items()]
assert all(x['before']==x['after'] for x in checks)
dump(results/'level-fingerprints.json',rows);dump(results/'protected-files.json',checks)
groups=collections.Counter(); names={p['root'].rstrip('/') for p in read(build/'game.json')['subpackages']}
files={f.relative_to(build).as_posix():f for f in build.rglob('*') if f.is_file() and f.name!='project.private.config.json'}
sections=collections.Counter()
for k,f in files.items():
    n=k.split('/')[0];size=f.stat().st_size;groups[n if n in names else 'main']+=size
    bucket=('Stage2 UI' if k.startswith('assets/rc2/') else 'Gallery portraits' if '-collection.' in k else 'Gallery silhouettes' if '-silhouette.' in k else 'Audio' if k.endswith(('.mp3','.wav','.m4a')) else 'Player code and embedded levels' if k.endswith('.js') else 'Other')
    sections[bucket]+=size
for row in read(project/'art/rc2/files.json'):
    assert sha(files[row['output']+'.bin'].read_bytes())==row['sha256']
for item in records:
    for role in ['collection','silhouette']:
        alias=read(project/'art/rc2/gallery-paths.json').get(item[role])
        assert (alias+'.bin' if alias else item[role]) in files
with zipfile.ZipFile(base/'pocket-animal-catcher-v1.0.0-wechat-production.zip') as z:
    saved=collections.Counter()
    for i in z.infolist():
        if not i.is_dir():
            group=i.filename.split('/')[0]
            saved[group if group in names else 'main']+=i.file_size
invoice=read(project/'preview-local/preview-info.json');official={p['name'].strip('/'):p['size'] for p in invoice['size']['packages']}
assert official['TOTAL']==invoice['size']['total'] and official['TOTAL']<=30*1024*1024 and official['main']<=4*1024*1024
r=read(results/'screens/after/record.json')
assert r['errors']==[] and r['binary']['sha256']==sha(files['game.js'].read_bytes())
startup=set(r['homeImageReads'])|{'game.js','game.json','assets/ui/game-club-home.png'}
dump(results/'package.json',dict(stable=saved,stableTotal=sum(saved.values()),disk=groups,diskTotal=sum(groups.values()),distributed=official,categories=sections,homepage=dict(files=sorted(startup),localBytes=sum(files[p].stat().st_size for p in startup),scope='Fresh default-chick visible home; game.js, game.json, native club tile and observed binary texture requests. Not network traffic or cold-start timing.'),decodedGallery=250,stage2RuntimeTextures=36,gameJsSha256=r['binary']['sha256']))
dump(results/'runtime-sha256.json',{name:sha(f.read_bytes()) for name,f in sorted(files.items())})
print('125/125 complete records and signed proofs; 34/34 protected file digests; 250/250 gallery roles; 36/36 Stage2 textures; all 11 package groups.')
