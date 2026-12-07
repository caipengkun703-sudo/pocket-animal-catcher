"""Prepare the approved roster's transparent portraits and native six-colour puzzle sprites."""
import argparse
import hashlib
import itertools
import json
from pathlib import Path
import colorsys
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'art-tools'))
from color_science import delta_e2000, lab, palette_metrics

ART = ROOT / 'assets/zoo-stage2'
ROSTER = json.loads((ROOT/'campaign/v0300/stage2/roster.json').read_text('utf8'))['animals']
BASE_COLORS = ('14151d 392535 613445 754c33 976544 b54e32 c57a3b f2ab52 e5c887 fbf1d0 '
               'fff9ed efceaf e59b85 da776b af454d f36f46 86894e 637d4a 53683f afbd73 '
               '35464b 526778 638b99 84afc4 bdcbd2 43405b 8c7890 91887c c4ad99 '
               '244456 24749b 35a6ac 283f86 3578ce f28b18 e52c39 f4ce35').split()

def save_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1)+'\n', encoding='utf8', newline='\r\n')

def colorspace(values):
    rgb = np.asarray(values)/255
    rgb = np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
    xyz = rgb @ np.array([[.4124564,.2126729,.0193339],[.3575761,.7151522,.1191920],[.1804375,.0721750,.9503041]])
    xyz /= np.array([.95047,1,1.08883])
    f=np.where(xyz>.008856, np.cbrt(xyz), 7.787*xyz+16/116)
    return np.stack((116*f[...,1]-16,500*(f[...,0]-f[...,1]),200*(f[...,1]-f[...,2])),axis=-1)

def trim(image):
    a=image.getchannel('A')
    bounds=a.point(lambda v:255 if v>=45 else 0).getbbox()
    if not bounds or a.getextrema()[0]!=0:raise ValueError('Portrait needs a transparent background')
    x,y,r,b=bounds
    return image.crop((max(0,x-2),max(0,y-2),min(image.width,r+2),min(image.height,b+2)))

def fit(image, size, pad):
    w,h=size
    scale=min((w-pad*2)/image.width,(h-pad*2)/image.height)
    dims=tuple(max(1,round(s*scale)) for s in image.size)
    resized=image.resize(dims,Image.Resampling.LANCZOS)
    output=Image.new('RGBA',size)
    output.alpha_composite(resized,((w-dims[0])//2,(h-dims[1])//2))
    return output

def labels_for(pixels, seed):
    labs=colorspace(pixels)
    # More weight on luminance edges preserves dark pupils and bright cheek patches.
    space=labs*np.array([1.32,.94,.92])
    rng=np.random.default_rng(seed)
    best=None
    for run in range(18):
        centers=[space[np.argmin(labs[:,0])]]
        for _ in range(5):
            dist=np.min(np.sum((space[:,None]-np.array(centers))**2,axis=-1),axis=1)
            centers.append(space[rng.choice(len(space),p=dist/dist.sum())])
        centers=np.array(centers)
        for _ in range(38):
            dist=np.sum((space[:,None]-centers)**2,axis=-1)
            assignment=dist.argmin(axis=1)
            if min(np.bincount(assignment,minlength=6))==0:break
            fresh=np.array([space[assignment==i].mean(axis=0) for i in range(6)])
            if np.max(abs(centers-fresh))<.01:break
            centers=fresh
        counts=np.bincount(assignment,minlength=6)
        if min(counts)<2:continue
        loss=dist.min(axis=1).sum()+max(0,len(space)*.03-min(counts))*1000
        if best is None or loss<best[0]:
            best=(loss,assignment.copy(),np.array([pixels[assignment==i].mean(axis=0) for i in range(6)]))
    if best is None:raise ValueError('Colour clusters disappeared')
    return best[1:]

def game_palette(centers):
    raw=[tuple(int(round(v)) for v in row) for row in centers]
    colors=list(raw)
    for s in BASE_COLORS:colors.append(tuple(bytes.fromhex(s)))
    for col in raw:
        for factor,offset in ((.8,0),(1.17,0),(.8,48),(1.15,-25)):
            colors.append(tuple(int(np.clip(v*factor+offset,0,255)) for v in col))
    for col in raw:
        hue,luma,sat=colorsys.rgb_to_hls(*(c/255 for c in col))
        for light in (.12,.24,.38,.54,.70,.85,.95):
            colors.append(tuple(round(c*255) for c in colorsys.hls_to_rgb(hue, light, sat*.86)))
    colors=list(dict.fromkeys(colors))
    labs=colorspace(colors)
    natural=colorspace(raw)
    n=len(colors)
    distances=np.zeros((n,n))
    for a,b in itertools.combinations(range(n),2):
        distances[a,b]=distances[b,a]=delta_e2000(labs[a],labs[b])
    costs=np.array([[delta_e2000(c,x)**1.6+.004*(c[0]-x[0])**2 for x in labs] for c in natural])
    c0=np.linalg.norm(natural[:,1:],axis=1)
    c1=np.linalg.norm(labs[:,1:],axis=1)
    costs+=.32*np.maximum(0,c1[None,:]-c0[:,None]-5)**2+.12*(natural[:,0,None]-labs[:,0])**2
    options=[]
    for threshold in (30,27,24,20):
        # Fix the extremes first; preserve local feature colours instead of sorting them by brightness.
        by_l=list(np.argsort(natural[:,0]))
        order=[by_l[0],by_l[-1],*sorted(by_l[1:-1],key=lambda i:-np.linalg.norm(natural[i,1:]))]
        partial=[(0,())]
        for i in order:
            expanded=[]
            for loss,chosen in partial:
                valid=[j for j in range(n) if all(distances[j,k]>=threshold for k in chosen)
                       and all((natural[i,0]-natural[old,0])*(labs[j,0]-labs[k,0])>=0
                               for old,k in zip(order,chosen) if abs(natural[i,0]-natural[old,0])>8)]
                for j in sorted(valid,key=lambda k:costs[i,k])[:10]:
                    expanded.append((loss+costs[i,j],chosen+(j,)))
            partial=sorted(expanded)[:220]
            if not partial:break
        if partial:
            result=[None]*6
            for i,j in zip(order,partial[0][1]):result[i]=colors[j]
            options.append((partial[0][0],threshold,result))
    if options:
        best=min(c for c,_,_ in options)
        return max((v for v in options if v[0]<=best*1.43+12),key=lambda v:v[1])[2]
    raise ValueError('Six distinct colours could not be separated')

# Native-pixel accents painted over the source-derived shapes. Coordinates use the game's grid.
# Concentrate contrast on the eyes, cheeks and muzzle at their actual display size.
ART_DIRECTION = {
    '002': ('241c22 fcf1db 635164 d99655 445d78 988b86', [
        (4,8,'11'),(4,9,'11'),(4,10,'11'),(9,9,'11'),(9,10,'11'),(9,11,'11'),
        (6,8,'03'),(8,8,'0'),(6,10,'30'),(6,11,'22')]),
    '003': ('241d1f a18399 506368 c67659 f4c47e 6c4549', [
        (5,5,'40'),(8,5,'40'),(5,7,'300'),(5,9,'000'),(6,10,'33'),(13,6,'33')]),
    '004': ('281f20 858052 f4b849 42495d d84943 337ece', [
        (8,6,'30'),(12,6,'03'),(8,7,'55455'),(8,8,'55455'),(9,9,'5445'),(9,10,'0440'),
        (10,11,'44'),(9,12,'2222')]),
    '005': ('221c2c a5a29e 675c6e fff2d9 a77a5d dba757', [
        (5,7,'03'),(8,7,'30'),(6,9,'00'),(7,10,'4')]),
    '006': ('2b201e f7c451 a75a36 dca69b 776640 ab7f45', [
        (5,8,'01'),(9,9,'01'),(4,10,'00'),(5,11,'30')]),
}

ART_DIRECTION.update({
    '007': ('261f28 816551 354957 bca573 d8c6b9 776b75', [
        (5,9,'34'),(8,9,'40'),(5,11,'0'),(3,12,'44'),(8,12,'443'),(4,13,'3')]),
    '008': ('382d29 e5bf76 b46f66 fff0d3 a87750 b5a7aa', [
        (3,10,'30'),(7,11,'03'),(4,12,'00'),(4,13,'4'),(14,6,'22')]),
    '009': ('352933 c78c60 8a947d 53606a 93705b f4ce8b', [
        (2,8,'50'),(8,9,'05'),(3,10,'000'),(3,11,'300'),(4,13,'14')]),
    '010': ('462c26 f4c48b 975b47 445168 9099a9 c7844c', [
        (6,4,'10'),(11,5,'01'),(2,8,'3444'),(1,9,'4443'),(3,10,'3333'),(4,11,'25')])
})

ART_DIRECTION.update({
    '013': ('201c22 d99a59 9f9181 404753 fce9c6 845a48', [
        (5,11,'40'),(1,19,'0'),(15,7,'40'),(14,8,'40'),(13,9,'40'),(12,10,'40'),(11,11,'40')]),
    '014': ('302329 635860 bd7744 8b5540 ffdea0 a9a177', [
        (4,10,'40'),(8,11,'04'),(1,15,'0'),(17,5,'44'),(21,7,'44'),(22,10,'4')]),
    '015': ('41312e 99889d 92927a 8b5735 f6ca85 d78a7b', [
        (4,8,'40'),(8,8,'04'),(2,11,'0'),(16,7,'3'),(16,8,'3'),(17,9,'3'),
        (18,10,'3'),(18,11,'3'),(19,12,'3'),(19,13,'3'),(19,14,'3'),
        (20,7,'4'),(21,8,'4'),(21,9,'4'),(22,10,'4'),(22,11,'4'),(22,12,'4')]),
    '016': ('372832 4f5368 b796a7 e8aa98 8a5353 8896b0', [
        (3,4,'30'),(7,5,'03'),(2,7,'0'),(4,7,'0'),(2,10,'400'),(3,11,'33')])
})

ART_DIRECTION['017']=('211d20 f5b92d de550d f0e7d3 623e2d 277c9b', [
    (15,4,'55'),(15,5,'03'),(16,6,'5'),(1,8,'00'),(2,7,'04')])

ART_DIRECTION.update({
    '019': ('1353bf f6ba46 1a5b55 9d7650 102b45 70a951', [
        (9,8,'14'),(5,7,'40'),(15,4,'40'),(21,7,'40'),(24,12,'40'),(20,16,'40')]),
    '022': ('372d23 a98054 404c51 73824b f9d88b a89581', [
        (5,4,'40'),(9,4,'40'),(1,7,'00'),(5,9,'044'),(6,10,'00'),
        (18,6,'4'),(22,7,'4'),(25,8,'4')]),
    '024': ('512b22 b94c38 a27c3f f6c06d e87a2e 9d8895', [
        (7,5,'30'),(11,6,'03'),(7,8,'00'),(7,9,'14'),(2,11,'33'),(15,11,'33')])
})

ART_DIRECTION.update({
    '018': ('282229 8f8288 e6dec7 a9493a e7af49 4d5568', [
        (6,10,'02'),(5,13,'3'),(5,14,'33'),(5,15,'3'),(6,5,'2'),(8,5,'1'),(10,4,'2'),(10,6,'1'),(12,6,'2'),(12,8,'1'),(13,9,'2'),(7,7,'2'),(4,7,'2')]),
    '020': ('33252f e94b38 ffbd28 fde3b6 174ba7 881724', [
        (11,4,'30'),(10,6,'05'),(9,7,'00'),(7,14,'22')])
})

def make(row):
    folder=ART/row['animalId']
    original=Image.open(folder/'source.png').convert('RGBA')
    subject=trim(original)
    portrait=fit(subject,(512,512),11)
    silhouette=Image.new('RGBA',portrait.size,(47,57,65,0))
    silhouette.putalpha(portrait.getchannel('A'))
    for name,image in (('collection',portrait),('silhouette',silhouette)):
        image.save(folder/(name+'.png'),optimize=True)
        image.save(folder/(name+'.webp'),lossless=True,method=6,exact=True)
    w,h=row['width'],row['height']
    factor=8
    small=np.asarray(fit(subject,(w*factor,h*factor),1)).reshape(h,factor,w,factor,4).transpose(0,2,1,3,4).reshape(h,w,factor*factor,4)
    mask=(small[:,:,:,3]>=112).mean(axis=2)>=.39
    colors=[]
    for tile in small[mask]:
        votes=tile[tile[:,3]>=110,:3].astype(float)
        median=np.median(votes,axis=0);mid=tile[(factor//2)*factor+factor//2]
        # Select an actual foreground sample with a slight central preference.
        target=median*.73+mid[:3]*.27 if mid[3]>190 else median
        colors.append(votes[np.argmin(np.sum((votes-target)**2,axis=1))])
    labels,centers=labels_for(np.array(colors),int(row['animalId'][-3:]))
    palette=game_palette(centers)
    cells=np.full((h,w),-1,dtype=int);cells[mask]=labels
    code=row['animalId'][-3:]
    if code in ART_DIRECTION:
        colors,strokes=ART_DIRECTION[code]
        palette=game_palette(np.array([list(bytes.fromhex(s)) for s in colors.split()]))
        if code=='004':cells[cells==4]=1
        for x,y,stroke in strokes:
            for j,value in enumerate(stroke):
                if cells[y,x+j]>=0:cells[y,x+j]=int(value)
    # Bright plumage tolerates the wider, visually checked 30-delta-E palette.
    if code in ('019','020'):
        bright={'019':'1661df f6ba46 1a5b55 976544 091934 70a951','020':'14151d ff5741 cc9720 fdf6e7 1a57c3 881724'}
        palette=[tuple(bytes.fromhex(t)) for t in bright[code].split()]
    paint=Image.new('RGBA',(w,h))
    paint.putdata([(*palette[i],255) if i>=0 else (0,0,0,0) for i in cells.flat])
    paint.save(folder/'level.png',optimize=True)
    hexes=['#'+bytes(c).hex().upper() for c in palette]
    counts=np.bincount(cells[mask],minlength=6).tolist()
    quality=palette_metrics(hexes)
    assert min(counts)>0 and quality['passesMinimum20']
    metadata={**row,'categoryId':'zoo','palette':hexes,'counts':counts,'opaquePixels':int(mask.sum()),'minimumDeltaE00':quality['minDeltaE00'],
              'artSource':'原创透明卡通立绘。原生关卡按主体可见色块取样，分离色差并保留透明轮廓。',
              'portraitAlphaSha256':hashlib.sha256(portrait.getchannel('A').tobytes()).hexdigest(),
              'portraitSize':[512,512],'pixelSize':[w,h],'pairwiseDeltaE00':quality['pairwiseDeltaE00']}
    save_json(folder/'metadata.json',metadata)
    save_json(folder/'board.json',{k:metadata[k] for k in ('animalId','name','width','height','palette','counts','opaquePixels','minimumDeltaE00')}|{'cells':cells.ravel().tolist()})
    print(row['animalId'],row['name'],w,h,mask.sum(),min(counts),round(quality['minDeltaE00'],1),flush=True)

def sheet(rows,path):
    cols=5;cw,ch=260,230;grid=Image.new('RGB',(cols*cw,((len(rows)+cols-1)//cols)*ch),'#f7f4e8')
    pen=ImageDraw.Draw(grid);font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',18)
    for i,row in enumerate(rows):
        f=ART/row['animalId'];x,y=i%cols*cw,i//cols*ch
        pen.rounded_rectangle((x+3,y+3,x+cw-4,y+ch-5),radius=12,fill='#fffdf7')
        pic=Image.open(f/'collection.png');pic.thumbnail((150,166),Image.Resampling.LANCZOS)
        grid.paste(pic,(x+4+(153-pic.width)//2,y+14+(165-pic.height)//2),pic)
        pix=Image.open(f/'level.png').convert('RGBA')
        zoom=min(96//pix.width,148//pix.height)
        pix=pix.resize((pix.width*zoom,pix.height*zoom),Image.Resampling.NEAREST)
        grid.paste(pix,(x+157+(98-pix.width)//2,y+18+(155-pix.height)//2),pix)
        pen.text((x+cw//2,y+198),f"{row['order']:03}  {row['name']}",font=font,fill='#29443c',anchor='mm')
    path.parent.mkdir(exist_ok=True,parents=True);grid.save(path)

def atlas(rows,path):
    width,height=276,272
    page=Image.new('RGB',(width*5,height*((len(rows)+4)//5)), '#f7f4e8')
    draw=ImageDraw.Draw(page);font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',20)
    for index,row in enumerate(rows):
        x,y=(index%5)*width,(index//5)*height
        draw.rounded_rectangle((x+3,y+3,x+width-5,y+height-6),14,fill='#fffdf7')
        im=Image.open(ART/row['animalId']/'level.png').convert('RGBA')
        zoom=min(240//im.width,199//im.height)
        im=im.resize((im.width*zoom,im.height*zoom),Image.Resampling.NEAREST)
        page.paste(im,(x+(width-im.width)//2,y+16+(200-im.height)//2),im)
        draw.text((x+width//2,y+240),f"{row['order']:03}  {row['name']}",font=font,fill='#29443c',anchor='mm')
    path.parent.mkdir(exist_ok=True,parents=True);page.save(path)

if __name__=='__main__':
    cli=argparse.ArgumentParser();cli.add_argument('ids',nargs='*');cli.add_argument('--sheet',type=Path);cli.add_argument('--atlas',type=Path)
    args=cli.parse_args()
    rows=[r for r in ROSTER if not r['sample'] and (not args.ids or r['animalId'][-3:] in args.ids)]
    if args.atlas:atlas(rows,args.atlas)
    elif args.sheet:sheet(rows,args.sheet)
    else:
        for row in rows:make(row)
