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
limits=[(300,450),(450,600),(450,650),(450,650),(550,750),(550,750),(450,650),(450,650),(500,700),(500,750)]
def check(i,row):
    identifier=row['id']
    ref=catalog[row['order']-1]
    assert (row['name'],row['animalId'],row['levelId'])==(ref['name'],ref['animalId'],ref['id'])
    for tag,key in [('hd','collection'),('shadow','silhouette')]:
        assert hashlib.sha256((art/f'{identifier}-{tag}.png').read_bytes()).hexdigest()==ref['art'][key]['sourceSHA256']
    hd,mask=(Image.open(art/(identifier+'-'+suffix+'.png')).convert('RGBA') for suffix in ['hd','shadow'])
    assert hd.size==mask.size==(512,512)
    alpha=np.array(hd)[:,:,3]
    assert (alpha==np.array(mask)[:,:,3]).all() and alpha.min()==0 and int(alpha.max()) in (254,255)
    results={}
    for side in ['old','new']:
        key=identifier+('-old' if side=='old' else '')
        raw=load(art/f'{key}.json')
        assert raw['name']==row['name'] and raw['id']==identifier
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
            lo,hi=limits[i]
            assert lo<=total<=hi and components==1 and m['meetsStretch30']
        else:
            assert total==ref['valid'] and [w,h]==ref['board']
        results[side]=dict(width=w,height=h,valid=total,perColor=bins,components4=components,rgbaMismatch=0,largeMismatch=0,**m)
    return dict(id=identifier,name=row['name'],animalId=row['animalId'],levelId=row['levelId'],order=row['order'],category=ref['category'],old=results['old'],**results['new'],galleryMaxAlpha=int(alpha.max()),alphaDifference=0,files={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(art.glob(identifier+'*')) if p.is_file()})
rows=[check(i,row) for i,row in enumerate(roster)]
assert len(rows)==len({r['animalId'] for r in rows})==len({r['levelId'] for r in rows})==10
for r in rows:print(r['id'],r['width'],r['height'],r['valid'],round(r['minDeltaE00'],3))
(here/'art.json').write_text(json.dumps(rows,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
