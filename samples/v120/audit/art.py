"""Read-only validation of index grids, RGBA files, alpha masks and palette distances."""
from pathlib import Path
import json, sys, hashlib
from PIL import Image
import numpy as np
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parents[2]/'art-tools'))
from color_science import palette_metrics
def check(i):
    identifier='S0'+str(i)
    art=here.parent/'art'
    raw=json.loads((art/(identifier+'.json')).read_text(encoding='utf8'))
    m=palette_metrics(raw['palette'])
    assert m['passesMinimum20'] and m['meetsStretch30']
    colors=[bytes.fromhex(v[1:]+'ff') for v in raw['palette']]
    seq=''.join(raw['rows'])
    src=Image.open(art/(identifier+'.png')).convert('RGBA')
    assert src.size==(len(raw['rows'][0]),len(raw['rows']))
    assert src.tobytes()==b''.join(bytes(4) if n=='.' else colors[int(n)] for n in seq)
    pixels={(j%src.width,j//src.width) for j,c in enumerate(seq) if c!='.'}
    total=len(pixels)
    lo,hi=[(400,500),(500,600),(600,750),(750,850),(850,1000)][i-1]
    assert lo<=total<=hi
    todo=[pixels.pop()]
    while todo:
        x,y=todo.pop()
        for pos in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]:
            if pos in pixels:
                pixels.remove(pos);todo.append(pos)
    assert not pixels
    hd,mask=(Image.open(art/(identifier+'-'+suffix+'.png')).convert('RGBA') for suffix in ['hd','shadow'])
    assert hd.size==mask.size==(512,512)
    alpha=np.array(hd)[:,:,3]
    assert (alpha==np.array(mask)[:,:,3]).all()
    assert alpha.min()==0 and alpha.max()==255
    limits=[int(np.max(alpha[t])) for t in [0,-1]]+[int(np.max(alpha[:,t])) for t in [0,-1]]
    bins=[seq.count(str(c)) for c in range(6)]
    assert min(bins)>0
    return dict(id=identifier,name=raw['name'],theme='远古世界' if i%2 else '昆虫王国',width=src.width,height=src.height,valid=total,perColor=bins,components4=1,rgbaMismatch=0,alphaDifference=0,canvasEdgeMaxAlpha=limits,**m,files={p.relative_to(art).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(art.rglob(identifier+'*')) if p.is_file()})
rows=[check(i) for i in range(1,6)]
for r in rows:print(r['id'],r['valid'],round(r['minDeltaE00'],2),r['canvasEdgeMaxAlpha'])
(here/'art.json').write_text(json.dumps(rows,indent=2,ensure_ascii=False)+'\n',encoding='utf8')

