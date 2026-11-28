"""Grassland native-grid anatomy drawings. No input bitmap is resized.

The 28-unit drawing sheet describes anatomy. Every 22/26/28 canvas is drawn
directly from integer primitives, with native-size body/feature adjustments.
These are original drawings guided by the approved cow style, not automatic
traces or palette-swaps of an existing animal sprite.
"""
from __future__ import annotations
from collections import Counter
from pathlib import Path
import json
import math

from PIL import Image, ImageDraw, ImageFont

PALETTE = ['#101E36','#FFF5E1','#E58116','#8174D7','#1CC3AD','#F93665']
INK,CREAM,ORANGE,VIOLET,TEAL,PINK=range(6)
SPECIES={2:'elephant',4:'zebra',5:'rhinoceros',6:'cheetah',7:'hippopotamus',8:'cape-buffalo',
9:'wildebeest',10:'gazelle',11:'impala',12:'springbok',13:'spotted-hyena',14:'jackal',15:'meerkat',
16:'warthog',17:'ostrich',18:'secretary-bird',19:'vulture',20:'flamingo',21:'kangaroo',
22:'prairie-dog',23:'aardvark',24:'wild-horse',25:'saiga'}

# Body-box adjustments are native pixel additions, not opaque-pixel padding.
# They modify the animal's anatomical torso before the features are painted.
BODY_ADJUST={
    (2,26):(0,0,-3,-2),(2,28):(0,0,-2,-1),
    (6,26):(3,0,-4,-2),(6,28):(0,0,-2,-1),
    (7,26):(0,0,-3,-2),(7,28):(0,0,-3,-1),
    (10,28):(-1,-1,0,0),
    (13,26):(0,0,-1,0),(15,26):(1,0,-1,0),(16,26):(0,1,-2,0),
    (18,28):(0,-1,0,0),
    (20,22):(-1,-1,0,0),(20,28):(-1,-1,0,0),
    (22,26):(2,1,-2,-1),(22,28):(2,1,-2,-1),
}


class P:
    def __init__(self,n,key):
        self.n=n;self.key=key;self.mask=Image.new('L',(n,n));self.m=ImageDraw.Draw(self.mask)
        self.im=Image.new('RGBA',(n,n));self.d=ImageDraw.Draw(self.im);self.operations=[]
    def xy(self,v):return int(math.floor(v*(self.n-1)/27+0.5))
    def coords(self,pts):
        if isinstance(pts[0],(tuple,list)):return [(self.xy(x),self.xy(y)) for x,y in pts]
        return tuple(self.xy(v) for v in pts)
    def part(self,kind,pts,c,stroke=1,body=False):
        pts=self.coords(pts)
        if body and kind in ('ellipse','rectangle'):
            adj=BODY_ADJUST.get((self.key,self.n),(0,0,0,0));pts=tuple(a+b for a,b in zip(pts,adj))
        kw={'fill':PALETTE[c]};mk={'fill':255}
        if kind=='line':kw['width']=max(1,self.xy(stroke));mk['width']=kw['width']
        getattr(self.m,kind)(pts,**mk);getattr(self.d,kind)(pts,**kw)
        self.operations.append({'anatomyShape':kind,'nativeCoordinates':pts,'color':PALETTE[c],'bodyAdjustment':body})
    def paint(self,kind,pts,c,stroke=1):
        pts=self.coords(pts);kw={'fill':PALETTE[c]}
        if kind=='line':kw['width']=max(1,self.xy(stroke))
        getattr(self.d,kind)(pts,**kw)
        self.operations.append({'anatomyPaint':kind,'nativeCoordinates':pts,'color':PALETTE[c]})
    def eye(self,x,y):
        self.paint('rectangle',(x,y,x+1,y+1),INK)
    def feet(self,xs,y=19,width=4,color=VIOLET):
        for x in xs:
            self.part('rectangle',(x,y,x+width,27),color)
            self.paint('rectangle',(x,24,x+width,27),TEAL)
    def finish(self):
        a=self.mask.load();pix=self.im.load();ink=tuple(bytes.fromhex(PALETTE[0][1:]))+(255,)
        for y in range(self.n):
            for x in range(self.n):
                if not a[x,y]:pix[x,y]=(0,0,0,0)
                elif any(nx<0 or ny<0 or nx>=self.n or ny>=self.n or not a[nx,ny] for nx,ny in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]):pix[x,y]=ink
        return self.im


def elephant(p):
    p.part('line',[(24,15),(27,18),(27,23)],PINK,3)
    p.part('ellipse',(5,7,27,25),VIOLET,body=True)
    p.feet([7,14,21],19,5)
    p.part('ellipse',(1,5,16,20) if p.n>=26 else (0,4,17,21),ORANGE)
    p.part('ellipse',(8,1,21,17) if p.n>=26 else (8,0,22,19),PINK)
    p.paint('ellipse',(11,4,20,16),VIOLET)
    p.paint('polygon',[(10,4),(15,2),(20,6),(18,9),(12,8)],TEAL)
    p.part('polygon',[(2,12),(8,13),(7,23),(4,26),(0,24),(0,20),(3,20),(3,22),(4,21)],VIOLET)
    p.paint('rectangle',(2,14,6,18),TEAL)
    p.part('polygon',[(8,14),(10,15),(9,21),(6,22),(5,20),(7,19)],CREAM)
    p.part('polygon',[(1,14),(3,15),(2,19),(0,20),(0,17)],CREAM)
    p.paint('polygon',[(18,17),(24,18),(24,22),(18,23),(14,20)],CREAM)
    p.eye(6,10)


def rhinoceros(p):
    p.part('line',[(24,12),(27,16),(26,22)],PINK,3)
    p.part('ellipse',(5,3,27,24),CREAM,body=True)
    p.feet([6,13,21],19,5,CREAM)
    p.paint('polygon',[(11,14),(24,12),(25,20),(20,24),(11,22)],VIOLET)
    p.part('ellipse',(0,8,16,23),CREAM)
    p.part('ellipse',(1,17,11,24),ORANGE)
    p.part('polygon',[(1,18),(0,6),(4,11),(6,17)],ORANGE)
    p.part('polygon',[(6,13),(7,6),(11,13)],ORANGE)
    p.part('ellipse',(9,4,14,10),PINK)
    p.part('ellipse',(14,5,19,11),PINK)
    p.paint('line',[(15,10),(16,15),(13,20)],VIOLET,3)
    p.eye(9,13);p.eye(3,20)


def hippo(p):
    p.part('line',[(23,13),(27,11),(27,18)],PINK,3)
    p.part('ellipse',(5,5,27,25),VIOLET,body=True)
    p.feet([5,12,20],19,5)
    p.paint('polygon',[(15,6),(21,7),(24,12),(19,14),(15,11)],ORANGE)
    p.paint('polygon',[(10,20),(23,20),(22,24),(10,24)],CREAM)
    p.part('ellipse',(0,4,18,22),VIOLET)
    p.part('ellipse',(1,0,7,7),ORANGE);p.paint('ellipse',(2,2,6,6),PINK)
    p.part('ellipse',(12,0,18,7),ORANGE);p.paint('ellipse',(13,2,17,6),PINK)
    p.part('ellipse',(0,12,19,23),CREAM)
    p.eye(4,9);p.eye(12,9);p.eye(3,17);p.eye(12,17)
    p.paint('line',[(3,21),(8,22),(15,20)],INK)


def buffalo(p):
    p.part('line',[(23,12),(27,15),(27,23)],PINK,3)
    p.part('ellipse',(6,8,27,25),INK,body=True)
    p.feet([5,12,21],18,5,VIOLET)
    p.part('ellipse',(1,5,18,22),VIOLET)
    p.part('polygon',[(4,6),(0,5),(0,0),(3,0),(2,3),(7,3),(10,5),(12,3),(17,2),(18,0),(21,0),(21,5),(15,7)],CREAM)
    p.part('ellipse',(0,8,6,13),PINK);p.part('ellipse',(13,8,20,13),PINK)
    p.part('ellipse',(2,13,14,21),ORANGE)
    p.paint('polygon',[(14,10),(20,9),(23,13),(20,17),(14,18)],ORANGE)
    p.paint('polygon',[(8,22),(12,18),(16,20),(18,24),(11,25)],CREAM)
    p.eye(5,11);p.eye(12,11);p.eye(5,16);p.eye(10,16)


def warthog(p):
    p.part('line',[(23,12),(26,9),(27,3)],PINK,3)
    p.part('ellipse',(6,6,27,23),VIOLET,body=True)
    p.feet([6,13,21],18,5)
    p.part('polygon',[(12,6),(11,2),(16,4),(18,2),(21,7)],ORANGE)
    p.part('ellipse',(0,7,17,22),ORANGE)
    p.part('polygon',[(5,9),(3,1),(9,4),(11,9)],PINK)
    p.part('polygon',[(11,8),(12,1),(17,4),(16,10)],PINK)
    p.part('ellipse',(0,16,12,24),PINK)
    p.part('polygon',[(3,19),(0,16),(0,11),(3,15),(5,17)],CREAM)
    p.part('polygon',[(11,18),(14,15),(15,10),(17,14),(15,20)],CREAM)
    p.paint('polygon',[(17,14),(25,13),(24,20),(20,22),(15,19)],CREAM)
    p.paint('ellipse',(3,11,7,15),VIOLET);p.paint('ellipse',(10,10,14,14),VIOLET)
    p.eye(8,10);p.eye(3,20);p.eye(7,20)


# Ungulates have individually different shoulder height, neck/head shapes,
# horn curves, leg stance, tails and markings; they are not recolored copies.
UNGULATE={
4:dict(body=(5,10,26,23),neck=[(4,19),(3,6),(11,4),(15,20)],head=(0,2,13,14),legs=[5,11,20],ear=[(3,5),(2,0),(6,0),(8,6)]),
9:dict(body=(5,8,26,23),neck=[(3,20),(3,6),(13,5),(17,20)],head=(0,6,13,20),legs=[5,12,21],ear=[(3,9),(0,5),(4,5),(7,10)]),
10:dict(body=(1,12,25,23),neck=[(13,20),(15,5),(23,6),(23,20)],head=(12,4,27,13),legs=[3,10,19],ear=[(14,7),(9,3),(10,1),(17,5)]),
11:dict(body=(1,11,25,23),neck=[(13,20),(16,4),(23,5),(23,20)],head=(12,4,27,14),legs=[2,10,20],ear=[(16,7),(9,4),(10,1),(18,4)]),
12:dict(body=(1,11,26,22),neck=[(14,20),(15,5),(23,5),(24,20)],head=(12,5,27,14),legs=[3,11,21],ear=[(16,7),(10,3),(11,1),(19,5)]),
24:dict(body=(5,11,27,23),neck=[(3,20),(3,5),(12,4),(17,21)],head=(0,2,14,14),legs=[5,12,21],ear=[(4,5),(3,0),(7,0),(8,5)]),
25:dict(body=(2,11,26,23),neck=[(11,22),(12,6),(21,6),(24,20)],head=(11,6,27,18),legs=[3,10,20],ear=[(14,10),(9,5),(10,3),(17,6)]),
}


def ungulate(p,k):
    q=UNGULATE[k];bodycolor=CREAM if k==4 else ORANGE
    if k in (4,24):
        p.part('line',[(23,13),(27,15),(27,24)],PINK,3)
        p.part('ellipse',(24,20,27,26),VIOLET)
    else:p.part('line',[(4,15),(0,15),(0,22)],PINK,3)
    p.part('ellipse',q['body'],bodycolor,body=True)
    p.feet(q['legs'],19,4,VIOLET)
    p.part('polygon',q['neck'],bodycolor)
    p.part('ellipse',q['head'],bodycolor)
    p.part('polygon',q['ear'],PINK)
    if k in (4,24):
        p.part('polygon',[(10,3),(13,4),(16,12),(13,17),(10,11)],VIOLET)
        p.paint('ellipse',(0,9,10,15),ORANGE if k==4 else CREAM)
        p.paint('polygon',[(6,15),(12,16),(14,22),(9,23),(5,20)],TEAL)
        p.paint('polygon',[(17,16),(25,15),(24,21),(18,23)],PINK)
        p.paint('polygon',[(13,21),(20,21),(19,24),(13,24)],CREAM)
        p.eye(6,7);p.eye(2,12)
        if k==4:
            # Restore a broad cream flank, then THREE clear anatomical stripes.
            # These are flat contiguous markings, never random color pixels.
            p.paint('polygon',[(13,11),(23,11),(26,15),(25,22),(17,24),(12,20)],CREAM)
            for pts in [[(3,4),(5,4),(10,10),(8,11)],[(8,3),(10,3),(13,8),(11,9)],
                        [(14,11),(16,10),(16,18),(14,22),(12,21),(14,16)],
                        [(20,11),(22,12),(21,18),(18,22),(16,21),(19,16)],
                        [(25,13),(27,16),(25,21),(22,23),(21,21),(24,18)]]:
                p.paint('polygon',pts,INK)
            p.paint('rectangle',(7,10,11,13),PINK)
        else:
            p.paint('polygon',[(4,4),(7,4),(8,11),(5,9)],CREAM)
            p.paint('line',[(11,5),(13,10),(14,14)],INK,2)
    elif k==9:
        p.part('polygon',[(3,8),(0,5),(0,0),(3,2),(4,4),(7,3),(10,5),(15,4),(17,0),(18,4),(16,8),(11,8)],VIOLET)
        p.paint('polygon',[(11,6),(14,8),(15,15),(10,20),(7,22),(7,17)],INK)
        p.paint('ellipse',(0,14,10,20),CREAM)
        p.paint('polygon',[(15,14),(25,15),(23,21),(17,22)],CREAM)
        p.paint('rectangle',(14,10,20,13),PINK)
        p.eye(6,11);p.eye(3,17)
    elif k==25:
        p.part('polygon',[(14,8),(13,0),(16,0),(18,8)],VIOLET)
        p.part('polygon',[(20,7),(20,0),(23,1),(23,8)],VIOLET)
        p.part('ellipse',(20,10,27,20),PINK)
        p.paint('ellipse',(23,15,27,19),INK)
        p.paint('polygon',[(4,15),(12,14),(19,17),(21,22),(8,23)],CREAM)
        p.paint('ellipse',(12,12,20,17),TEAL)
        p.eye(18,9)
    else:
        if k==10:
            horns=[[(17,6),(14,2),(16,0),(19,5)],[(22,6),(20,2),(22,0),(24,5)]]
        elif k==11:
            horns=[[(16,6),(12,3),(12,0),(15,0),(16,3),(19,6)],[(22,6),(25,3),(25,0),(27,0),(27,4),(24,7)]]
        else:
            horns=[[(17,7),(16,1),(19,0),(19,5)],[(23,7),(23,2),(26,1),(25,6)]]
        for h in horns:p.part('polygon',h,VIOLET)
        p.paint('polygon',[(2,17),(11,17),(18,14),(21,17),(17,22),(4,23)],CREAM)
        p.paint('polygon',[(3,16),(11,15),(18,13),(19,15),(12,18),(3,19)],INK)
        p.paint('polygon',[(20,8),(25,8),(26,12),(22,13)],CREAM)
        p.paint('rectangle',(5,12,11,15),PINK)
        p.paint('polygon',[(15,16),(19,15),(19,21),(16,23),(13,20)],TEAL)
        p.eye(20,7);p.eye(25,11)
        if k==11:p.paint('rectangle',(2,20,5,23),INK)
        if k==12:p.paint('polygon',[(5,11),(12,11),(13,14),(7,14)],CREAM)


def feline(p,k):
    if k==6:
        p.part('line',[(19,22),(25,22),(27,17),(26,9),(23,5),(24,1)],ORANGE,5)
        p.paint('rectangle',(23,0,27,5),PINK)
        p.part('ellipse',(5,10,23,27),ORANGE,body=True)
        p.part('ellipse',(1,1,18,15),ORANGE)
        p.part('ellipse',(0,0,6,6),PINK);p.part('ellipse',(13,0,20,7),PINK)
        p.feet([5,11],16,5,VIOLET)
        p.paint('polygon',[(7,13),(13,12),(14,22),(9,25),(7,21)],CREAM)
        p.part('ellipse',(16,20,24,27),VIOLET);p.paint('rectangle',(17,24,23,27),TEAL)
        p.paint('ellipse',(3,7,16,13),CREAM)
        for x,y in [(15,16),(20,20),(10,4),(20,13),(25,11),(25,18)]:p.paint('rectangle',(x,y,x+1,y+1),INK)
        p.paint('polygon',[(16,16),(18,15),(20,17),(19,19),(17,19)],INK)
        p.paint('rectangle',(24,11,26,13),INK)
        p.eye(5,5);p.eye(12,5)
        p.paint('line',[(5,7),(6,10)],INK,2);p.paint('line',[(13,7),(12,10)],INK,2)
        p.eye(9,10)
    elif k==13:
        p.part('line',[(22,14),(26,17),(27,22)],VIOLET,4)
        p.part('ellipse',(4,8,26,23),ORANGE,body=True)
        p.part('polygon',[(6,12),(9,3),(15,6),(19,17)],VIOLET)
        p.feet([5,12,21],19,5,VIOLET)
        p.part('ellipse',(0,2,16,17),ORANGE)
        p.part('ellipse',(1,0,7,7),PINK);p.part('ellipse',(10,0,17,7),PINK)
        p.part('ellipse',(0,11,13,20),CREAM)
        p.paint('polygon',[(12,17),(23,16),(24,20),(16,24),(12,23)],CREAM)
        p.eye(5,8);p.eye(11,8);p.eye(2,15)
        for x,y in [(17,11),(22,12),(19,17),(7,20),(15,6)]:p.paint('rectangle',(x,y,x+2,y+2),INK)
    else:
        p.part('polygon',[(17,20),(21,15),(25,9),(27,8),(27,20),(23,25),(18,26)],VIOLET)
        p.part('ellipse',(3,10,23,27),ORANGE,body=True)
        p.feet([5,11],17,5,VIOLET)
        p.part('polygon',[(0,7),(0,0),(5,2),(8,8)],PINK)
        p.part('polygon',[(11,7),(15,0),(18,0),(18,9)],PINK)
        p.part('ellipse',(0,4,19,18),ORANGE)
        p.part('polygon',[(1,11),(9,9),(18,13),(12,17),(3,17)],CREAM)
        p.paint('polygon',[(14,15),(22,18),(21,23),(16,24),(11,19)],INK)
        p.paint('polygon',[(6,17),(12,17),(13,23),(9,25)],CREAM)
        p.paint('polygon',[(21,18),(26,14),(25,21),(22,24)],TEAL)
        p.eye(5,9);p.eye(13,9);p.eye(9,14)


def burrower(p,k):
    if k==15:
        p.part('line',[(19,22),(26,25),(27,27)],ORANGE,4)
        p.part('ellipse',(3,9,23,27),ORANGE,body=True)
        p.part('ellipse',(2,0,22,15),ORANGE)
        p.part('ellipse',(0,1,6,7),PINK);p.part('ellipse',(18,1,24,7),PINK)
        p.paint('ellipse',(7,12,19,26),CREAM)
        p.paint('ellipse',(3,5,9,10),INK);p.paint('ellipse',(14,5,20,10),INK)
        p.eye(11,9)
        p.part('polygon',[(4,13),(8,15),(11,20),(6,21),(2,16)],VIOLET)
        p.part('polygon',[(20,13),(24,16),(19,22),(15,20),(18,17)],VIOLET)
        p.part('ellipse',(1,23,12,27),TEAL);p.part('ellipse',(14,23,25,27),TEAL)
        p.paint('rectangle',(6,3,10,5),PINK)
    elif k==22:
        p.part('line',[(19,19),(25,22),(27,25)],VIOLET,4)
        p.part('ellipse',(2,7,24,27),ORANGE,body=True)
        p.part('ellipse',(2,2,21,15) if p.n>=26 else (1,1,22,16),ORANGE)
        p.part('ellipse',(0,0,7,6),PINK);p.part('ellipse',(17,0,24,6),PINK)
        p.paint('ellipse',(6,12,19,25),CREAM)
        p.part('ellipse',(2,13,7,21) if p.n>=26 else (0,13,7,22),VIOLET)
        p.part('ellipse',(19,13,24,21) if p.n>=26 else (19,13,26,22),VIOLET)
        p.part('ellipse',(1,23,12,27),TEAL);p.part('ellipse',(14,23,25,27),TEAL)
        p.paint('ellipse',(4,9,19,14),CREAM)
        p.eye(6,6);p.eye(16,6);p.eye(11,10)
        p.paint('rectangle',(9,13,13,15),PINK)
    elif k==23:
        p.part('polygon',[(20,15),(26,20),(27,26),(23,25),(16,20)],PINK)
        p.part('ellipse',(5,7,25,25),VIOLET,body=True)
        p.feet([6,14,20],19,5,ORANGE)
        p.part('ellipse',(2,4,18,20),ORANGE)
        p.part('polygon',[(3,8),(1,0),(5,0),(8,7)],PINK)
        p.part('polygon',[(10,7),(11,0),(15,0),(14,10)],PINK)
        p.part('polygon',[(6,12),(12,16),(10,20),(0,22),(0,18),(3,15)],CREAM)
        p.paint('ellipse',(13,15,22,23),CREAM)
        p.eye(8,9);p.eye(1,19)
    else:
        p.part('polygon',[(14,22),(20,22),(27,26),(27,27),(16,27),(9,24)],VIOLET)
        p.part('ellipse',(5,8,25,26),ORANGE,body=True)
        p.part('ellipse',(0,3,17,16),ORANGE)
        p.part('polygon',[(2,7),(0,0),(4,0),(7,6)],PINK)
        p.part('polygon',[(9,6),(11,0),(15,0),(14,8)],PINK)
        p.part('ellipse',(0,10,13,17),CREAM)
        p.paint('ellipse',(8,12,18,23),CREAM)
        p.part('ellipse',(13,17,25,26),VIOLET)
        p.part('rectangle',(8,24,24,27),TEAL)
        p.part('polygon',[(6,15),(11,16),(13,19),(9,21),(5,19)],VIOLET)
        p.paint('rectangle',(10,15,14,19),PINK)
        p.eye(8,8);p.eye(1,13)


def bird(p,k):
    if k==17:
        p.part('ellipse',(0,5,27,20),INK,body=True)
        p.part('ellipse',(1,0,15,11),PINK)
        p.part('polygon',[(6,6),(12,6),(15,18),(10,20),(6,15)],PINK)
        p.part('polygon',[(2,4),(0,5),(0,8),(6,8)],ORANGE)
        p.part('rectangle',(12,17,16,27),ORANGE);p.part('rectangle',(21,17,25,27),ORANGE)
        p.paint('rectangle',(11,23,17,27),TEAL);p.paint('rectangle',(20,23,26,27),TEAL)
        p.paint('ellipse',(14,6,26,16),CREAM)
        p.paint('polygon',[(16,10),(25,11),(24,17),(17,19),(12,17)],VIOLET)
        p.part('polygon',[(23,9),(27,7),(27,16),(24,18)],CREAM)
        p.eye(7,3)
    elif k==18:
        p.part('polygon',[(5,7),(2,1),(4,0),(8,5),(8,0),(11,0),(12,6)],INK)
        p.part('ellipse',(1,2,16,12),CREAM)
        p.part('polygon',[(7,8),(13,9),(17,17),(12,21),(6,16)],CREAM)
        p.part('ellipse',(0,5,27,20),CREAM,body=True)
        p.part('polygon',[(2,6),(0,7),(1,11),(7,9)],ORANGE)
        p.part('rectangle',(13,17,17,27),PINK);p.part('rectangle',(22,17,26,27),PINK)
        p.paint('rectangle',(12,25,18,27),ORANGE);p.paint('rectangle',(21,25,27,27),ORANGE)
        p.paint('polygon',[(16,8),(25,9),(26,18),(20,21),(13,18)],VIOLET)
        p.paint('polygon',[(17,10),(23,11),(24,16),(20,18),(16,16)],INK)
        p.paint('ellipse',(6,5,11,9),PINK)
        p.paint('polygon',[(10,12),(14,11),(17,17),(13,19)],TEAL)
        p.eye(7,6)
    elif k==19:
        p.part('ellipse',(4,7,27,26),VIOLET,body=True)
        p.part('ellipse',(1,1,17,14),PINK)
        p.part('polygon',[(4,8),(0,9),(0,13),(7,13)],ORANGE)
        p.part('ellipse',(4,10,20,19),CREAM)
        p.part('polygon',[(14,10),(22,8),(27,15),(26,25),(19,25),(14,19)],INK)
        p.paint('polygon',[(20,11),(24,15),(24,22),(20,20),(17,15)],ORANGE)
        p.paint('polygon',[(22,11),(25,15),(25,22),(23,22),(21,16)],VIOLET)
        p.paint('polygon',[(8,17),(15,16),(18,22),(12,25),(7,23)],CREAM)
        p.part('rectangle',(6,23,13,27),TEAL);p.part('rectangle',(18,23,25,27),TEAL)
        p.eye(8,5)
    else:
        p.part('ellipse',(6,10,27,23),PINK,body=True)
        p.part('line',[(13,17),(7,15),(5,10),(6,4),(11,3)],PINK,7)
        p.part('ellipse',(6,0,20,10),PINK)
        p.part('polygon',[(16,4),(23,6),(24,10),(21,13),(17,11)],CREAM)
        p.paint('polygon',[(21,8),(24,9),(23,12),(20,13)],INK)
        p.part('rectangle',(11,20,15,27),ORANGE)
        p.part('line',[(21,20),(23,24),(18,25)],ORANGE,3)
        p.paint('rectangle',(9,25,16,27),TEAL)
        p.paint('ellipse',(13,12,26,21),VIOLET)
        p.paint('polygon',[(16,13),(24,13),(25,17),(19,19),(14,18)],CREAM)
        p.paint('polygon',[(7,12),(11,12),(13,19),(10,22),(7,18)],TEAL)
        p.eye(14,3)


def _paint(animal_id,size):
    k=int(animal_id.rsplit('-',1)[1])
    if k not in SPECIES or size not in (22,26,28):raise ValueError('Expected one of the 23 grassland batch animals and 22/26/28')
    p=P(size,k)
    if k==2:elephant(p)
    elif k==5:rhinoceros(p)
    elif k==7:hippo(p)
    elif k==8:buffalo(p)
    elif k==16:warthog(p)
    elif k in UNGULATE:ungulate(p,k)
    elif k in (6,13,14):feline(p,k)
    elif k in (15,21,22,23):burrower(p,k)
    elif k in (17,18,19,20):bird(p,k)
    return p


def draw(animalId,size):return _paint(animalId,size).finish()


def parameters(animalId,size):
    p=_paint(animalId,size)
    return {'species':SPECIES[p.key],'nativeSize':size,'method':'native integer anatomy primitives; no bitmap resampling',
            'palette':PALETTE,'bodyAdjustment':BODY_ADJUST.get((p.key,size),(0,0,0,0)),
            'operations':p.operations,'styleReference':'approved original cow concept',
            'conceptReference':f'art-tools/batches/grassland/concepts/{animalId}.png'}


def produce():
    out=Path(__file__).parent/'batches'/'grassland';out.mkdir(parents=True,exist_ok=True)
    database=json.loads((Path(__file__).parent/'source-data'/'animals.json').read_text(encoding='utf8'))
    records=[];images=[]
    for a in database['animals']:
        if a['categoryId']!='grassland' or int(a['animalId'].rsplit('-',1)[1]) not in SPECIES:continue
        row={'animalId':a['animalId'],'name':a['name'],'variants':{}}
        directory=out/a['animalId'];directory.mkdir(exist_ok=True)
        for n,label,lo,hi in [(22,'small',300,400),(26,'medium',400,500),(28,'large',500,600)]:
            im=draw(a['animalId'],n);im.save(directory/f'{label}.png')
            c=Counter(px[:3] for px in im.get_flattened_data() if px[3]);total=sum(c.values());minpct=min(c.values())/total*100
            r={'size':n,'effectivePixels':total,'colorCount':len(c),'minimumColorPercentage':minpct,'counts':{'#%02X%02X%02X'%rgb:v for rgb,v in c.items()},'passed':lo<=total<=hi and len(c)==6 and minpct>=3}
            row['variants'][label]=r;images.append((a,n,label,im,r))
            print(a['animalId'],n,total,len(c),round(minpct,2),'PASS' if r['passed'] else 'FIX')
        records.append(row)
    (out/'native-statistics.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf8')
    # Review sheets are not production art; scaling is only for inspection.
    try:font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',18)
    except OSError:font=ImageFont.load_default()
    for start in range(0,len(records),6):
        subset=records[start:start+6];sheet=Image.new('RGB',(840,len(subset)*300),'#eef0f5');d=ImageDraw.Draw(sheet)
        for ri,row in enumerate(subset):
            for ci,(n,label) in enumerate([(22,'small'),(26,'medium'),(28,'large')]):
                im=draw(row['animalId'],n);z=im.resize((n*8,n*8),Image.Resampling.NEAREST);x=ci*280+(280-n*8)//2;y=ri*300+40
                sheet.paste(z,(x,y),z);v=row['variants'][label]
                d.text((ci*280+12,ri*300+8),f'{row["name"]} {n} / {v["effectivePixels"]}',font=font,fill='#101e36')
        sheet.save(out/f'review-{start//6+1}.png')
    return records


if __name__=='__main__':
    import sys
    sys.stdout.reconfigure(encoding='utf8')
    produce()
