"""Slice transparent artwork, export display textures and derive review thumbnails."""
from pathlib import Path
import json, sys, colorsys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT=Path(__file__).resolve().parents[1]
A=OUT/'assets'
M=OUT/'art/masters'
S=Path(sys.argv[1])
A.mkdir(exist_ok=True)
def trim(im):
    a=np.asarray(im.getchannel('A'))
    mask=a>50
    x=np.flatnonzero(mask.sum(0)>max(1,im.height*.002));y=np.flatnonzero(mask.sum(1)>max(1,im.width*.002))
    if not len(x) or not len(y): return im
    return im.crop((max(0,int(x.min())-3),max(0,int(y.min())-3),min(im.width,int(x.max())+4),min(im.height,int(y.max())+4)))
def export(im,name,limit=560):
    im=im.copy();im.thumbnail((limit,limit),Image.Resampling.LANCZOS)
    im.save(A/(name+'.webp'),quality=94,method=5)
def atlas(file,cols,rows,names,limit):
    im=Image.open(M/(file+'.png')).convert('RGBA')
    alpha=np.asarray(im.getchannel('A'))>48
    def cuts(size,count,profile):
        cuts=[0]
        for i in range(1,count):
            b=i*size/count; radius=size/count*.11
            items=np.arange(round(b-radius),round(b+radius))
            best=min(items,key=lambda x:(profile[x],abs(b-x)))
            cuts.append(int(best))
        return cuts+[size]
    xs=cuts(im.width,cols,alpha.sum(0));ys=cuts(im.height,rows,alpha.sum(1))
    objs={}
    for i,name in enumerate(names):
        x,y=i%cols,i//cols
        tile=trim(im.crop((xs[x],ys[y],xs[x+1],ys[y+1])))
        export(tile,name,limit);objs[name]=tile
        if file=='chick':
            layers=OUT/'art/layers';layers.mkdir(exist_ok=True);tile.save(layers/(name+'.png'))
    return objs
parts=atlas('chick',3,3,['head','torso','crest','eyes','beak','wing','foot','tail','cube'],600)
atlas('props',2,2,['undo','extra','grab','net'],280)
atlas('feedback',2,2,['ribbon','lifering','heart','open-album'],510)
atlas('ui',3,2,['bolt','club','book','settings','map','album'],210)
for f,size in [('logo',1000),('island',1000),('sky',1150)]:
    im=Image.open(M/(f+'.png'));export(trim(im.convert('RGBA')) if f!='sky' else im,f,size)
shells=atlas('shells',2,2,['closed','opened','base','rescuebase'],430)
palette=['#101e36','#e58116','#f93665','#8174d7','#fff5e1','#1cc3ad']
for name in ['closed','opened']:
    im=shells[name]; raw=np.array(im); hsv=np.asarray(im.convert('RGB').convert('HSV')).astype(float)/255
    mask=np.clip((hsv[:,:,0]-.33)/.10,0,1)*np.clip((.66-hsv[:,:,0])/.10,0,1)*np.clip((hsv[:,:,1]-.13)/.24,0,1)
    for i,color in enumerate(palette):
        vals=tuple(int(color[j:j+2],16)/255 for j in (1,3,5));h,s,v=colorsys.rgb_to_hsv(*vals)
        new=hsv.copy();new[:,:,0]=h;new[:,:,1]=np.clip(s*(.4+.65*hsv[:,:,1]),0,1);new[:,:,2]=np.clip(v*(.30+.72*hsv[:,:,2]) + (hsv[:,:,2]**4)*(.32 if v<.5 else .12),0,1)
        colors=np.array(Image.fromarray((new*255).astype('uint8'),'HSV').convert('RGB'))
        dst=raw.copy();dst[:,:,:3]=raw[:,:,:3]*(1-mask[:,:,None])+colors*mask[:,:,None]
        export(Image.fromarray(dst),name+str(i),220)
# Independent soft contact shadow with no baked-in character.
shadow=Image.new('RGBA',(400,100));ImageDraw.Draw(shadow).ellipse((45,31,355,73),fill=(49,73,29,96))
shadow=shadow.filter(ImageFilter.GaussianBlur(12));export(shadow,'shadow',400);shadow.save(OUT/'art/layers/shadow.png')
gallery=A/'gallery';gallery.mkdir(exist_ok=True)
for animal in json.loads((OUT/'evidence/baseline.json').read_text('utf8'))['resources']:
    for source,ext in zip(animal['files'],['','-locked']):
        img=Image.open(S/source['path']);img.thumbnail((370,370),Image.Resampling.LANCZOS)
        img.save(gallery/(animal['id']+ext+'.webp'),quality=88,method=4)
