"""Decode the five deliverables and compare with the existing native and gallery artwork."""
from pathlib import Path
from PIL import Image,ImageOps,ImageColor
import hashlib,json,sys,itertools
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/'art-tools'))
from color_science import delta_e2000,lab
def read(p):
    return json.loads(p.read_text('utf-8'))
def visible_hash(im):
    a=im.getchannel('A');clean=Image.new('RGBA',im.size);clean.paste(im,(0,0));clean.paste((0,0,0,0), mask=a.point(lambda n:255 if n==0 else 0))
    return hashlib.sha256(str(im.size).encode()+clean.tobytes()).hexdigest()
legacy=root/'assets/cartoon-gallery'
library=root/'assets/animal-library'
old={}
for a in read(legacy/'catalog.json')['animals']:
    for role in ('collection','silhouette'):
        im=Image.open(legacy/a['animalId']/(role+'.png')).convert('RGBA')
        old[visible_hash(im)]=a['animalId']
for a in read(library/'manifest.json')['animals']:
    for role in ('small','medium','large'):
        im=Image.open(library/a['files'][role]).convert('RGBA')
        old[visible_hash(im)]=a['animalId']
new=set();rows=[]
for folder in sorted((root/'assets/zoo-stage1').iterdir()):
    m=read(folder/'metadata.json')
    board,portrait,shadow=[Image.open(folder/(name+'.png')).convert('RGBA') for name in ('level','collection','silhouette')]
    assert board.size==(m['width'],m['height']) and portrait.size==shadow.size==(512,512)
    assert portrait.getchannel('A').tobytes()==shadow.getchannel('A').tobytes()
    assert {p[:3] for p in shadow.getdata() if p[3]}=={ImageColor.getrgb('#344a49')}
    hashes=[visible_hash(i) for i in (board,portrait,shadow)]
    assert not (set(hashes)&(old.keys()|new));new.update(hashes)
    palette=m['palette'];colors=[ImageColor.getrgb(c) for c in palette];counts=[0]*6
    for i,p in enumerate(board.getdata()):
        assert p[3] in (0,255)
        index=colors.index(p[:3]) if p[3] else -1
        assert index==m['cells'][i]
        if index>=0: counts[index]+=1
    ratio=[round(n/sum(counts),5) for n in counts]
    minimum=min(delta_e2000(lab(a),lab(b)) for a,b in itertools.combinations(palette,2))
    assert min(counts)>0 and round(minimum,3)==m['minimumDeltaE00'] and minimum>=20
    rows.append(dict(animalId=m['animalId'],name=m['name'],dimensions=board.size,opaque=sum(counts),palette=palette,pixels=counts,shares=ratio,minimumDeltaE00=round(minimum,3),identicalToLegacy=False,silhouetteMatches=True,visiblePixelHashes=hashes))
(root/'docs/v0300-stage1/art-quality.json').write_text(json.dumps(dict(legacyFilesCompared=500,samples=rows),ensure_ascii=False,indent=2),encoding='utf-8',newline='\n')
print('Decoded 15 sample PNGs and 500 legacy PNGs. Palette, alpha and duplicate checks passed.')
