"""Extend the approved eight samples in four category batches of 23 animals.

Never changes any original sample PNG or any game/editor data. The PNG producer
is deliberately separate from all level production and publishing functions.
"""
from pathlib import Path
from PIL import Image, ImageDraw
import argparse, csv, hashlib, importlib, json, shutil
from build_library import ROOT, DATABASE, PALETTE, font, checker, write_json
from color_science import simulate_vision, palette_metrics
from validate_library import inspect_png

SOURCE=json.loads(DATABASE.read_text(encoding='utf-8-sig'))
MODULES={'domestic':'draw_domestic_batch','forest':'draw_forest_batch','grassland':'draw_grassland_batch','ocean':'draw_ocean_batch'}
ORIGINAL_IDS={'animal-domestic-004','animal-domestic-007','animal-forest-001','animal-forest-010','animal-grassland-001','animal-grassland-003','animal-ocean-001','animal-ocean-014'}
VERSION='1.0.0'

def archive_stage1():
    archive=ROOT/'reports'/'stage1'
    if (archive/'manifest.json').exists():return
    archive.mkdir(parents=True,exist_ok=True)
    for name in ['manifest.json','quality-report.json','quality-report.csv']:
        shutil.copy2(ROOT/name,archive/name)
    for name in ['preview-static-report.json','import-algorithm-report.json']:
        if (ROOT/'reports'/name).exists():shutil.copy2(ROOT/'reports'/name,archive/name)

def produce_batch(category):
    module=importlib.import_module(MODULES[category])
    animals=[a for a in SOURCE['animals'] if a['categoryId']==category and a['animalId'] not in ORIGINAL_IDS]
    assert len(animals)==23 and len(animals)<=25
    results=[]
    for a in animals:
        aid=a['animalId']; directory=ROOT/category/aid; directory.mkdir(parents=True,exist_ok=True)
        meta={k:a[k] for k in ['animalId','name','categoryId','displayNumber']}
        meta.update({'assetVersion':VERSION,'artApproval':'style-reference-approved; per-animal assistant visual review',
            'variants':{},'previews':{},'errors':[],'warnings':[],
            'production':{'styleReference':'Original cow concept explicitly approved by user: 风格可以',
                'nativeMethod':'Species-specific anatomy primitives drawn directly at each native grid; not bitmap resizing',
                'conceptProcess':'Built-in image_gen original concept exploration in parallel with independent native drawing; not a direct conversion of those concept pixels',
                'conceptDirectory':f'art-tools/batches/{category}/concepts/',
                'collectionMethod':'16x nearest-neighbour enlargement of L, centered at (32,32) on 512x512',
                'randomPixelPadding':False}})
        for variant,n in [('small',22),('medium',26),('large',28)]:
            image=module.draw(aid,n);image.save(directory/f'{variant}.png')
            stats,_=inspect_png(directory/f'{variant}.png',variant)
            if stats['errors'] or stats['warnings']:raise ValueError(f'{aid} {variant}: {stats["errors"]} {stats["warnings"]}')
            stats['anatomyParameters']=module.parameters(aid,n)
            meta['variants'][variant]=stats
        large=Image.open(directory/'large.png').convert('RGBA')
        collection=Image.new('RGBA',(512,512));collection.paste(large.resize((448,448),Image.Resampling.NEAREST),(32,32));collection.save(directory/'collection.png')
        silhouette=Image.new('RGBA',(512,512),PALETTE[0]);silhouette.putalpha(collection.getchannel('A'));silhouette.save(directory/'silhouette.png')
        for variant in ['collection','silhouette']:meta['variants'][variant]=inspect_png(directory/f'{variant}.png',variant)[0]
        (directory/'previews').mkdir(exist_ok=True)
        for mode in ['grayscale','protanopia','deuteranopia','tritanopia']:
            simulate_vision(large,mode).save(directory/'previews'/f'large-{mode}.png')
            meta['previews'][mode]=f'{category}/{aid}/previews/large-{mode}.png'
        write_json(directory/'metadata.json',meta)
        write_json(directory/'palette.json',{'colors':PALETTE,'colorSpace':'sRGB',**palette_metrics(PALETTE),'variants':{v:meta['variants'][v]['palette'] for v in ['small','medium','large']}})
        results.append({'animalId':aid,'name':a['name'],'effectivePixels':{v:meta['variants'][v]['effectivePixels'] for v in ['small','medium','large']},'passed':True})
    folder=ROOT/'reports'/'batches';folder.mkdir(parents=True,exist_ok=True)
    write_json(folder/f'{category}.json',{'batch':category,'newAnimals':23,'corePngFiles':115,'passed':True,'animals':results,'noncompliantAnimals':[],
        'limits':['Automated checks cannot replace animal-shape review.','No playable level or published catalog generated.']})

def refresh_index():
    manifest={'schemaVersion':'1.0','assetVersion':VERSION,'stage':2,'expectedAnimals':100,
        'styleApproved':True,'sourceDatabaseSha256':hashlib.sha256(DATABASE.read_bytes()).hexdigest(),
        'categories':SOURCE['categories'],'producedAnimalIds':[],'animals':[]}
    metadata={}
    for a in SOURCE['animals']:
        entry={k:a[k] for k in ['animalId','name','categoryId','displayNumber']}
        directory=f"{a['categoryId']}/{a['animalId']}";mp=ROOT/directory/'metadata.json'
        entry.update({'directory':directory,'status':'ready' if mp.exists() else 'pending','files':None})
        if mp.exists():
            entry['files']={v:f'{directory}/{v}.png' for v in ['small','medium','large','collection','silhouette']}
            entry['files'].update({v:f'{directory}/{v}.json' for v in ['palette','metadata']})
            metadata[a['animalId']]=json.loads(mp.read_text(encoding='utf8'))
            manifest['producedAnimalIds'].append(a['animalId'])
        manifest['animals'].append(entry)
    count=len(manifest['producedAnimalIds']); manifest['productionStatus']='complete' if count==100 else 'in-progress'
    manifest['expectedReadyAnimals']=count
    write_json(ROOT/'manifest.json',manifest)
    (ROOT/'manifest-data.js').write_text('window.ANIMAL_LIBRARY = '+json.dumps({**manifest,'metadataById':metadata},ensure_ascii=False)+';\n',encoding='utf8')
    with (ROOT/'animal-asset-index.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f);w.writerow(['animalId','name','categoryId','displayNumber','status','small','medium','large','collection','silhouette'])
        for a in manifest['animals']:w.writerow([a[k] for k in ['animalId','name','categoryId','displayNumber','status']]+[(a['files'] or {}).get(k,'') for k in ['small','medium','large','collection','silhouette']])
    return manifest,metadata

def category_sheets(manifest,metadata,category):
    animals=[a for a in manifest['animals'] if a['categoryId']==category and a['status']=='ready']
    title=next(c['name'] for c in SOURCE['categories'] if c['categoryId']==category)
    out=ROOT/'contact-sheets';out.mkdir(exist_ok=True)
    # Each category has at most 25 animals. Each card includes all three native
    # counts and an enlarged L sprite, while the interactive viewer has S/M/L.
    for mode in ['original','grayscale','protanopia','deuteranopia','tritanopia']:
        sheet=Image.new('RGB',(1400,110+((len(animals)+4)//5)*330),'#F5F2EA');d=ImageDraw.Draw(sheet)
        d.text((24,16),f'{title} / {len(animals)}种 · {mode}',font=font(30,True),fill=PALETTE[0])
        d.text((24,60),'原生22 / 26 / 28 · 六色 · ΔE00最小31.163 · 非正式关卡',font=font(18),fill='#586477')
        for i,a in enumerate(animals):
            x=14+(i%5)*278;y=108+(i//5)*330;md=metadata[a['animalId']]
            d.rounded_rectangle((x,y,x+266,y+315),radius=12,fill='white')
            d.text((x+10,y+9),f"{a['displayNumber']:03d} {a['name']}",font=font(20,True),fill=PALETTE[0])
            image_path=a['files']['large'] if mode=='original' else md['previews'][mode]
            im=Image.open(ROOT/image_path).convert('RGBA').resize((196,196),Image.Resampling.NEAREST)
            checker(sheet,(x+35,y+46,196,196),14);sheet.paste(im,(x+35,y+46),im)
            d.text((x+12,y+250),' / '.join(f"{s} {md['variants'][v]['effectivePixels']}" for s,v in [('S','small'),('M','medium'),('L','large')]),font=font(16),fill=PALETTE[0])
            for j,h in enumerate(PALETTE):d.rectangle((x+15+j*39,y+282,x+48+j*39,y+299),fill=h)
        sheet.save(out/f'{category}-{mode}.png')

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--category',choices=list(MODULES));parser.add_argument('--all',action='store_true');args=parser.parse_args()
    if not args.category and not args.all:parser.error('Choose --category or --all')
    archive_stage1()
    for category in list(MODULES) if args.all else [args.category]:
        produce_batch(category);manifest,metadata=refresh_index();category_sheets(manifest,metadata,category)
        print(json.dumps({'batch':category,'newAnimals':23,'totalReady':len(manifest['producedAnimalIds'])}))
