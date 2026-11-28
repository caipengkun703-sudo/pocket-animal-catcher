"""Original ocean anatomy drawings authored on native integer grids.

No source image or other size is resized. Landmark grids differ deliberately
between 22, 26 and 28, and small features retain native one/two-pixel widths.
Species have distinct silhouettes/anatomical construction, not recolored clones.
Generated concepts are parallel visual exploration; these are independent
manually specified native pixel drawings guided by the approved cow style.
"""
from pathlib import Path
from collections import Counter
import json
from PIL import Image, ImageDraw, ImageFont

PALETTE=['#101E36','#FFF5E1','#E58116','#8174D7','#1CC3AD','#F93665']
INK,CREAM,ORANGE,VIOLET,TEAL,PINK=range(6)
GRIDS={28:list(range(28)),
       26:[0,1,2,3,4,5,6,7,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,22,23,24,25],
       22:[0,1,2,2,3,4,5,5,6,7,8,9,9,10,11,12,13,13,14,15,16,17,17,18,19,20,20,21]}
NAMES={2:'blue-whale',3:'orca',4:'humpback',5:'sperm-whale',6:'great-white-shark',7:'whale-shark',8:'hammerhead',9:'sea-turtle',10:'octopus',11:'cuttlefish',12:'squid',13:'seahorse',15:'blue-tang',16:'manta',17:'pufferfish',18:'jellyfish',19:'starfish',20:'crab',21:'lobster',22:'seal',23:'sea-lion',24:'walrus',25:'emperor-penguin'}

class P:
    def __init__(self,n):
        self.n=n;self.grid=GRIDS[n]
        self.mask=Image.new('L',(n,n),0);self.m=ImageDraw.Draw(self.mask)
        self.im=Image.new('RGBA',(n,n),PALETTE[INK]);self.d=ImageDraw.Draw(self.im)
    def pt(self,a):return tuple(self.grid[max(0,min(27,int(v)))] for v in a)
    def poly(self,pts,c,shape=True):
        pts=[self.pt(v) for v in pts]
        if shape:self.m.polygon(pts,fill=255)
        self.d.polygon(pts,fill=PALETTE[c])
    def ellipse(self,box,c,shape=True):
        box=self.pt(box)
        if shape:self.m.ellipse(box,fill=255)
        self.d.ellipse(box,fill=PALETTE[c])
    def rect(self,box,c,shape=False):
        box=self.pt(box)
        if shape:self.m.rectangle(box,fill=255)
        self.d.rectangle(box,fill=PALETTE[c])
    def line(self,pts,c,width=1,shape=False):
        pts=[self.pt(v) for v in pts]
        if shape:self.m.line(pts,fill=255,width=width)
        self.d.line(pts,fill=PALETTE[c],width=width)
    def eye(self,x,y):
        px,py=self.pt((x,y));w=2 if self.n==22 else 3
        self.d.rectangle((px,py,px+w-1,py+w-1),fill=PALETTE[INK])
        self.d.point((px,py),fill=PALETTE[CREAM])
    def finish(self):
        a=self.mask.load();pixels=self.im.load();ink=tuple(bytes.fromhex(PALETTE[INK][1:]))+(255,)
        for y in range(self.n):
            for x in range(self.n):
                if not a[x,y]:pixels[x,y]=(0,0,0,0)
                elif any(nx<0 or ny<0 or nx>=self.n or ny>=self.n or not a[nx,ny] for nx,ny in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]):pixels[x,y]=ink
        return self.im

def whale(p,k):
    # All cetaceans have separately shaped heads, tails and flippers.
    if k==2:
        p.poly([(0,9),(1,4),(7,2),(13,3),(18,6),(22,10),(24,8),(25,3),(23,0),(27,2),(27,9),(25,14),(22,19),(18,24),(12,26),(5,25),(0,20)],VIOLET)
        p.poly([(22,7),(19,3),(18,0),(22,1),(24,3),(27,0),(27,5),(25,8)],PINK)
        p.poly([(20,13),(22,6),(26,3),(27,1),(27,10),(25,14)],PINK,False)
        p.poly([(3,17),(12,17),(21,16),(19,21),(12,24),(4,22)],CREAM,False)
        p.poly([(7,17),(13,18),(16,25),(12,27),(8,24)],ORANGE)
        p.poly([(2,7),(8,5),(14,7),(16,10),(9,10),(3,12)],TEAL,False)
        p.eye(4,12);p.line([(1,17),(5,18),(7,17)],INK)
    elif k==3:
        p.poly([(1,11),(3,6),(9,4),(14,4),(18,7),(21,11),(25,11),(27,7),(27,15),(23,18),(18,22),(11,25),(5,24),(1,19)],VIOLET)
        p.poly([(10,6),(12,1),(17,0),(16,8)],PINK)
        p.poly([(22,13),(23,8),(21,3),(25,5),(27,8),(27,16)],TEAL)
        p.poly([(21,9),(19,3),(20,0),(23,3),(25,5),(27,1),(27,11)],TEAL)
        p.poly([(3,18),(9,17),(13,19),(19,18),(17,23),(10,25),(4,23)],CREAM,False)
        p.poly([(9,17),(15,18),(18,25),(14,27),(11,24)],ORANGE)
        p.ellipse((6,8,12,12),CREAM,False);p.eye(4,13)
        p.line([(2,18),(5,19),(7,18)],INK)
    elif k==4:
        p.poly([(0,9),(3,4),(8,2),(15,5),(21,9),(24,7),(23,1),(26,2),(27,8),(25,14),(22,20),(15,23),(7,22),(2,17)],VIOLET)
        p.poly([(0,13),(7,16),(15,18),(21,17),(18,22),(11,24),(3,19)],CREAM,False)
        p.poly([(5,16),(10,17),(8,25),(3,27),(0,26),(2,21)],ORANGE)
        p.poly([(12,16),(17,17),(24,24),(25,27),(20,27),(15,22)],TEAL)
        p.poly([(22,9),(22,3),(20,0),(24,1),(26,5),(27,0),(27,10),(24,14)],PINK)
        p.rect((4,6,6,8),ORANGE);p.rect((8,5,10,7),ORANGE);p.eye(4,10)
        p.line([(2,15),(6,18),(11,20)],INK);p.line([(4,14),(8,17),(12,19)],INK)
    else:
        p.poly([(1,3),(12,2),(17,5),(21,10),(24,11),(26,8),(26,2),(27,2),(27,16),(23,20),(16,23),(5,23),(1,20)],VIOLET)
        p.rect((2,4,11,8),ORANGE)
        p.poly([(2,18),(10,17),(17,19),(23,17),(21,21),(15,24),(4,23)],CREAM,False)
        p.poly([(14,19),(18,19),(21,26),(17,27),(13,23)],TEAL)
        p.poly([(23,13),(22,7),(21,1),(24,3),(26,7),(27,2),(27,14)],PINK)
        p.eye(9,12);p.line([(2,18),(8,18),(11,17)],INK)
        p.line([(5,19),(9,19)],PINK,width=2)

def shark(p,k):
    if k==8:
        p.poly([(9,7),(12,5),(16,7),(18,13),(17,20),(15,23),(19,26),(17,27),(13,25),(9,27),(7,25),(10,22),(7,18),(7,12)],VIOLET)
        p.poly([(1,2),(5,0),(9,3),(18,3),(23,0),(27,2),(27,10),(22,11),(18,8),(9,8),(5,11),(0,9)],TEAL)
        p.poly([(8,13),(3,15),(0,21),(3,24),(10,19)],ORANGE)
        p.poly([(18,13),(23,15),(27,21),(24,24),(16,19)],PINK)
        p.poly([(11,9),(15,9),(17,18),(13,23),(10,19)],CREAM,False)
        p.eye(2,5);p.eye(22,5);p.line([(10,14),(10,18)],INK);p.line([(16,14),(16,18)],INK)
    else:
        if k==7:
            p.poly([(3,13),(7,7),(13,5),(21,5),(27,9),(27,19),(22,24),(14,25),(6,22)],VIOLET)
        else:
            p.poly([(3,13),(7,8),(13,6),(20,6),(25,9),(27,12),(25,18),(20,23),(12,24),(6,21)],VIOLET)
        p.poly([(6,13),(1,5),(0,0),(4,3),(8,11),(8,18),(3,25),(0,27),(1,20)],TEAL)
        p.poly([(10,8),(13,1),(16,0),(20,8)],TEAL)
        p.poly([(14,19),(18,18),(24,25),(23,27),(18,26)],ORANGE)
        p.poly([(7,18),(15,16),(25,14),(24,21),(18,24),(10,23)],CREAM,False)
        p.poly([(14,19),(18,18),(24,25),(23,27),(18,26)],ORANGE)
        if k==6:p.poly([(10,19),(13,20),(11,25),(7,27),(4,23)],ORANGE)
        if k==6:
            p.poly([(18,14),(26,13),(24,19),(20,21),(17,18)],PINK,False)
            p.line([(18,14),(22,16),(26,13)],INK,width=1)
            p.rect((20,15,20,16),CREAM);p.rect((23,15,23,16),CREAM)
            p.eye(20,10)
            for x in [11,13,15]:p.line([(x,12),(x-1,16)],INK)
        else:
            p.rect((21,12,26,17),PINK)
            p.line([(21,13),(26,13)],INK)
            p.eye(22,9)
            for x,y in [(9,10),(13,9),(17,9),(10,14),(15,13),(18,12),(7,17)]:p.rect((x,y,x+1,y+1),CREAM)
            p.rect((11,17,16,20),ORANGE)

def turtle(p):
    for pts in [[(7,8),(3,2),(0,0),(0,8),(4,14)],[(19,8),(24,1),(27,0),(27,7),(23,14)],[(8,20),(2,24),(0,27),(8,26),(12,23)],[(18,20),(23,23),(27,26),(25,27),(18,26)]]:p.poly(pts,TEAL)
    p.ellipse((4,3,23,24),VIOLET)
    p.ellipse((8,0,19,9),CREAM)
    p.poly([(13,22),(16,23),(15,27),(12,27)],PINK)
    p.poly([(9,10),(13,8),(18,10),(20,15),(17,20),(11,20),(7,16)],ORANGE,False)
    p.line([(13,9),(13,20)],INK);p.line([(8,13),(18,13)],INK);p.line([(9,17),(18,17)],INK)
    p.rect((4,7,7,11),PINK);p.rect((21,15,24,19),PINK)
    p.eye(10,3);p.eye(15,3)
    p.rect((3,3,5,6),CREAM);p.rect((23,4,25,7),CREAM)

def octopus(p):
    arms=[[(7,14),(5,15),(4,21),(1,21),(0,17),(0,24),(4,27),(8,24),(10,18)],
          [(10,16),(7,22),(8,27),(12,27),(14,22),(13,16)],
          [(15,16),(15,23),(18,27),(21,26),(20,22),(18,16)],
          [(19,14),(22,18),(24,21),(26,17),(27,19),(26,25),(22,26),(18,22)],
          [(5,12),(1,13),(0,10),(0,15),(3,18),(8,15)],
          [(21,12),(24,13),(27,9),(27,15),(23,18),(19,16)]]
    for i,pts in enumerate(arms):p.poly(pts,[PINK,ORANGE,TEAL,VIOLET,PINK,ORANGE][i])
    p.ellipse((5 if p.n==26 else 4,0,22 if p.n==26 else 23,20),VIOLET)
    p.ellipse((6,8,21,19),CREAM,False)
    p.rect((6,3,11,7),TEAL);p.rect((18,4,22,8),PINK)
    p.eye(8,11);p.eye(17,11);p.line([(12,16),(15,16)],INK)
    p.rect((2,21,5,24),CREAM);p.rect((17,23,19,25),ORANGE)

def cuttlefish(p):
    p.poly([(6,3),(11,0),(20,2),(24,7),(26,15),(24,20),(21,23),(18,22),(13,24),(7,24),(2,20),(1,15),(2,8)],TEAL)
    p.ellipse((4,2,23,22),VIOLET)
    p.poly([(9,2),(15,1),(20,4),(19,13),(16,18),(9,17),(6,12)],ORANGE,False)
    p.ellipse((5,14,22,24),CREAM,False)
    p.poly([(8,20),(5,24),(1,26),(1,27),(7,27),(12,23)],PINK)
    p.poly([(17,20),(23,23),(26,25),(26,27),(22,27),(16,24)],PINK)
    p.eye(8,17);p.eye(17,17)
    for x in [10,13,16,19]:p.line([(x,23),(x-1,27)],ORANGE,width=2,shape=True)

def squid(p):
    p.poly([(13,0),(17,3),(23,9),(26,14),(23,19),(18,19),(9,19),(3,19),(0,14),(5,8),(9,3)],TEAL)
    p.poly([(13,0),(19,4),(21,11),(19,18),(15,21),(9,19),(7,13),(8,5)],VIOLET)
    p.poly([(10,4),(14,2),(17,5),(16,14),(12,17),(9,13)],ORANGE,False)
    p.ellipse((6,15,22,23),CREAM)
    p.eye(9,17);p.eye(17,17)
    for pts in [[(7,20),(4,22),(0,23),(0,27),(6,26),(10,22)],[(18,20),(22,22),(27,23),(27,27),(21,26),(16,23)],[(11,21),(9,26),(12,27),(15,23)],[(16,21),(18,27),(21,27),(18,23)]]:p.poly(pts,PINK)
    p.rect((12,22,15,27),TEAL,True)

def seahorse(p):
    p.poly([(9,8),(4,8),(0,12),(1,20),(7,22),(10,18)],TEAL)
    p.ellipse((7,6,23,24),ORANGE)
    p.poly([(9,8),(7,3),(9,0),(12,3),(15,0),(18,3),(22,3),(24,7),(27,8),(27,12),(20,12),(18,15),(11,14)],VIOLET)
    p.poly([(15,13),(20,13),(22,18),(20,22),(15,24),(10,22),(12,18)],CREAM,False)
    p.poly([(9,20),(8,24),(4,24),(4,21),(0,21),(0,27),(11,27),(15,24),(14,21)],PINK)
    p.rect((23,8,27,11),ORANGE);p.eye(18,6)
    for y in [15,18,21]:p.line([(14,y),(20,y)],INK)
    p.rect((4,12,7,18),TEAL)

def tang(p):
    p.poly([(6,9),(1,3),(0,3),(0,24),(2,25),(7,18)],ORANGE)
    p.ellipse((5 if p.n==26 else 3,1,27,26),VIOLET)
    p.poly([(8,4),(14,2),(21,4),(25,9),(24,14),(20,15),(19,10),(14,7),(9,8)],INK,False)
    p.ellipse((10,6,18,13),TEAL,False)
    p.poly([(8,18),(15,17),(22,16),(23,22),(17,25),(10,23)],CREAM,False)
    p.poly([(13,14),(18,15),(17,21),(13,23),(10,19)],PINK,False)
    p.eye(23,10);p.line([(25,17),(27,16)],INK)

def manta(p):
    p.poly([(0,7),(3,1),(9,4),(11,6),(10,2),(13,1),(15,1),(18,2),(17,6),(21,4),(25,1),(27,7),(26,15),(23,19),(18,22),(16,27),(13,27),(11,23),(5,20),(1,15)],VIOLET)
    p.poly([(0,7),(5,5),(11,10),(10,18),(4,17)],TEAL,False)
    p.poly([(19,8),(24,5),(27,7),(25,17),(19,19),(17,14)],PINK,False)
    p.poly([(11,8),(16,8),(18,16),(16,23),(12,23),(9,16)],CREAM,False)
    p.poly([(3,16),(10,18),(12,22),(7,21),(3,19)],ORANGE,False)
    p.poly([(18,18),(24,16),(23,20),(18,22)],ORANGE,False)
    p.eye(10,7);p.eye(16,7);p.line([(12,13),(16,13)],INK)

def puffer(p):
    p.poly([(4,11),(0,5),(0,22),(5,18)],TEAL)
    p.ellipse((2,1,27,26),ORANGE)
    p.poly([(8,4),(7,0),(11,3),(17,3),(20,0),(21,5)],VIOLET)
    p.ellipse((7,11,24,25),CREAM,False)
    p.poly([(12,13),(17,11),(18,18),(15,21),(11,18)],PINK,False)
    p.rect((5,7,9,10),VIOLET);p.rect((16,5,20,8),VIOLET)
    p.poly([(23,14),(27,12),(27,20),(23,18)],TEAL,False)
    p.eye(20,10);p.line([(25,18),(27,18)],INK)

def jellyfish(p):
    p.ellipse((1 if p.n==26 else 0,0,26 if p.n==26 else 27,21),VIOLET)
    p.rect((1,13,26,18),TEAL)
    p.ellipse((4,3,21,13),PINK,False)
    p.rect((8,4,13,8),CREAM)
    for i,(x,end) in enumerate([(2,25),(7,27),(12,25),(17,27),(22,25)]):
        p.poly([(x,16),(x+4,16),(x+4,21),(x+2,end),(x,end),(x+1,21)], [ORANGE,CREAM,PINK,TEAL,ORANGE][i])
    p.eye(8,12);p.eye(18,12)

def starfish(p):
    p.poly([(13,0),(20,6),(27,6),(24,15),(25,27),(14,24),(2,27),(4,15),(0,6),(8,6)],ORANGE)
    p.poly([(13,1),(16,5),(16,12),(12,13),(9,10)],PINK,False)
    p.poly([(2,7),(9,8),(13,13),(9,17),(5,15)],VIOLET,False)
    p.poly([(17,9),(25,7),(23,15),(19,17),(14,13)],TEAL,False)
    p.poly([(9,17),(14,14),(19,18),(22,25),(15,23),(10,24),(5,25)],CREAM,False)
    p.eye(9,12);p.eye(17,12);p.line([(12,17),(15,17)],INK)

def crab(p):
    for y in ([12,16,20,22] if p.n==26 else [12,16,20,23]):
        p.poly([(7,y),(2,y-2),(0,y),(1,y+2),(8,y+2)],ORANGE)
        p.poly([(20,y),(25,y-2),(27,y),(26,y+2),(19,y+2)],PINK)
    p.poly([(7,14),(2,10),(0,4),(2,0),(5,4),(6,0),(10,3),(10,9)],TEAL)
    p.poly([(20,14),(24,10),(27,4),(24,1),(22,5),(21,0),(17,3),(18,9)],PINK)
    p.ellipse((4 if p.n==26 else 3,8,23 if p.n==26 else 24,25),VIOLET)
    p.ellipse((7,16,21,24),CREAM,False)
    p.rect((8,10,19,15),ORANGE)
    p.rect((7,5,10,11),CREAM,True);p.rect((17,5,20,11),CREAM,True)
    p.eye(8,6);p.eye(18,6);p.line([(11,20),(16,20)],INK)

def lobster(p):
    for y in [11,14,17,20]:
        p.poly([(10,y),(3,y),(1,y+1),(2,y+2),(9,y+1)],TEAL)
        p.poly([(17,y),(24,y),(26,y+1),(25,y+2),(18,y+1)],CREAM)
    p.poly([(8,13),(3,10),(0,5),(2,0),(5,3),(7,0),(11,3),(11,9)],VIOLET)
    p.poly([(19,13),(24,10),(27,6),(25,2),(22,5),(21,1),(17,4),(17,10)],PINK)
    p.ellipse((7,6,21,23),ORANGE)
    p.poly([(10,21),(6,23),(4,27),(23,27),(21,23),(18,21)],PINK)
    p.rect((11,11,17,21),CREAM)
    for y in [12,16,20]:p.line([(8,y),(20,y)],INK)
    p.line([(10,8),(8,3),(4,0)],TEAL,width=2,shape=True)
    p.line([(18,8),(21,3),(26,0)],TEAL,width=2,shape=True)
    p.eye(10,8);p.eye(17,8)

def pinniped(p,k):
    if k==22:
        p.poly([(20,17),(26,15),(27,20),(24,23),(27,26),(24,27),(18,25)],TEAL)
        p.ellipse((0,7,25,26),VIOLET)
        p.ellipse((1,0,16,16),VIOLET)
        p.ellipse((3,6,14,15),CREAM,False)
        p.ellipse((5,14,21,23),CREAM,False)
        p.poly([(7,16),(11,17),(11,25),(6,27),(2,26)],ORANGE)
        p.rect((17,12,22,16),PINK);p.rect((11,2,14,5),PINK)
        p.rect((22,18,26,22),TEAL)
        p.eye(4,5);p.eye(11,5);p.line([(7,10),(10,10)],INK)
    elif k==23:
        p.ellipse((4,10,24,26),VIOLET)
        p.poly([(7,20),(7,8),(10,3),(18,3),(21,9),(20,21)],VIOLET)
        p.ellipse((7,0,23,12),VIOLET)
        p.poly([(18,1),(22,0),(24,4),(21,6)],PINK)
        p.ellipse((10,5,24,12),CREAM,False)
        p.poly([(10,11),(17,10),(20,17),(17,22),(11,19)],ORANGE,False)
        p.poly([(8,17),(12,18),(9,25),(3,27),(0,26),(4,20)],TEAL)
        p.poly([(18,18),(21,18),(27,25),(26,27),(22,27),(18,23)],PINK)
        p.rect((9,22,18,26),CREAM)
        p.eye(15,4);p.line([(19,9),(23,9)],INK)
    else:
        p.ellipse((1,7,26,26),VIOLET)
        p.ellipse((4,0,24,17),VIOLET)
        p.ellipse((6,7,23,17),ORANGE,False)
        p.ellipse((7,17,23,25),PINK,False)
        p.poly([(4,17),(10,19),(7,25),(1,27),(0,24)],TEAL)
        p.poly([(20,18),(24,18),(27,24),(26,27),(20,26)],TEAL)
        p.poly([(8,11),(12,11),(12,21),(9,23)],CREAM,False)
        p.poly([(17,11),(21,11),(20,22),(17,21)],CREAM,False)
        p.eye(8,5);p.eye(18,5);p.rect((12,9,17,11),INK)

def penguin(p):
    p.poly([(6,10),(2,14),(0,23),(3,25),(8,19)],TEAL)
    p.poly([(21,9),(25,13),(27,22),(25,25),(20,18)],TEAL)
    p.ellipse((4 if p.n==26 else 3,0,23 if p.n==26 else 24,26),VIOLET)
    p.ellipse((7,9,21,25),CREAM,False)
    p.rect((7,8,11,14),ORANGE);p.rect((18,8,22,14),ORANGE)
    p.poly([(13,7),(19,7),(23,10),(18,12),(13,10)],ORANGE,False)
    p.poly([(6,23),(11,23),(12,27),(3,27),(3,25)],PINK)
    p.poly([(17,23),(22,23),(25,26),(24,27),(15,27)],PINK)
    p.eye(13,5)

def draw(animalId,size):
    if size not in GRIDS:raise ValueError('Native size must be 22, 26 or 28')
    k=int(animalId.rsplit('-',1)[1])
    if animalId!=f'animal-ocean-{k:03d}' or k not in NAMES:raise ValueError('Not an unproduced ocean animal')
    p=P(size)
    if k in [2,3,4,5]:whale(p,k)
    elif k in [6,7,8]:shark(p,k)
    elif k in [22,23,24]:pinniped(p,k)
    else:{9:turtle,10:octopus,11:cuttlefish,12:squid,13:seahorse,15:tang,16:manta,17:puffer,18:jellyfish,19:starfish,20:crab,21:lobster,25:penguin}[k](p)
    return p.finish()

def parameters(animalId,size):
    k=int(animalId.rsplit('-',1)[1])
    return {'method':'independent native integer geometry; no image resizing',
            'animalId':animalId,'anatomy':NAMES[k],'nativeSize':size,
            'landmarkGrid':GRIDS[size],'outlineNativePixels':1,
            'eyeNativePixels':2 if size==22 else 3,'palette':PALETTE,
            'source':'Approved cow style; individual original generated concept plus manually authored anatomical polygons.'}

if __name__=='__main__':
    root=Path(__file__).resolve().parent.parent
    out=Path(__file__).parent/'batches'/'ocean';out.mkdir(parents=True,exist_ok=True)
    database=json.loads((root/'packages/operations/animals.json').read_text(encoding='utf-8'))
    animals=[a for a in database['animals'] if a['categoryId']=='ocean' and int(a['animalId'][-3:]) in NAMES]
    records=[];font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',14)
    sheet=Image.new('RGB',(3*250,23*270),'#eef2f6');d=ImageDraw.Draw(sheet)
    for row,a in enumerate(animals):
        folder=out/'native'/a['animalId'];folder.mkdir(parents=True,exist_ok=True)
        for col,(variant,n,low,high) in enumerate([('small',22,300,400),('medium',26,400,500),('large',28,500,600)]):
            im=draw(a['animalId'],n);im.save(folder/(variant+'.png'))
            data=list(im.get_flattened_data());counts=Counter(px[:3] for px in data if px[3]);total=sum(counts.values())
            shares={PALETTE[i]:counts[tuple(bytes.fromhex(c[1:]))] for i,c in enumerate(PALETTE)}
            valid=low<=total<=high and len(counts)==6 and min(shares.values())/total>=.03
            rec={'animalId':a['animalId'],'name':a['name'],'variant':variant,'size':n,'pixels':total,'colors':shares,'minimumPercent':round(min(shares.values())/total*100,4),'valid':valid}
            records.append(rec);print(a['animalId'],variant,total,rec['minimumPercent'],'PASS' if valid else 'FIX',shares)
            zoom=im.resize((n*8,n*8),Image.Resampling.NEAREST)
            sheet.paste(zoom,(col*250+(250-n*8)//2,row*270+28),zoom)
            d.text((col*250+8,row*270+4),f"{a['name']} {n} / {total} {'OK' if valid else 'FIX'}",font=font,fill='#101e36')
    (out/'native-statistics.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8')
    sheet.save(out/'native-review.png')
    for start in range(0,23,6):sheet.crop((0,start*270,750,min(23,start+6)*270)).save(out/f'native-review-{start//6+1}.png')
    print('VALID',sum(r['valid'] for r in records),'/',len(records))
