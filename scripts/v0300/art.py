"""Prepare review PNGs from the five original transparent illustrations."""
from pathlib import Path
import sys,json
import numpy as np
from PIL import Image,ImageOps,ImageDraw,ImageFont,ImageColor,ImageFilter
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/'art-tools'))
from color_science import delta_e2000,lab
samples=json.loads((root/'campaign/v0300/stage1/roster.json').read_text('utf-8'))['samples']
art=root/'assets/zoo-stage1'
docs=root/'docs/v0300-stage1'
docs.mkdir(parents=True,exist_ok=True)
sheet=Image.new('RGB',(1050,5*248+72),'#f7f4e9')
draw=ImageDraw.Draw(sheet)
def font(n):
    return ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',n)
def paste(im,x,y):
    sheet.paste(im,(x,y),im)
draw.text((25,14),'动物园样例  /  卡通图鉴、原生六色画布与方形对照',font=font(28),fill='#234737')
for idx,s in enumerate(samples):
    animal=s['animalId'];folder=art/animal;folder.mkdir(parents=True,exist_ok=True)
    if len(sys.argv)>1:
        raw=Image.open(sys.argv[idx+1]).convert('RGBA')
        # Mask low-opacity matte outside the generated animal; preserve edge coverage.
        alpha=raw.getchannel('A').point(lambda a:max(0,min(255,round((a-36)*255/212))))
        raw.putalpha(alpha);raw=raw.crop(alpha.getbbox())
        raw.thumbnail((480,480),Image.Resampling.LANCZOS)
        portrait=Image.new('RGBA',(512,512));portrait.alpha_composite(raw,((512-raw.width)//2,(512-raw.height)//2))
        portrait.save(folder/'collection.png',optimize=True)
    portrait=Image.open(folder/'collection.png').convert('RGBA')
    silhouette=Image.new('RGBA',portrait.size,'#344a49');silhouette.putalpha(portrait.getchannel('A'));silhouette.save(folder/'silhouette.png',optimize=True)
    colors=[ImageColor.getrgb(v) for v in s['palette']]
    pairs=[delta_e2000(lab(a),lab(b)) for i,a in enumerate(s['palette']) for b in s['palette'][i+1:]]
    raw=portrait.crop(portrait.getbbox()).filter(ImageFilter.MedianFilter(3))
    def board(w,h):
        art=ImageOps.contain(raw,(w-2,h-2),Image.Resampling.BOX)
        data=np.asarray(art);mask=data[:,:,3]>=100
        light=data[:,:,:3]@np.array([0.23,0.65,0.12]);bound=np.percentile(light[mask],[10,28,49,71,89])
        labels=np.searchsorted(bound,light);arr=np.zeros((*mask.shape,4),dtype=np.uint8)
        arr[mask,:3]=np.asarray(colors)[labels[mask]];arr[mask,3]=255
        im=Image.new('RGBA',(w,h));im.paste(Image.fromarray(arr),((w-art.width)//2,(h-art.height)//2))
        if (w,h)==(s['width'],s['height']):
            # Hand-pixel details that otherwise vanish below the sampling grid.
            pen=ImageDraw.Draw(im)
            if animal.endswith('021'):
                pen.line([(10,22),(10,26),(9,28)],fill=colors[2])
                pen.line([(12,22),(13,27),(13,29)],fill=colors[3])
                pen.point((12,4),fill=colors[0])
            elif animal.endswith('001'):
                pen.line([(6,6),(7,6)],fill=colors[0]);pen.point((9,6),fill=colors[0])
                pen.line([(5,9),(8,9)],fill=colors[1])
            elif animal.endswith('011'):
                pen.point((10,6),fill=colors[0]);pen.point((3,8),fill=colors[0])
            elif animal.endswith('023'):
                pen.point((6,6),fill=colors[0]);pen.line([(4,8),(7,8)],fill=colors[1])
            elif animal.endswith('025'):
                pen.point((5,4),fill=colors[0]);pen.line([(2,6),(4,6)],fill=colors[1])
        return im
    w,h=s['width'],s['height'];im=board(w,h);im.save(folder/'level.png')
    lookup={c:i for i,c in enumerate(colors)};cells=[lookup[p[:3]] if p[3] else -1 for p in im.getdata()]
    counts=[cells.count(i) for i in range(6)];metric=round(min(pairs),3)
    meta={**s,'displayNumber':100+int(animal[-3:]),'categoryId':'zoo','category':'动物园动物','minimumDeltaE00':metric,'counts':counts,'opaquePixels':sum(counts),'cells':cells,'source':'ImageGen 原创立绘；原图明度分区转换为独立六色像素画。'}
    (folder/'metadata.json').write_text(json.dumps(meta,ensure_ascii=False,indent=1),encoding='utf-8')
    y=70+idx*248;draw.rounded_rectangle((15,y,1035,y+233),17,fill='#ffffff')
    paste(portrait.resize((207,207),Image.Resampling.LANCZOS),24,y+12)
    paste(im.resize((w*6,h*6),Image.Resampling.NEAREST),237+(216-w*6)//2,y+13)
    squ=board(28,28);paste(squ.resize((168,168),Image.Resampling.NEAREST),492,y+22)
    paste(silhouette.resize((105,105),Image.Resampling.LANCZOS),689,y+6)
    draw.text((244,y+201),f'{w} × {h} 原生',font=font(16),fill='#31513d');draw.text((494,y+201),'28 × 28 构图对照',font=font(16),fill='#31513d')
    draw.text((704,y+120),s['name'],font=font(23),fill='#244837')
    draw.text((704,y+160),f'{sum(counts)} 有效像素 · ΔE00 ≥ {metric:.1f}',font=font(15),fill='#3d594a')
    for i,color in enumerate(colors):draw.rectangle((706+i*38,y+196,736+i*38,y+212),fill=color)
    print(animal,counts,metric)
sheet.save(docs/'art-comparison.jpg',quality=94)
