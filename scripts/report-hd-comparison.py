"""Render actual browser outputs for review, and sample corresponding source coordinates."""
from pathlib import Path
import json,math,sys
from PIL import Image,ImageDraw,ImageFont
import numpy as np

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'art-tools'))
from color_science import lab,delta_e2000
out=root/'docs/acceptance-hd'
sources=json.loads((out/'sources/index.json').read_text('utf-8'))
outputs={r['key']:r for r in json.loads((out/'after/report.json').read_text('utf-8'))['rows']}
names={'chick':'高清小鸡','fox':'赤狐','panda':'大熊猫','clownfish':'小丑鱼','integer':'整数放大的六色小鸡','irregular':'不规则 AI 奶牛'}
fontfile=next((p for p in [Path('C:/Windows/Fonts/msyh.ttc'),Path('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc')] if p.exists()),None)
def font(n):return ImageFont.truetype(str(fontfile),n) if fontfile else ImageFont.load_default()
def panel(canvas,source,x,y,w,h,native=False):
    source=source.convert('RGBA')
    scale=min((w-18)/source.width,(h-12)/source.height)
    if native:scale=max(1,int(scale))
    art=source.resize((max(1,round(source.width*scale)),max(1,round(source.height*scale))),Image.Resampling.NEAREST if native else Image.Resampling.LANCZOS)
    bg=Image.new('RGB',(w,h),'#f4f6f2');d=ImageDraw.Draw(bg);u=12
    for yy in range(0,h,u):
        for xx in range(0,w,u):
            if (xx//u+yy//u)%2:d.rectangle([xx,yy,xx+u-1,yy+u-1],fill='#e5eae2')
    bg.paste(art,((w-art.width)//2,(h-art.height)//2),art);canvas.paste(bg,(x,y))
def sheet(items,path,title):
    cw,ch,pad=315,214,24
    canvas=Image.new('RGB',(3*cw+4*pad,119+len(items)*(ch+64)),'#fffef9')
    d=ImageDraw.Draw(canvas);d.text((pad,15),title,font=font(28),fill='#193d31')
    for i,heading in enumerate(['原始素材','旧版普通转换 · 22×22','高清像素还原 · 22×22']):
        d.text((pad+i*(cw+pad),70),heading,font=font(19),fill='#345446')
    for j,item in enumerate(items):
        key=item['key'];top=103+j*(ch+64)
        for i,p in enumerate([root/item['file'],out/'before'/f'{key}.png',out/'after'/f'{key}.png']):
            panel(canvas,Image.open(p),pad+i*(cw+pad),top,cw,ch,i>0)
        d.text((pad,top+ch+7),f"{names[key]}   {item['width']} × {item['height']}",font=font(16),fill='#345446')
        d.text((pad+2*(cw+pad),top+ch+7),outputs[key]['metrics'].split(' · 逐')[0],font=font(15),fill='#345446')
    canvas.save(path)
sheet(sources,out/'six-samples.png','六类素材的实际浏览器转换对照')
sheet(sources[:1],out/'chick-comparison.png','小鸡原图与两种 22×22 转换结果')
src=np.asarray(Image.open(out/'sources/chick.png').convert('RGBA'))
ys,xs=np.where(src[:,:,3]>=8);trim=[int(xs.min()),int(ys.min()),int(xs.max()-xs.min()+1),int(ys.max()-ys.min()+1)]
def sample(path,rect,x,y):
    l,t,w,h=rect;unit=max(w,h)/22;ox=l+(w-22*unit)/2;oy=t+(h-22*unit)/2
    col,row=math.floor((x-ox)/unit),math.floor((y-oy)/unit)
    return dict(cell=[col,row],rgb='#'+bytes(Image.open(path).convert('RGBA').getpixel((col,row))[:3]).hex())
rows=[]
for region,x,y in [('腮红',585,535),('嘴巴',312,530),('翅膀',744,716),('眼部深色',485,444)]:
    color='#'+bytes(src[y,x,:3]).hex()
    before=sample(out/'before/chick.png',[0,0,1261,1247],x,y)
    after=sample(out/'after/chick.png',trim,x,y)
    for s in [before,after]:s['deltaE00ToSource']=round(delta_e2000(lab(color),lab(s['rgb'])),3)
    rows.append(dict(region=region,sourceCoordinate=[x,y],sourceRGB=color,before=before,after=after))
(out/'chick-regions.json').write_text(json.dumps(dict(trim=trim,samples=rows),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
