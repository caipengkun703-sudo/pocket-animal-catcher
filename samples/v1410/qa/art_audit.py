"""Read-only RGBA, linkage and UI checks on Stage 4.1. Writes the review report only."""
from pathlib import Path
import os, hashlib, json, csv
from PIL import Image
from collections import Counter
base=Path(os.environ.get("ANIMAL_CATCHER_OUTPUT","D:/AnimalCatcher"))
r=base/'v120-stage4.1-art-review'
f=base/'animal-catcher-175-v1.2.0-final'
q=r/'reports'
q.mkdir(parents=True,exist_ok=True)
def read(p):return json.loads(p.read_text(encoding='utf-8-sig'))
def digest(b):return hashlib.sha256(b).hexdigest()
def sha(p):return digest(p.read_bytes())
db=read(f/'reports/final-175.json')['levels']
manifest=read(r/'art/manifest.json')
ui=read(r/'ui/assets/manifest.json')
res=read(r/'ui/checks/report.json')
assert sha(f/'reports/final-175.json')==res['frozenIndex']==manifest['indexSha256']==ui['sourceHash']
for x,s in ui['assets']:assert sha(r/'ui'/x)==s
for x in ['assets/app.js','assets/data.js','style.css','index.html']:assert sha(r/'ui'/x)==res[x]
assert len(res['views'])==8
for v in res['views']:
    assert not v['errors'] and not v['networkRequests'] and not v['problems']
    assert all(v[k] for k in ('profileReset','allCollected','unlockAndRepeat'))
    assert v['levels']==v['animals']==175 and v['reviewCycles']==4
d=json.loads((r/'ui/assets/data.js').read_text(encoding='utf8').removeprefix('window.ART_REVIEW=').strip().removesuffix(';'))
assert list(d['groups'].values())==['家养动物','森林动物','草原动物','海洋动物','动物园','史前动物','昆虫王国']
aids={x['id']:x for x in manifest['art']}
assert list(aids)==['N01','N21','N23','N45','prehistoric','insect']
assert len({a['master']['sha256'] for a in aids.values()})==6
images=[]
for a in manifest['art']:
    for k in ['master','render','previewMask','pixel']:
        if k in a:
            f0=r/'art'/a[k]['file']
            assert sha(f0)==a[k]['sha256'] and f0.stat().st_size==a[k]['bytes']
    p=Image.open(r/'art'/a['render']['file'])
    assert p.format=='PNG' and p.mode=='RGBA' and list(p.size)==a['size']
    alpha=p.getchannel('A')
    assert alpha.getextrema()==(0,255)
    x,y,u,v=alpha.getbbox()
    assert [x,y,u-x,v-y]==a['visible'] and min(x,y,p.width-u,p.height-v)>0
    row=dict(id=a['id'],name=a['name'],width=p.width,height=p.height,bounds=[x,y,u,v],alpha_sha256=digest(alpha.tobytes()),clearBorder=True)
    if 'animalId' in a:
        mask=Image.open(r/'art'/a['previewMask']['file'])
        assert mask.mode=='RGBA' and mask.size==p.size==(512,512)
        assert alpha.tobytes()==mask.getchannel('A').tobytes()
        assert row['alpha_sha256']==a['alphaSha256']
        assert all(z[1][:3]==(43,64,86) for z in mask.getcolors(512) if z[1][3])
        row.update(identicalMask=True,order=a['order'],animalId=a['animalId'],levelId=a['levelId'])
    else:
        assert p.size==(966,627)
        assert alpha.crop((355,254,610,335)).getextrema()==(255,255)
        row.update(centralLandingStrip=True)
    images.append(row)
counts=Counter()
catalog=[]
for item,c in zip(db,d['data'],strict=True):
    assert [item[k] for k in ['displayOrder','id','animalId','levelId','name','fingerprint','category','V2','label']]==[c[k] for k in ['n','id','animalId','levelId','name','fingerprint','categoryId','score']]+[c['badge']['label']]
    assert sha(r/'ui'/c['pixel'])==item['art']['pixel']['sha256']
    if 'hd' in item['art']:
        status='已验收原图'
        for k,j in [('portrait','hd'),('silhouette','shadow')]:
            assert sha(r/'ui'/c[k])==item['art'][j]['sha256']
    elif item['id'] in aids:
        status='Stage4.1 样例待验'
        o=aids[item['id']]
        assert o['animalId']==c['animalId'] and o['levelFingerprint']==c['fingerprint']
        assert o['pixel']['sha256']==item['art']['pixel']['sha256']
        for k,j in [('portrait','render'),('silhouette','previewMask')]:
            assert sha(r/'ui'/c[k])==o[j]['sha256']
    else:
        status='关卡像素稿，图鉴待制作'
        assert not c['portrait'] and not c['silhouette']
    counts[status]+=1
    catalog.append([c['n'],c['name'],d['groups'][c['categoryId']],item['id'],item['levelId'],item['animalId'],item['V2'],item['label'],status,*[(r/'ui'/c[k]).resolve().relative_to(r.resolve()).as_posix() if c[k] else '' for k in ('pixel','portrait','silhouette')]])
assert sorted(counts.values())==[4,41,130]
assert len(catalog)==175
with (q/'art-index-175.csv').open('w',encoding='utf-8-sig',newline='') as of:
    w=csv.writer(of,lineterminator='\n')
    w.writerow(['关号','动物','分类','短编号','关卡ID','动物ID','V2','档位','状态','像素原图','图鉴','解锁前'])
    w.writerows(catalog)
report=dict(baselineSha256=res['frozenIndex'],images=images,records=len(catalog),counts=counts,uiAssetsChecked=len(ui['assets']),viewports=[[v['width'],v['height']] for v in res['views']],screens=len(list((r/'ui/checks').glob('*.png'))),deviceTested=False,production=False)
(q/'art-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(counts,len(catalog),'assets',report['uiAssetsChecked'],'viewports',len(report['viewports']))
