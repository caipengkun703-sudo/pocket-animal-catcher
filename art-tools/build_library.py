"""Build phase 1 only. Native artwork is authored directly at 22, 26 and 28 px.

No random generation, automatic pixel-count padding, or resampling of S/M/L.
Collection/inspection renders alone use nearest-neighbour enlargement.
"""
from pathlib import Path
import json, hashlib
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from color_science import simulate_vision, palette_metrics
from validate_library import inspect_png
from draw_domestic import draw as domestic
from draw_forest import draw as forest
from draw_wildlife import draw as wildlife, parameters

PROJECT=Path(__file__).resolve().parent.parent
ROOT=PROJECT/'assets'/'animal-library'
DATABASE=PROJECT/'packages'/'operations'/'animals.json'
if not DATABASE.exists(): DATABASE=Path(__file__).resolve().parent/'source-data'/'animals.json'
SAMPLES={'小猪':('pig',domestic),'奶牛':('cow',domestic),'赤狐':('fox',forest),
         '大熊猫':('panda',forest),'狮子':('lion',wildlife),'长颈鹿':('giraffe',wildlife),
         '小丑鱼':('clownfish',wildlife),'海豚':('dolphin',wildlife)}
PALETTE=['#101E36','#FFF5E1','#E58116','#8174D7','#1CC3AD','#F93665']
VERSION='1.0.0-stage1'

def write_json(path,data):
    path.write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')

def make_library():
    ROOT.mkdir(parents=True,exist_ok=True)
    source=json.loads(DATABASE.read_text(encoding='utf-8-sig'))
    manifest={'schemaVersion':'1.0','assetVersion':VERSION,'stage':1,'expectedAnimals':100,
              'productionStatus':'8 sample animals; awaiting planner style approval',
              'sourceDatabaseSha256':hashlib.sha256(DATABASE.read_bytes()).hexdigest(),
              'categories':source['categories'],'producedAnimalIds':[],'animals':[]}
    meta_by_id={}
    for original in source['animals']:
        entry={k:original[k] for k in ['animalId','name','categoryId','displayNumber']}
        entry['status']='ready' if entry['name'] in SAMPLES else 'pending'
        entry['directory']=f"{entry['categoryId']}/{entry['animalId']}"
        entry['files']=None
        manifest['animals'].append(entry)
        if entry['status']=='pending': continue
        key,draw=SAMPLES[entry['name']]; directory=ROOT/entry['directory']
        directory.mkdir(parents=True,exist_ok=True)
        entry['files']={v:f"{entry['directory']}/{v}.png" for v in ['small','medium','large','collection','silhouette']}
        entry['files'].update({v:f"{entry['directory']}/{v}.json" for v in ['palette','metadata']})
        meta={**{k:entry[k] for k in ['animalId','name','categoryId','displayNumber']},
              'assetVersion':VERSION,'artApproval':'pending-planner-review','variants':{},
              'production':{'concept':'Original built-in image_gen reference; see art-tools/concepts',
                            'nativeMethod':'Individually authored integer anatomy polygons at each native grid, no bitmap resize',
                            'collectionMethod':'L enlarged 16x nearest-neighbour, centered in 512x512',
                            'randomPixelPadding':False,'palettePurpose':'High-contrast sorting; deliberately stylized anatomy colors'},
              'errors':[],'warnings':[],'previews':{}}
        for variant,size in [('small',22),('medium',26),('large',28)]:
            im=draw(key,size); im.save(directory/f'{variant}.png')
            stats,_=inspect_png(directory/f'{variant}.png',variant)
            meta['variants'][variant]=stats
            meta['variants'][variant]['nativeGridAuthoring']=f'{key}: independent {size}x{size} anatomy plan'
            if draw==wildlife: meta['variants'][variant]['anatomyParameters']=parameters(key,size)
        large=Image.open(directory/'large.png').convert('RGBA')
        collection=Image.new('RGBA',(512,512))
        collection.paste(large.resize((448,448),Image.Resampling.NEAREST),(32,32))
        collection.save(directory/'collection.png')
        silhouette=Image.new('RGBA',(512,512),PALETTE[0]); silhouette.putalpha(collection.getchannel('A'))
        silhouette.save(directory/'silhouette.png')
        for variant in ['collection','silhouette']:
            meta['variants'][variant]=inspect_png(directory/f'{variant}.png',variant)[0]
        (directory/'previews').mkdir(exist_ok=True)
        for mode in ['grayscale','protanopia','deuteranopia','tritanopia']:
            sim=simulate_vision(large,mode)
            sim.save(directory/'previews'/f'large-{mode}.png')
            meta['previews'][mode]=f"{entry['directory']}/previews/large-{mode}.png"
        write_json(directory/'palette.json',{'colorSpace':'sRGB','colors':PALETTE,**palette_metrics(PALETTE),
                   'variants':{v:meta['variants'][v]['palette'] for v in ['small','medium','large']}})
        write_json(directory/'metadata.json',meta)
        meta_by_id[entry['animalId']]=meta; manifest['producedAnimalIds'].append(entry['animalId'])
    write_json(ROOT/'manifest.json',manifest)
    (ROOT/'manifest-data.js').write_text('window.ANIMAL_LIBRARY = '+json.dumps({**manifest,'metadataById':meta_by_id},ensure_ascii=False)+';\n',encoding='utf-8')
    return manifest,meta_by_id

def font(size,bold=False):
    p=Path('C:/Windows/Fonts')/('msyhbd.ttc' if bold else 'msyh.ttc')
    if p.exists(): return ImageFont.truetype(str(p),size)
    return ImageFont.truetype('DejaVuSans.ttf',size)

def checker(im,box,step=12):
    d=ImageDraw.Draw(im); x,y,w,h=box
    d.rectangle((x,y,x+w,y+h),fill='#F3F4F6')
    for yy in range(y,y+h,step):
        for xx in range(x,x+w,step):
            if ((xx-x)//step+(yy-y)//step)%2: d.rectangle((xx,yy,min(xx+step-1,x+w),min(yy+step-1,y+h)),fill='#E6E8ED')

def contact_sheets(manifest,metadata):
    out=ROOT/'contact-sheets'; out.mkdir(exist_ok=True)
    ready=[e for e in manifest['animals'] if e['status']=='ready']
    # Requested presentation order keeps the paired category animals together.
    order=list(SAMPLES); ready.sort(key=lambda e:order.index(e['name']))
    sheet=Image.new('RGB',(1320,1680),'#F5F2EA'); d=ImageDraw.Draw(sheet)
    d.text((34,22),'动物捕捉器 / 原生像素素材 · 第一阶段',font=font(34,True),fill='#101E36')
    d.text((34,76),'8 种动物 · 24 张关卡图 + 8 张图鉴图 + 8 张剪影 · 风格待策划确认',font=font(20),fill='#586477')
    d.text((34,109),'六色最小 ΔE00 = 31.163 ｜ 透明背景 ｜ S / M / L 分别在原生网格绘制',font=font(18),fill='#586477')
    for i,e in enumerate(ready):
        x=24+(i%2)*652; y=154+(i//2)*376; meta=metadata[e['animalId']]
        d.rounded_rectangle((x,y,x+628,y+354),radius=14,fill='white')
        d.text((x+18,y+12),f"{e['displayNumber']:03d}  {e['name']}",font=font(24,True),fill='#101E36')
        d.text((x+350,y+19),e['animalId'],font=font(12),fill='#586477')
        checker(sheet,(x+16,y+60,224,224),16)
        large=Image.open(ROOT/e['files']['large']).convert('RGBA').resize((224,224),Image.Resampling.NEAREST)
        sheet.paste(large,(x+16,y+60),large)
        d.text((x+18,y+292),'L ×8 · 硬边像素',font=font(14),fill='#586477')
        for j,v in enumerate(['small','medium','large']):
            im=Image.open(ROOT/e['files'][v]).convert('RGBA'); sx=x+270+j*112
            sheet.paste(im,(sx,y+65),im)
            st=meta['variants'][v]
            d.text((sx,y+100),f"{['S','M','L'][j]} {st['width']}×{st['height']}",font=font(14),fill='#101E36')
            d.text((sx,y+122),f"{st['effectivePixels']} 像素",font=font(14),fill='#586477')
        d.text((x+268,y+158),'L 版颜色分布',font=font(16,True),fill='#101E36')
        colors={c['hex']:c for c in meta['variants']['large']['palette']}
        for j,h in enumerate(PALETTE):
            row=y+187+j*24; c=colors[h]
            d.rectangle((x+270,row,x+288,row+17),fill=h)
            d.text((x+298,row-2),f"{h}  {c['count']:3d} px  {c['percentage']:5.1f}%",font=font(14),fill='#101E36')
        d.text((x+18,y+324),'六色全用 · 无半透明 · 无渐变',font=font(14),fill='#286A63')
    sheet.save(out/'stage1-overview.png')
    for mode in ['grayscale','protanopia','deuteranopia','tritanopia']:
        simsheet=Image.new('RGB',(1040,610),'#F5F2EA'); sd=ImageDraw.Draw(simsheet)
        names={'grayscale':'灰度','protanopia':'红色觉缺失模拟','deuteranopia':'绿色觉缺失模拟','tritanopia':'蓝色觉缺失模拟'}
        sd.text((24,15),f"{names[mode]} / 仅供辅助检查，不等于可访问性保证",font=font(22,True),fill='#101E36')
        for i,e in enumerate(ready):
            x=25+(i%4)*258; y=64+(i//4)*270
            im=Image.open(ROOT/metadata[e['animalId']]['previews'][mode]).convert('RGBA')
            checker(simsheet,(x,y,224,224),16)
            big=im.resize((224,224),Image.Resampling.NEAREST); simsheet.paste(big,(x,y),big)
            sd.text((x,y+230),e['name'],font=font(18),fill='#101E36')
        simsheet.save(out/f'stage1-{mode}.png')

if __name__=='__main__':
    if (ROOT/'manifest.json').exists() and json.loads((ROOT/'manifest.json').read_text(encoding='utf8')).get('stage') == 2:
        raise SystemExit('Phase 2 library detected. Refusing to replace its 100-animal index with phase 1. Use build_full_library.py.')
    manifest,metadata=make_library(); contact_sheets(manifest,metadata)
    print(json.dumps({e['name']:{v:metadata[e['animalId']]['variants'][v]['effectivePixels'] for v in ['small','medium','large']} for e in manifest['animals'] if e['status']=='ready'},ensure_ascii=False))
