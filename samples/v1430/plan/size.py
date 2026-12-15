from pathlib import Path
from collections import Counter
from hashlib import sha256
import json, csv, math, os
home=Path(os.environ.get('PAC_ROOT','D:/AnimalCatcher'))
out=home/'v120-stage4.3-final'
art=out/'animal-catcher-210-art-v1.2.0-final'
prod=home/'v110-release/wechat-upload'
def load(path):
    return json.loads(path.read_text('utf-8'))
def js(path,v):
    path.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n','utf-8')
def sha(path):
    return sha256(path.read_bytes()).hexdigest()
m=load(art/'art/manifest.json')
media=load(out/'reports/runtime.json')['images']
thumbs=load(out/'reports/thumbs.json')
counts=load(art/'reports/validation.json')['bytesByType']
catalog=json.loads((out/'app/data.js').read_text('utf8').split('=',1)[1])
index={(x['id'],x['kind']):x for x in media}
sub={(x['id'],x['kind']):x for x in thumbs}
files=media+thumbs
for f in files:
    assert sha(out/f['file'])==f['sha256'] and sha(art/f['source'])==f['sourceHash']
assert len(index)==427 and len(sub)==420 and len(set(x['file'] for x in files))==847
assert all(x['alphaMatches'] and x['rms']<=4.0 and x['edgeRms']<=4.2 for x in media)
assert all(x['rms']<=5 and x['edgeRms']<=5 for x in thumbs)
proof=[]
idmap={a['animalId']:a for a in catalog['animals']}
for a in m['animals']:
    key=a['id']
    item=idmap[a['animalId']]
    assert (item['n'],item['name'],item['group'],item['pos'],item['levelId'])==(a['displayOrder'],a['name'],a['category'],a['categoryOrder'],a['levelId'])
    r={'name':str(item['n'])+' · '+a['name'],'key':a['animalId']}
    for k in ['hd','shadow']:
        hd=index[key,k]
        assert hd['sourceHash']==a[k]['sha256'] and hd['file']==item[k]
        assert sub[key,k]['sourceHash']==a[k]['sha256'] and sub[key,k]['file']==item['card' if k=='hd' else 'lockedCard']
        r[k]=[art.name+'/'+hd['source'],hd['file']]
    assert sub[key,'hd']['alpha']==sub[key,'shadow']['alpha']
    proof.append(r)
for g in m['scenes']:
    i=index[g['id'],'island']
    assert i['sourceHash']==g['render']['sha256']
    assert i['file']==next(a['island'] for a in catalog['groups'] if a['id']==g['id'])
    proof.append({'name':'浮岛 · '+g['name'],'key':g['id'],'island':[art.name+'/'+i['source'],i['file']]})
(out/'app/proof.js').write_text('window.proofList='+json.dumps(proof,ensure_ascii=False,separators=(',',':'))+'\n','utf8')
assert len(proof)==217
# Projection only. Never change the target game's build directory or its resources.
pkg=load(prod/'game.json')
prefix=tuple(x['root'] for x in pkg['subpackages'])
main={f.relative_to(prod).as_posix():f.stat().st_size for f in prod.rglob('*') if f.is_file() and not f.relative_to(prod).as_posix().startswith(prefix)}
replace={k:v for k,v in main.items() if k.endswith(('-collection.png','-silhouette.png'))}
assert len(replace)==6
islands={sha(prod/k):k for k in main if '/islands/' in k or k.endswith('/island.webp.bin')}
assert len(islands)==5
anchor={x['id'] for x in m['animals'] if 'assets/'+x['animalId']+'-collection.png' in replace}
assert len(anchor)==3
totals=Counter()
mapping=[]
for f in media:
    cat=f['category']
    mainisland=f['kind']=='island' and f['sha256'] in islands
    name='main' if f['id'] in anchor or mainisland else 'album-'+cat
    file=islands[f['sha256']] if mainisland else f['file']
    totals[name]+=f['bytes'] if not mainisland else 0
    mapping.append([name,f['id'],f['kind'],f['file'],f['bytes'],f['sha256'],file])
with (out/'reports/package-plan.csv').open('w',encoding='utf-8-sig',newline='') as fp:
    writer=csv.writer(fp)
    writer.writerow(['建议分组','资源ID','类型','验收包路径','字节','SHA256','复用或来源路径'])
    writer.writerows(mapping)
mainbytes=sum(main.values())
extra=mainbytes-sum(replace.values())
vol=sum(x['bytes'] for x in media)
small=sum(x['bytes'] for x in thumbs)
proposed=extra+sum(totals.values())
primary=extra+totals['main']
assert proposed==extra+vol-sum(main[x] for x in islands.values())
sizes=dict(baselineBytes=counts,runtimeMedia=vol,thumbs=small,runtimeMode=dict(Counter(x['mode'] for x in media)),mainReferenceBytes=mainbytes,removePairsBytes=sum(replace.values()),retainedIslands=sum(main[x] for x in islands.values()),anchors=sorted(anchor),assetGroups=dict(totals),mainEstimate=primary,combinedEstimate=proposed,allCardEstimate=proposed+small)
js(out/'reports/size.json',sizes)
if __name__=='__main__':
    print(sizes)
