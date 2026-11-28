"""Package the art-only v1 library; preserve the historical stage-one ZIP."""
from pathlib import Path
from datetime import datetime,timezone
import csv,hashlib,json,zipfile

PROJECT=Path(__file__).resolve().parent.parent
ROOT=PROJECT/'assets'/'animal-library'
OUT=PROJECT.parent/'animal-catcher-animal-library-v1.zip'
manifest=json.loads((ROOT/'manifest.json').read_text(encoding='utf8'))
quality=json.loads((ROOT/'quality-report.json').read_text(encoding='utf8'))
assert manifest['productionStatus']=='complete' and len(manifest['producedAnimalIds'])==100
assert quality['summary']['passed'] and quality['summary']['decodedPngFiles']==500
EXCLUDED={'__pycache__','review','domestic-review'}
FILES=[]
for folder in [ROOT,PROJECT/'art-tools']:
    for p in folder.rglob('*'):
        if not p.is_file() or p.suffix=='.pyc' or any(x in EXCLUDED for x in p.parts):continue
        rel=p.relative_to(PROJECT).as_posix()
        if '/test-data/wildlife/' in rel:continue
        if rel in ['assets/animal-library/SHA256SUMS.txt','assets/animal-library/reports/full/archive-verification.json',
                   'assets/animal-library/reports/full/delivery-file-list.csv']:continue
        FILES.append(p)
FILES.sort(key=lambda p:p.relative_to(PROJECT).as_posix())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
listing=ROOT/'reports/full/delivery-file-list.csv'
with listing.open('w',encoding='utf-8-sig',newline='') as f:
    w=csv.writer(f);w.writerow(['path','bytes','sha256','scope'])
    for p in FILES:w.writerow([p.relative_to(PROJECT).as_posix(),p.stat().st_size,sha(p),'independent art library or reproducible art tooling'])
FILES.append(listing)
sums=ROOT/'SHA256SUMS.txt'
sums.write_text('\n'.join(sha(p)+'  '+p.relative_to(PROJECT).as_posix() for p in FILES)+'\n',encoding='utf8')
FILES.append(sums)
with zipfile.ZipFile(OUT,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for p in FILES:z.write(p,p.relative_to(PROJECT).as_posix())
    z.writestr('START-HERE.txt','动物捕捉器高对比度像素素材库v1\n100种动物 / 300张原生图 / 100展示图 / 100剪影\n打开 assets/animal-library/animal-library-preview.html\n总览 assets/animal-library/contact-sheets/library-100.png\n说明 assets/animal-library/README.md\n实际报告 assets/animal-library/reports/full/delivery.md\n本包独立于游戏，不包含正式关卡、游戏源码及node_modules。\n原始概念为制作参考，严格六色成品在assets/animal-library四分类目录。\n')
with zipfile.ZipFile(OUT) as z:
    assert z.testzip() is None
    checked=0
    for a in manifest['animals']:
        for variant in ['small','medium','large','collection','silhouette']:
            rel='assets/animal-library/'+a['files'][variant]
            assert z.read(rel)==(PROJECT/rel).read_bytes();checked+=1
    assert checked==500
    standalone=ROOT/'reports/full/standalone-check.json'
    tested=None
    if standalone.exists():
        tested=json.loads(standalone.read_text(encoding='utf8'))
        assert tested['passed']
        for rel,digest in tested.get('testedPayloadSha256',{}).items():
            assert hashlib.sha256(z.read(rel)).hexdigest()==digest, f'Tested payload changed: {rel}'
    report={'checkedAt':datetime.now(timezone.utc).isoformat(),'archive':OUT.name,'bytes':OUT.stat().st_size,'sha256':sha(OUT),
            'members':len(z.namelist()),'corePngFiles':checked,'readyAnimals':100,'pendingAnimals':0,
            'crcCheck':True,'allCorePngBytesIdentical':True,'scope':'standalone art library; no game core or formal levels',
            'testedPayloadUnchanged':bool(tested),'testedPayloadMembers':len(tested.get('testedPayloadSha256',{})) if tested else 0,
            'testedArchiveSha256':tested.get('testedArchiveSha256') if tested else None}
OUT.with_suffix('.sha256.txt').write_text(report['sha256']+'  '+OUT.name+'\n',encoding='utf8')
(ROOT/'reports/full/archive-verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps(report))
