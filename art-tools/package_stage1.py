"""Package standalone phase-one art; never bundles or modifies game source."""
from pathlib import Path
import hashlib, json, zipfile

PROJECT=Path(__file__).resolve().parent.parent
OUT=PROJECT.parent/'animal-catcher-animal-library-v1-stage1.zip'
ROOT=PROJECT/'assets'/'animal-library'
stage_manifest=json.loads((ROOT/'manifest.json').read_text(encoding='utf8'))
if stage_manifest.get('stage') != 1 or len(stage_manifest.get('producedAnimalIds',[])) != 8:
    raise SystemExit('Refusing to package a full library as stage 1. Use package_full_library.py; the historical stage-one ZIP is preserved.')
EXCLUDED={'__pycache__','review','domestic-review'}
files=[]
for folder in [PROJECT/'assets',PROJECT/'art-tools']:
    for p in folder.rglob('*'):
        if not p.is_file() or p.suffix=='.pyc' or any(x in EXCLUDED for x in p.parts): continue
        if '/test-data/wildlife/' in p.as_posix(): continue
        if p.name in ['delivery-file-list.csv','SHA256SUMS.txt','archive-verification.json']: continue
        files.append(p)
files.sort(key=lambda p:p.relative_to(PROJECT).as_posix())
import csv
with (ROOT/'reports'/'delivery-file-list.csv').open('w',encoding='utf-8-sig',newline='') as f:
    w=csv.writer(f);w.writerow(['path','bytes','sha256','change'])
    for p in files: w.writerow([p.relative_to(PROJECT).as_posix(),p.stat().st_size,hashlib.sha256(p.read_bytes()).hexdigest(),'added'])
files.append(ROOT/'reports'/'delivery-file-list.csv')
checksums='\n'.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.relative_to(PROJECT).as_posix() for p in files)+'\n'
(ROOT/'SHA256SUMS.txt').write_text(checksums,encoding='utf8')
files.append(ROOT/'SHA256SUMS.txt')
with zipfile.ZipFile(OUT,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for p in files: z.write(p,p.relative_to(PROJECT).as_posix())
    z.writestr('START-HERE.txt','第一阶段：8种动物、40张核心PNG，等待策划风格确认。\n打开 assets/animal-library/animal-library-preview.html\n总览 assets/animal-library/contact-sheets/stage1-overview.png\n说明 assets/animal-library/README.md\n报告 assets/animal-library/reports/stage1-delivery.md\n其余92种尚未生产。本包不是100种最终库，不含正式关卡或游戏运行源码。\n')
with zipfile.ZipFile(OUT) as z:
    assert z.testzip() is None
    expected=[a for a in json.loads((ROOT/'manifest.json').read_text(encoding='utf8'))['animals'] if a['status']=='ready']
    for animal in expected:
        for v in ['small','medium','large','collection','silhouette']:
            member='assets/animal-library/'+animal['files'][v]
            assert z.read(member)==(PROJECT/member).read_bytes()
    result={'archive':OUT.name,'bytes':OUT.stat().st_size,'sha256':hashlib.sha256(OUT.read_bytes()).hexdigest(),
            'members':len(z.namelist()),'corePngCount':40,'readyAnimals':8,'pendingAnimals':92,
            'crcCheck':True,'corePngBytesIdentical':True,'stage':'style-review-only'}
OUT.with_suffix('.sha256.txt').write_text(result['sha256']+'  '+OUT.name+'\n',encoding='utf8')
(ROOT/'reports'/'archive-verification.json').write_text(json.dumps(result,indent=2),encoding='utf8')
print(json.dumps(result))
