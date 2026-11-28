"""Forest batch: original semantic pixel drawings on separately planned native grids.

No bitmap scaling, random padding or palette substitution of a common silhouette.
Each animal has characteristic anatomical construction; native body/head/limb
measurements and detail density are specified separately for 22, 26 and 28.
"""
from PIL import Image, ImageDraw
from collections import Counter
from pathlib import Path
import json

PALETTE=['#101E36','#FFF5E1','#E58116','#8174D7','#1CC3AD','#F93665']
D,C,O,V,T,P=range(6)
ROOT=Path(__file__).resolve().parent.parent
ANIMALS={a['animalId']:a for a in json.loads((ROOT/'art-tools/source-data/animals.json').read_text(encoding='utf-8-sig'))['animals'] if a['categoryId']=='forest' and a['animalId'] not in ('animal-forest-001','animal-forest-010')}

# Native layout measurements: head extent, shoulder height, belly, foot baseline,
# and tail breadth are deliberately different rather than rescaled bitmaps.
GRIDS={22:dict(n=22,r=21,h=11,neck=8,shoulder=7,belly=18,foot=21,limb=4,ear=4,detail=2),
       26:dict(n=26,r=25,h=13,neck=9,shoulder=8,belly=21,foot=25,limb=5,ear=5,detail=3),
       28:dict(n=28,r=27,h=14,neck=10,shoulder=8,belly=23,foot=27,limb=5,ear=5,detail=3)}
KINDS={2:'brown-bear',3:'moon-bear',4:'wolf',5:'sika-deer',6:'moose',7:'squirrel',8:'hedgehog',9:'boar',11:'red-panda',12:'raccoon',13:'badger',14:'lynx',15:'tiger',16:'golden-monkey',17:'sloth',18:'koala',19:'orangutan',20:'owl',21:'woodpecker',22:'hornbill',23:'chameleon',24:'pangolin',25:'tapir'}
def parameters(animalId,size):
    if animalId not in ANIMALS or size not in GRIDS: raise ValueError('Unknown forest animal or native grid')
    p=dict(GRIDS[size]);p.update(animalId=animalId,name=ANIMALS[animalId]['name'],kind=KINDS[int(animalId[-3:])],nativePlan=f'{size}-independent-grid')
    # Native composition correction: generous haunch/tail subjects use an inset
    # right and lower outline on M/L. No finished bitmap is resized or eroded.
    k=int(animalId[-3:])
    if size>22 and k in (3,7,11,12,16,17,18,20):p['r']-=2
    if size>22 and k in (8,15,24):p['r']-=1
    if size==26 and k in (6,14):p['r']-=1
    if size==26 and k==15:p['r']-=1
    return p

class Art:
    def __init__(self,n):
        self.n=n;self.im=Image.new('RGBA',(n,n),(0,0,0,0));self.p=ImageDraw.Draw(self.im)
    def poly(self,pts,c,outline=True):self.p.polygon(pts,fill=PALETTE[c],outline=PALETTE[D] if outline else None)
    def rect(self,box,c,outline=False):self.p.rectangle(box,fill=PALETTE[c],outline=PALETTE[D] if outline else None)
    def oval(self,box,c,outline=True):self.p.ellipse(box,fill=PALETTE[c],outline=PALETTE[D] if outline else None)
    def line(self,pts,c,w=1):self.p.line(pts,fill=PALETTE[c],width=w)
    def eye(self,x,y):self.rect((x,y,x+1,y+1),D);self.rect((x,y,x,y),C)
    def paw(self,x,y,w=4,c=T):self.rect((x,y-2,x+w,y+2),c,True)
    def fill_inside(self,pts,c):
        """A named anatomical marking, clipped to the existing animal alpha."""
        layer=Image.new('RGBA',self.im.size,(0,0,0,0));p=ImageDraw.Draw(layer);p.polygon(pts,fill=PALETTE[c]);
        layer.putalpha(Image.composite(layer.getchannel('A'),Image.new('L',self.im.size),self.im.getchannel('A')));self.im.alpha_composite(layer);self.p=ImageDraw.Draw(self.im)

def quad(a,p,body=O,head=O,head_shift=0):
    r,h,s,b=p['r'],p['h'],p['shoulder'],p['belly']
    a.poly([(2,s+2),(5,s),(r-5,s),(r-2,s+2),(r-1,b-2),(r-3,b+1),(h-2,b+1),(4,b),(1,b-4)],body)
    a.oval((0,2+head_shift,h+1,h+3+head_shift),head)
    for x in (3,h-1,r-6):
        a.rect((x,b-2,x+p['limb']-1,p['foot']),body,True);a.paw(x,p['foot']-2,p['limb']-1)

def upright(a,p,body=O):
    r,h=p['r'],p['h']
    a.oval((1,h-3,r-1,r),body)
    a.oval((2,1,r-3,h+5),body)
    a.paw(3,r-2,p['limb']+1);a.paw(r-p['limb']-5,r-2,p['limb']+1)

def draw(animalId,size):
    p=parameters(animalId,size);n,r,h,b,s,e=size,p['r'],p['h'],p['belly'],p['shoulder'],p['ear'];k=int(animalId[-3:]);a=Art(size)
    if k==2: # broad-shouldered quadrupedal brown bear
        quad(a,p);a.oval((0,0,e+3,e+3),O);a.oval((h-3,0,h+2,e+2),O)
        a.oval((1,1,e+1,e+1),P,False);a.oval((h-2,1,h+1,e),P,False)
        a.oval((1,h-5,h-3,h+1),C);a.oval((2,h-5,5,h-3),D,False)
        a.fill_inside([(h+2,s+4),(r-1,s+3),(r-1,b+1),(h+3,b-1)],V)
        a.fill_inside([(3,h+1),(h,h+1),(h-2,b-1),(5,b-2)],C);a.eye(4,6);a.eye(h-2,6)
    elif k==3: # upright moon bear; crescent chest and broad paw pads
        upright(a,p,D);a.oval((1,0,e+5,e+5),D);a.oval((r-e-6,0,r-1,e+4),D)
        a.oval((3,1,e+3,e+2),V,False);a.oval((r-e-4,1,r-3,e+2),V,False)
        a.oval((3,h-4,h+3,h+2),C);a.oval((3,h-5,10,h-1),O,False)
        a.poly([(3,h+2),(8,h+4),(h+2,h+4),(r-3,h+1),(r-5,h+6),(h,h+8),(5,h+6)],C,False)
        a.oval((0,h+2,6,b+1),T);a.oval((r-6,h+2,r,b+1),T)
        a.oval((1,h+4,5,b),P,False);a.oval((r-5,h+4,r-1,b),P,False)
        a.eye(6,6);a.eye(h+2,6);a.rect((h-3,h-2,h-1,h-1),D)
    elif k==4: # wolf: tall pointed ears, long snout and hanging brush tail
        quad(a,p,V,V);a.poly([(1,6),(2,0),(7,4)],V);a.poly([(h-5,4),(h-2,0),(h+1,7)],V)
        a.poly([(2,3),(3,1),(5,4)],O,False);a.poly([(h-4,3),(h-2,1),(h,6)],O,False)
        a.poly([(1,7),(6,6),(h-2,h),(8,h+3),(1,h+2),(0,h)],C)
        a.poly([(r-4,s),(r,s+4),(r,b),(r-3,b+3),(r-5,b),(r-4,h+2)],V)
        a.fill_inside([(4,h+3),(h,h),(h+3,b),(6,b)],C)
        a.poly([(4,h+1),(9,h+1),(10,h+4),(5,h+4)],P,False)
        a.fill_inside([(h+5,s+3),(r-5,s+3),(r-6,s+6),(h+3,s+6)],O);a.eye(6,6);a.rect((0,h-2,2,h),D)
    elif k in (5,6): # compact cervids; differentiated branched/palmate antlers
        quad(a,p,O,O,2);a.oval((2,5,h+1,h+8),O)
        if k==5:
            a.line([(3,6),(3,1),(1,0)],V,3);a.line([(3,3),(6,0)],V,2)
            a.line([(h-2,6),(h-1,1),(h+2,0)],V,3);a.line([(h-1,3),(h-4,0)],V,2)
            a.poly([(0,5),(4,4),(6,7),(2,9)],P);a.poly([(h-2,6),(h+3,4),(h+3,8),(h,10)],P)
            for x,y in [(h+2,s+3),(r-5,s+2),(h+4,b-5),(r-4,b-3)]:a.oval((x,y,x+2,y+2),C,False)
        else:
            a.poly([(1,6),(0,2),(2,2),(2,0),(4,0),(5,3),(7,1),(7,5),(5,7)],V)
            a.poly([(h-1,6),(h-2,1),(h,0),(h+1,3),(h+3,0),(h+5,0),(h+5,4),(h+2,7)],V)
            a.poly([(1,7),(4,5),(5,8),(2,10)],P,False);a.poly([(h-1,7),(h+3,6),(h+2,9),(h,10)],P,False)
            a.oval((1,h-2,h-2,h+7),C);a.fill_inside([(h+2,s),(h+6,s-2),(r-3,s+3),(r-5,s+7)],O)
        a.oval((1,h-1,h-2,h+4),C);a.fill_inside([(h,h+4),(h+3,h+2),(r-5,b),(h,b+2)],C)
        a.eye(5,8);a.eye(h-2,8);a.rect((2,h+1,4,h+2),D)
    elif k==7: # squirrel: upright double-curved bushy tail and clasped forepaws
        a.oval((r//2,0,r,r-3),O);a.oval((r//2+3,3,r-2,h+1),C)
        a.oval((1,s,r-5,r),O);a.oval((0,3,h+2,h+5),O)
        a.poly([(1,5),(2,0),(6,4)],P);a.poly([(h-3,4),(h,1),(h+1,7)],P)
        a.oval((4,h,r-7,r-3),C);a.oval((1,h+1,8,b+1),V);a.oval((7,h+4,h+2,b+1),T)
        a.paw(2,r-2,6);a.paw(h-1,r-2,5);a.eye(4,7);a.eye(h-2,7);a.oval((4,h-2,8,h+1),P)
    elif k==8: # hedgehog: scalloped armored dome and extended pale face
        a.poly([(2,8),(3,4),(5,5),(6,1),(9,3),(11,0),(14,3),(17,1),(18,4),(r-1,4),(r-2,7),(r,9),(r-1,b),(r-5,r-1),(6,r-1),(2,b)],V)
        a.poly([(3,9),(6,6),(h,8),(h+2,h+3),(7,b+1),(1,b),(0,h+2)],C)
        a.fill_inside([(h,4),(h+4,3),(h+7,7),(h+3,9)],O)
        a.fill_inside([(h+2,h),(r-2,h-2),(r-2,b-1),(h+4,b)],O)
        a.oval((5,6,9,10),P);a.oval((4,h+3,9,b),P,False)
        a.paw(2,r-3,5);a.paw(r-9,r-3,5);a.eye(5,h-1);a.rect((0,h+2,2,h+4),D)
        a.line([(h+2,5),(h+4,8),(h+7,6)],D);a.line([(h+4,h+2),(h+6,h+5),(r-3,h+3)],D)
    elif k==9: # boar: ridge bristles, barrel chest, round snout and visible tusks
        quad(a,p,V,V);a.poly([(3,s),(5,1),(7,4),(10,1),(12,4),(h+3,3),(h+5,6),(r-4,6),(r-3,s+2)],O)
        a.oval((0,s,h,h+7),V);a.poly([(2,s),(3,3),(7,6)],P);a.poly([(h-3,s),(h-1,4),(h+1,s+2)],P)
        a.oval((0,h-1,7,h+6),P);a.rect((1,h+1,2,h+3),D);a.rect((5,h+1,6,h+3),D)
        a.poly([(7,h+5),(8,h-1),(10,h+3),(9,h+7)],C);a.poly([(1,h+4),(1,h),(0,h+2),(0,h+6)],C)
        a.fill_inside([(h+2,h+1),(r-3,h),(r-4,b),(h+2,b+1)],C);a.eye(8,s+2)
    elif k in (11,12): # red panda / raccoon: two distinct masks and tail contours
        tail_top=1 if k==11 else 4
        a.oval((r//2,tail_top,r,r-2),O if k==11 else V)
        for yy in range(tail_top+3,r-1,5 if size==22 else 6):a.fill_inside([(r//2,yy),(r,yy-2),(r,yy+1),(r//2,yy+3)],C if k==11 else D)
        a.oval((1,s,r-6,r),O if k==11 else V);a.oval((0,2,h+3,h+5),O if k==11 else C)
        a.poly([(1,5),(2,0),(6,3)],C);a.poly([(h-1,3),(h+3,0),(h+3,7)],C)
        a.poly([(2,4),(3,1),(5,4)],P,False);a.poly([(h,3),(h+2,1),(h+2,5)],P,False)
        if k==11:
            a.oval((1,6,6,h),C,False);a.oval((h-2,6,h+2,h),C,False);a.oval((4,h-1,h-1,h+3),P)
            a.fill_inside([(3,h+5),(h,h+4),(h+2,b),(6,r-2)],V)
        else:
            a.poly([(1,6),(h+2,6),(h+2,9),(h-2,h),(7,9),(1,10)],D,False)
            a.oval((3,h-1,h,h+4),O);a.fill_inside([(4,h+5),(h+1,h+4),(h+1,b+1),(5,b)],C)
            a.oval((3,h+6,8,b+1),P,False)
        a.paw(2,r-2,5);a.paw(h-2,r-2,5);a.eye(4,7);a.eye(h,7);a.rect((h//2,h,h//2+2,h+1),D)
    elif k==13: # badger: broad low back, tapered head with unmistakable stripes
        a.oval((1,2,r,r-2),V);a.poly([(0,h),(2,6),(8,4),(h+1,9),(h,h+7),(6,b+1),(0,b)],C)
        a.fill_inside([(4,7),(6,5),(9,7),(5,h+5),(1,b),(1,h+4)],D)
        a.fill_inside([(9,8),(h,9),(h,h+4),(7,b),(6,h+3)],D)
        a.oval((4,2,10,8),P);a.oval((h,4,h+5,10),P)
        a.fill_inside([(h+3,6),(r-2,8),(r-2,h),(h+3,h+2)],O)
        a.paw(3,r-3,5);a.paw(r-8,r-3,5);a.eye(5,h-1);a.oval((0,h+4,3,h+7),D)
    elif k==14: # lynx: tall tufted ears, cheek ruff, long limbs and short bobtail
        quad(a,p,O,O);a.poly([(0,5),(2,0),(4,3),(6,2),(7,6)],O);a.poly([(h-4,5),(h-2,1),(h,0),(h+1,7)],O)
        a.line([(2,0),(2,2)],D,2);a.line([(h,0),(h-1,3)],D,2)
        a.poly([(2,3),(4,4),(3,6)],P,False);a.poly([(h-2,3),(h,2),(h,6)],P,False)
        a.poly([(0,8),(4,8),(5,h+2),(1,h+4),(2,h),(0,h+1)],C)
        a.poly([(h-1,8),(h+2,7),(h+2,h+3),(h-2,h+2)],C)
        a.oval((4,h-3,h-2,h+2),P);a.oval((r-4,s-2,r,s+3),D)
        a.fill_inside([(h+3,s+3),(r-4,s+2),(r-3,b),(h+2,b)],V)
        a.eye(4,7);a.eye(h-2,7);a.rect((h//2,h,h//2+1,h+1),D)
    elif k==15: # tiger: hooked tail and coherent flank stripes
        a.line([(r-4,s+4),(r-1,s),(r-1,2),(r-4,1)],D,4);a.line([(r-4,s+3),(r-1,s),(r-1,3)],O,2)
        quad(a,p,O,O);a.oval((1,0,6,5),D);a.oval((h-3,0,h+2,5),D);a.oval((2,1,5,4),P,False);a.oval((h-2,1,h+1,4),P,False)
        for x in (h+2,h+6,r-3):a.fill_inside([(x,s+1),(x+2,s+1),(x+1,b-4),(x-1,b-2)],D)
        a.oval((2,h-4,h-1,h+2),C);a.fill_inside([(5,h+2),(h+1,h+3),(h+2,b),(5,b)],C)
        a.fill_inside([(r-6,b-5),(r-2,b-6),(r-2,b+2),(r-6,b+1)],V)
        a.eye(4,6);a.eye(h-2,6);a.oval((5,h-3,8,h),P)
    elif k in (16,17,18,19): # individually constructed primate / sloth / koala poses
        if k==16: # golden snub-nosed monkey: long curled tail and blue facial mask
            a.oval((r-8,2,r,h+5),O);a.oval((r-6,5,r-2,h+1),C)
            a.oval((2,s,r-4,r),O);a.oval((0,0,h+5,h+4),O)
            a.oval((2,3,h+3,h+2),T);a.oval((4,h-3,h+1,h+2),P)
            a.oval((1,h+1,7,r-2),V);a.oval((h+2,h+1,h+7,r-2),V)
            a.oval((7,h+4,h+1,b+1),C);a.paw(1,r-2,6);a.paw(h-1,r-2,6);a.eye(5,7);a.eye(h,7)
        elif k==17: # sloth seated, long embracing arms, facial tear stripes and claws
            a.oval((1,3,r-1,r),V);a.oval((2,1,r-3,h+4),C)
            a.poly([(3,5),(7,4),(10,8),(6,h+1),(2,9)],D,False);a.poly([(r-9,4),(r-4,5),(r-3,9),(r-7,h+1),(r-10,8)],D,False)
            a.oval((6,h-3,r-7,h+2),O);a.oval((5,h+4,r-5,r-3),C)
            a.line([(2,h),(2,b),(7,b+2),(h+1,b-2)],V,5);a.line([(r-2,h),(r-2,b),(r-7,b+2),(h,b-2)],V,5)
            a.oval((3,b-2,9,b+3),P);a.oval((r-10,b-2,r-4,b+3),P)
            a.oval((2,h,6,h+3),P,False);a.oval((r-7,h,r-3,h+3),P,False)
            a.paw(4,r-2,5);a.paw(r-10,r-2,5);a.eye(6,7);a.eye(r-7,7)
        elif k==18: # koala: oversized round fluffy ears, long oval nose, sitting hug
            a.oval((2,s,r-2,r),V);a.oval((0,0,h-2,h-1),V);a.oval((h,0,r,h),V)
            a.oval((2,2,h-4,h-3),P,False);a.oval((h+2,2,r-2,h-2),P,False)
            a.oval((3,3,r-4,h+6),C);a.oval((h-3,6,h+2,h+3),D)
            a.oval((5,h+4,r-5,r-3),O);a.oval((0,h+3,6,b+2),V);a.oval((r-7,h+3,r-1,b+2),V)
            a.oval((h-5,h+3,h+3,r-2),O)
            a.paw(2,r-3,6);a.paw(r-9,r-3,6);a.eye(5,7);a.eye(r-6,7)
        else: # orangutan: very long angular arms, small legs, cheek pads and mane
            a.oval((4,2,r-5,r-1),O);a.poly([(5,6),(1,9),(0,b),(3,r-1),(7,r-2),(6,h+1),(8,8)],O)
            a.poly([(r-6,6),(r-2,8),(r,18),(r-1,r-1),(r-6,r-2),(r-5,h),(r-8,8)],O)
            a.oval((5,1,r-6,h+3),O);a.oval((6,4,r-7,h+2),C);a.oval((7,h-4,r-8,h+3),P)
            a.oval((2,7,7,h+5),V);a.oval((r-8,7,r-3,h+5),V);a.oval((8,h+5,r-9,b+1),C)
            a.paw(1,r-3,5);a.paw(r-7,r-3,5);a.eye(8,6);a.eye(r-9,6)
    elif k==20: # owl: upright full disk, two huge eyes, wings, ear tufts
        a.oval((0,3,r,r),V);a.poly([(1,6),(1,0),(7,4),(r-7,4),(r-1,0),(r-1,7)],V)
        a.oval((2,4,h,h+5),C);a.oval((h-2,4,r-2,h+5),C)
        a.oval((4,6,h-2,h+1),D);a.oval((h,6,r-4,h+1),D);a.eye(6,7);a.eye(h+2,7)
        a.poly([(h-3,h),(h+2,h),(h,h+5)],O);a.oval((5,h+5,r-5,r-2),O)
        a.poly([(1,h),(5,h+2),(5,r-3),(1,b)],T);a.poly([(r-1,h),(r-5,h+2),(r-5,r-3),(r-1,b)],T)
        a.oval((4,h+2,8,h+5),P,False);a.oval((r-9,h+2,r-5,h+5),P,False)
        a.paw(6,r-2,4,O);a.paw(r-11,r-2,4,O)
    elif k==21: # woodpecker: spiked red crest, long pointed beak, pale flank
        a.poly([(5,4),(8,0),(h+2,1),(h+5,5),(r-2,h),(r-1,r-4),(r-5,r),(5,r-2),(1,b),(2,h)],D)
        a.poly([(5,4),(8,1),(h+2,2),(h+3,5)],P,False)
        a.oval((3,4,h+3,h+4),C);a.poly([(4,7),(0,8),(0,10),(6,h)],O)
        a.poly([(h+1,h),(r-3,h+1),(r-2,r-3),(h+2,r-1),(h-2,b)],V)
        a.poly([(5,h+3),(h,h+1),(h+2,b+1),(8,r-3),(4,b)],C)
        a.poly([(r-7,h+5),(r-3,h+4),(r-2,b),(r-6,b+1)],T,False)
        a.paw(5,r-3,4,O);a.paw(h,r-3,4,O);a.eye(7,7)
    elif k==22: # hornbill: oversized two-level casque and curved bill
        a.oval((3,s,r-2,r),D);a.oval((3,3,h+4,h+5),D)
        a.poly([(1,5),(4,1),(h+2,1),(h+5,4),(h+3,7),(3,7)],P)
        a.poly([(1,7),(h+4,5),(h+7,8),(h+4,h+1),(5,h+1),(1,h-1),(0,8)],O)
        a.line([(2,h-2),(h+3,h-2),(h+5,9)],D)
        a.oval((6,h+1,h+4,b+1),C);a.poly([(h+2,h),(r-3,h-1),(r-1,b),(r-4,r-2),(h+2,b)],V)
        a.fill_inside([(h+5,b-3),(r-1,b-5),(r-1,b-1),(h+5,b+1)],T)
        a.paw(5,r-2,5,O);a.paw(r-10,r-2,5,O);a.eye(5,6)
    elif k==23: # chameleon: domed back, casque, grasping toes and coiled tail
        a.oval((r//2,7,r,r),T);a.oval((r//2+3,h,r-3,r-4),C)
        a.oval((1,3,r-4,b+1),T);a.poly([(0,8),(3,2),(8,0),(h+1,6),(h,h+3),(3,h+5),(0,h+1)],T)
        a.poly([(3,3),(8,1),(h,6),(7,7)],V);a.oval((2,6,9,13),C);a.eye(5,8)
        a.fill_inside([(h+1,7),(r-6,7),(r-4,h+2),(h,h+1)],O)
        a.fill_inside([(3,h+4),(h+3,h+2),(h+4,b),(5,b+2)],P)
        a.line([(0,h+1),(7,h+1)],D);a.paw(2,b+1,5);a.paw(h-1,b+1,5)
    elif k==24: # pangolin: layered plate rows, pointed snout and long tapered tail
        a.poly([(0,h+1),(2,8),(5,4),(10,2),(h+4,2),(r-2,5),(r,10),(r-1,b),(r-4,r-1),(h+3,r),(h,b),(5,b+2),(1,b)],O)
        a.poly([(0,h+1),(4,h-3),(8,h-2),(9,h+3),(4,b),(0,b-1)],C)
        a.poly([(h+3,b-2),(r-2,h),(r,b),(r-4,r),(h,r-1)],V)
        for y in (5,9,13) if size==22 else (5,10,15):
            a.fill_inside([(9,y),(h+4,y-1),(r-3,y+1),(r-5,y+3),(h+2,y+2),(8,y+3)],V if y!=9 and y!=10 else T)
        a.oval((6,h-1,10,h+3),P,False);a.paw(3,b,5);a.paw(h-1,b+1,5);a.eye(4,h+1);a.rect((0,h+3,1,h+5),D)
    elif k==25: # tapir: barrel body, white saddle and bent prehensile snout
        quad(a,p,D,D);a.oval((1,1,h+1,h+5),D);a.oval((2,0,7,5),D);a.oval((h-3,0,h+2,5),D)
        a.oval((3,1,6,4),P,False);a.oval((h-2,1,h+1,4),P,False)
        a.fill_inside([(h,s),(r-6,s),(r-6,b+1),(h-1,b+1)],C)
        a.poly([(0,h-2),(5,h-3),(7,h),(5,h+5),(3,h+7),(0,h+6)],V)
        a.fill_inside([(h+1,s+4),(r-7,s+4),(r-7,s+8),(h+1,s+8)],O)
        a.fill_inside([(4,h+5),(8,h+3),(10,b),(5,b)],O)
        a.oval((r-6,s+3,r-2,s+7),P,False);a.eye(6,6)
    if k in (5,6,15):
        # Far and near hooves remain visible in front of flank/neck markings.
        for x in (3,h-1,r-6):a.paw(x,p['foot']-2,p['limb']-1)
    return a.im

def audit():
    from color_science import palette_metrics
    from validate_library import inspect_png
    dest=ROOT/'art-tools/batches/forest';(dest/'native').mkdir(parents=True,exist_ok=True)
    report={'batch':'forest','expectedAnimals':23,'method':'Native semantic anatomy drawings, independent grid layouts; no bitmap scaling','animals':[]}
    thumbs=[]
    for aid,animal in ANIMALS.items():
        row={'animalId':aid,'name':animal['name'],'variants':{}}
        for size,label in [(22,'small'),(26,'medium'),(28,'large')]:
            im=draw(aid,size);folder=dest/'native'/aid;folder.mkdir(exist_ok=True);file=folder/f'{label}.png';im.save(file)
            stats,_=inspect_png(file,label);row['variants'][label]=stats
        report['animals'].append(row);thumbs.append((aid,draw(aid,28)))
    report['passed']=all(not s['errors'] and min(c['percentage'] for c in s['palette'])>=3 for row in report['animals'] for s in row['variants'].values())
    (dest/'native-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    for page in range(3):
        chosen=thumbs[page*8:(page+1)*8];sheet=Image.new('RGB',(1120,650),'#F5F5F1');pen=ImageDraw.Draw(sheet)
        for i,(aid,im) in enumerate(chosen):
            x=(i%4)*280;y=(i//4)*325;zoom=im.resize((252,252),Image.Resampling.NEAREST);sheet.paste(zoom,(x+14,y+30),zoom);pen.text((x+14,y+10),aid,fill='#101E36')
            counts=Counter(px for px in im.getdata() if px[3]);pen.text((x+14,y+290),f'{sum(counts.values())} pixels / {len(counts)} colors',fill='#101E36')
        sheet.save(dest/f'contact-{page+1}.png')
    for row in report['animals']:
        print(row['animalId'], [(key,s['effectivePixels'],round(min(c['percentage'] for c in s['palette']),1),s['errors']) for key,s in row['variants'].items()])
    print('PASSED',report['passed'])
    return report
if __name__=='__main__':audit()
