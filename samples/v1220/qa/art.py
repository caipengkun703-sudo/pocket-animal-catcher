"""Read-only Pixel Art V2.0 checks. Run in repository checkout with Pillow, NumPy and art-tools."""
import json, sys, hashlib
from pathlib import Path
from PIL import Image
import numpy as np
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parents[2]/'art-tools'))
from color_science import palette_metrics
def load(f): return json.loads(f.read_text(encoding='utf8'))
art=here.parent/'art'
catalog=load(here.parents[1]/'v120/audit/baseline.json')['catalog']
roster=load(here.parent/'analysis/roster.json')
traits=["头顶绒羽、短喙和张开的三趾","外弯双角、粉鼻和黑白花斑","尖耳、白胸和蓬松白尾尖","圆耳、斜眼圈和外翻的脚掌","层叠鬃毛、宽口鼻和尾端毛簇","双角、斑块长颈和细长四肢","弧形背鳍、细长吻部和分叉尾鳍","黑边白环带、扇形尾鳍与胸鳍","宽钝口鼻、小圆耳和低矮桶形躯干","下弯黑喙、S 形长颈和单腿站姿"]
def limits(n):
    return next(r for m,r in [(5,(300,450)),(25,(400,600)),(50,(450,700)),(75,(500,800)),(100,(500,850)),(125,(500,900))] if n<=m)
def check(i,row):
    identifier=row['id']
    ref=catalog[row['order']-1]
    assert (row['name'],row['animalId'],row['levelId'])==(ref['name'],ref['animalId'],ref['id'])
    for tag,key in [('hd','collection'),('shadow','silhouette')]:
        assert hashlib.sha256((art/f'{identifier}-{tag}.png').read_bytes()).hexdigest()==ref['art'][key]['sourceSHA256']
    hd,mask=(Image.open(art/(identifier+'-'+suffix+'.png')).convert('RGBA') for suffix in ['hd','shadow'])
    assert hd.size==mask.size==(512,512)
    alpha=np.array(hd)[:,:,3]
    assert (alpha==np.array(mask)[:,:,3]).all() and alpha.min()==0 and int(alpha.max()) in (253,254,255)
    results={}
    for side in ['old','new']:
        key=identifier+('-old' if side=='old' else '')
        raw=load(art/f'{key}.json')
        assert raw['name']==row['name'] and (row['frozen'] or raw['id']==identifier)
        seq=''.join(raw['rows'])
        w,h=len(raw['rows'][0]),len(raw['rows'])
        assert all(len(line)==w for line in raw['rows']) and 1<=w<=64 and 1<=h<=64
        assert len(set(raw['palette']))==6
        colors=[bytes.fromhex(v[1:]+'ff') for v in raw['palette']]
        bins=[seq.count(str(c)) for c in range(6)]
        assert min(bins)>0 and set(seq)==set('012345.')
        src=Image.open(art/f'{key}.png').convert('RGBA')
        assert src.size==(w,h)
        assert src.tobytes()==b''.join(bytes(4) if n=='.' else colors[int(n)] for n in seq)
        big=np.asarray(Image.open(art/f'{key}-large.png').convert('RGBA'))
        assert big.shape==(h*12,w*12,4)
        assert np.all(big.reshape(h,12,w,12,4)==np.asarray(src)[:,None,:,None,:])
        pixels={(j%w,j//w) for j,c in enumerate(seq) if c!='.'}
        total=len(pixels)
        components=0
        while pixels:
            components+=1
            todo=[pixels.pop()]
            while todo:
                x,y=todo.pop()
                for pos in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]:
                    if pos in pixels:
                        pixels.remove(pos)
                        todo.append(pos)
        m=palette_metrics(raw['palette'])
        if side=='new':
            lo,hi=limits(i+1)
            assert (row['frozen'] or lo<=total<=hi) and components==1 and m['meetsStretch30'],(identifier,total,components,m['minDeltaE00'])
            traitsText=traits[int(raw['id'][1:])-1] if row['frozen'] else raw['traits']
            shape=hashlib.sha256(str((w,h)).encode()+bytes(v!='.' for v in seq)).hexdigest()
        else:
            assert total==ref['valid'] and [w,h]==ref['board']
        results[side]=dict(width=w,height=h,valid=total,perColor=bins,components4=components,rgbaMismatch=0,largeMismatch=0,**m)
    return dict(shape=shape,traits=traitsText,frozen=row['frozen'],internalOrder=row['internalOrder'],id=identifier,name=row['name'],animalId=row['animalId'],levelId=row['levelId'],order=row['order'],category=ref['category'],old=results['old'],**results['new'],galleryMaxAlpha=int(alpha.max()),alphaDifference=0,files={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(art.glob(identifier+'*')) if p.is_file()})
rows=[check(i,row) for i,row in enumerate(roster)]
assert len(rows)==len({r['animalId'] for r in rows})==len({r['levelId'] for r in rows})==len({r['shape'] for r in rows})==125
import csv,collections
assert collections.Counter(r['category'] for r in rows).most_common()[0][1]==25
for i in range(5):
    block=rows[i*25:(i+1)*25]
    (here/f'Batch0{i+1}.json').write_text(json.dumps(block,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print(i+1, min(x['valid'] for x in block if not x['frozen']),max(x['valid'] for x in block if not x['frozen']),min(x['minDeltaE00'] for x in block))
with open(here/'物种与画稿核查.csv','w',encoding='utf-8-sig',newline='') as f:
    w=csv.writer(f)
    w.writerow(['关号','编号','名称','分类','动物ID','关卡ID','内部order','保留Stage2.1','主要辨识点','原有效格','新有效格','宽','高','最小ΔE00','轮廓摘要','图鉴SHA256','剪影SHA256'])
    for a in rows:
        w.writerow([a['order'],a['id'],a['name'],a['category'],a['animalId'],a['levelId'],a['internalOrder'],a['frozen'],a['traits'],a['old']['valid'],a['valid'],a['width'],a['height'],round(a['minDeltaE00'],3),a['shape'],*(a['files'][a['id']+'-'+t+'.png'] for t in ['hd','shadow'])])
