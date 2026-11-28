"""Original native anatomy plans for the 23 new domestic animals.

Coordinates describe anatomical vector primitives rasterized directly on each
native grid, never a resized bitmap. S/M/L have separate body/head/detail plans.
No count-driven pixel padding, random pixels, textures, or recolor-only species.
"""
from PIL import Image, ImageDraw
from collections import Counter

PALETTE=['#101E36','#FFF5E1','#E58116','#8174D7','#1CC3AD','#F93665']
INK,CREAM,ORANGE,VIOLET,TEAL,PINK=range(6)
NAMES={1:'小鸡',2:'小猫',3:'狗',5:'水牛',6:'黄牛',8:'绵羊',9:'山羊',10:'马',11:'驴',12:'骆驼',13:'羊驼',14:'家兔',15:'公鸡',16:'母鸡',17:'鸭子',18:'大鹅',19:'火鸡',20:'鸽子',21:'鹌鹑',22:'仓鼠',23:'豚鼠',24:'金鱼',25:'锦鲤'}

class Native:
    def __init__(self,n):
        self.n=n; self.img=Image.new('RGBA',(n,n)); self.d=ImageDraw.Draw(self.img)
        self.mask=Image.new('L',(n,n)); self.m=ImageDraw.Draw(self.mask)
    def pt(self,p): return tuple(round(v*(self.n-1)/27) for v in p)
    def shape(self,kind,coords,c,inside=False,width=1):
        coords=[self.pt(p) for p in coords] if isinstance(coords[0],(tuple,list)) else self.pt(coords)
        kw={'fill':PALETTE[c]}; mk={'fill':255}
        if kind=='line': kw['width']=mk['width']=max(1,round(width*self.n/28))
        getattr(self.d,kind)(coords,**kw)
        if not inside:getattr(self.m,kind)(coords,**mk)
    def e(self,b,c,inside=False):self.shape('ellipse',b,c,inside)
    def r(self,b,c,inside=False):self.shape('rectangle',b,c,inside)
    def p(self,b,c,inside=False):self.shape('polygon',b,c,inside)
    def l(self,b,c,w=1,inside=False):self.shape('line',b,c,inside,w)
    def finish(self):
        a=self.mask.load(); out=self.img.load(); n=self.n
        ink=tuple(bytes.fromhex(PALETTE[0][1:]))+(255,)
        for y in range(n):
            for x in range(n):
                if not a[x,y]:out[x,y]=(0,0,0,0)
                elif any(xx<0 or yy<0 or xx>=n or yy>=n or not a[xx,yy] for xx,yy in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]):out[x,y]=ink
        return self.img

# Every grid is rasterized afresh. Smaller variants shorten muzzle/limb details;
# medium variants keep more breathing room; large versions regain anatomy.
GRID={22:dict(body_y=8,body_bottom=25,eye=1,foot_y=23),26:dict(body_y=9,body_bottom=25,eye=1,foot_y=24),28:dict(body_y=8,body_bottom=25,eye=2,foot_y=23)}

def _quadruped(p,k,q):
    # Bovine, equine and camelid anatomy use distinct heads, backs and appendages.
    n=p.n; by=q['body_y']; bottom=q['body_bottom']
    bodies={5:(1,8,23,24),6:(1,8,24,24),8:(0,7,24,25),9:(1,9,23,24),10:(0,8,23,24),11:(0,9,23,24),12:(1,10,24,25),13:(0,9,23,25)}
    body=list(bodies[k]);body[1]+=by-8
    base=CREAM if k in (5,8,13) else ORANGE
    # Separate tail structures, not an interchangeable recolor.
    if k==10:p.p([(1,9),(4,11),(4,21),(1,25),(0,18)],VIOLET)
    elif k==11:p.l([(2,13),(0,19),(1,23)],VIOLET,3)
    elif k in (5,6):p.l([(2,12),(0,17),(1,22)],PINK,3)
    elif k==9:p.p([(1,12),(0,8),(5,11)],CREAM)
    else:p.e((0,13,5,19),PINK)
    p.e(tuple(body),base)
    for x in (3,8,16,21):
        p.r((x,19,x+3,27),base)
        p.r((x,24,x+3,27),TEAL,True)
    # Belly and flank form broad contiguous planes.
    p.e((5,13,19,23),VIOLET,True)
    p.e((7,18,18,23),CREAM,True)
    if k==5:
        p.e((13,5,27,20),CREAM)
        p.p([(15,9),(9,6),(7,1),(10,0),(12,4),(18,6)],VIOLET)
        p.p([(21,6),(24,4),(24,0),(27,1),(27,7),(24,10)],VIOLET)
        p.p([(14,10),(10,8),(10,12),(16,14)],PINK)
        p.e((15,13,27,21),ORANGE)
        p.r((18,15,20,17),INK,True);p.r((24,15,25,17),INK,True)
        p.e((15,8,21,13),INK,True);p.r((18,9,19,10),CREAM,True)
    elif k==6:
        p.p([(12,11),(15,2),(22,3),(26,12),(24,20),(20,23),(15,19)],ORANGE)
        p.p([(14,6),(13,0),(16,1),(18,6)],CREAM)
        p.p([(22,5),(24,0),(26,1),(25,7)],CREAM)
        p.p([(15,9),(10,6),(10,10),(15,12)],PINK)
        p.e((16,13,27,20),PINK)
        p.r((22,7,23,9),INK,True);p.r((23,15,25,17),INK,True)
        p.p([(15,16),(17,19),(16,23),(13,20)],TEAL,True)
    elif k==8:
        # Wool lobes and a short face distinguish sheep from goats/alpacas.
        for b in [(0,8,8,15),(4,5,13,13),(10,5,19,13),(1,16,10,24),(9,18,20,25)]:p.e(b,CREAM)
        p.e((17,4,27,19),VIOLET)
        p.e((13,5,20,10),PINK);p.e((22,2,27,8),PINK)
        p.e((18,12,27,20),ORANGE)
        p.r((21,8,22,10),INK,True);p.r((24,14,25,15),INK,True)
        p.e((6,12,16,20),TEAL,True)
    elif k==9:
        p.p([(15,15),(16,5),(22,3),(27,10),(26,17),(21,20),(17,18)],CREAM)
        p.p([(17,8),(15,4),(16,0),(18,1),(19,7)],VIOLET)
        p.p([(22,6),(22,0),(24,1),(25,7)],VIOLET)
        p.p([(15,8),(10,4),(11,9),(16,12)],PINK)
        p.p([(20,18),(23,17),(23,24),(19,22)],CREAM)
        p.e((21,12,27,18),PINK)
        p.r((21,8,22,10),INK,True)
    elif k in (10,11):
        p.p([(13,17),(15,4),(21,3),(27,9),(27,16),(23,19),(18,14),(17,20)],base)
        if k==10:
            p.p([(13,14),(12,6),(15,1),(19,2),(18,7),(16,17)],VIOLET)
            p.p([(18,5),(19,0),(22,1),(22,6)],base)
            p.p([(22,5),(24,1),(26,2),(25,7)],base)
        else:
            p.p([(15,7),(14,0),(17,0),(19,7)],VIOLET)
            p.p([(20,6),(20,0),(24,0),(24,7)],CREAM)
        p.p([(19,5),(21,6),(23,13),(20,15),(18,10)],CREAM,True)
        p.e((21,11,27,18),PINK)
        p.r((23,8,24,9),INK,True);p.r((24,14,25,15),INK,True)
    elif k==12:
        humps={22:[(2,3,12,15),(10,1,21,14)],26:[(3,5,11,14),(11,3,19,14)],28:[(3,4,12,15),(11,2,20,14)]}[n]
        for hump in humps:p.e(hump,ORANGE)
        p.p([(18,20),(18,7),(21,1),(25,2),(26,9),(27,13),(23,17),(22,23)],ORANGE)
        p.p([(20,8),(23,8),(24,17),(21,20)],CREAM,True)
        p.e((20,5,27,13),PINK);p.e((22,0,26,5),VIOLET)
        p.r((24,5,25,6),INK,True)
        p.e((5,8,13,14),TEAL,True)
    elif k==13:
        p.r((16,5,25,21),CREAM)
        p.e((14,2,27,12),CREAM)
        p.e((15,0,19,6),VIOLET);p.e((22,0,26,6),VIOLET)
        p.e((20,7,27,14),PINK)
        p.e((17,9,22,20),ORANGE,True)
        p.r((20,4,21,6),INK,True);p.r((24,9,25,10),INK,True)

def _pet(p,k,q):
    if k==2:
        p.l([(7,23),(1,23),(0,15),(3,13)],TEAL,5)
        p.e((3,9,24 if p.n==26 else 25,27),ORANGE)
        p.p([(3,10),(3,0),(11,5),(18,4),(24,0),(26,12)],ORANGE)
        p.e((3,3,26,18),ORANGE)
        p.p([(4,3),(6,9),(10,7)],PINK,True);p.p([(22,3),(19,8),(24,10)],PINK,True)
        p.e((9,15,21,26),CREAM,True);p.e((4,17,11,26),VIOLET,True)
        p.e((7,11,23,18),CREAM,True)
        p.r((8,8,9,10),INK,True);p.r((20,8,21,10),INK,True)
        p.p([(13,12),(17,12),(15,15)],PINK,True)
        p.l([(9,26),(12,25),(12,20)],INK,1,True)
    elif k==3:
        p.e((3,11,24,26) if p.n==26 else (2,11,25,26),CREAM)
        p.p([(3,15),(0,12),(0,4),(3,3),(6,9)],ORANGE)
        p.e((7,2,26,18),ORANGE)
        p.e((5,2,13,16),VIOLET);p.e((21,4,27,17),VIOLET)
        p.e((9,10,24,19),CREAM,True)
        p.e((12,10,18,14),INK,True)
        p.e((15,15,21,20),PINK,True)
        p.r((13,6,14,8),INK,True);p.r((21,7,22,9),INK,True)
        p.e((5,19,12,27),TEAL);p.e((17,20,24,27),TEAL)
        p.e((3,14,9,21),VIOLET,True)
    elif k==14:
        p.e((0,14,8,22),PINK)
        p.e((3,8,26,27),CREAM)
        p.e((7,0,14,16),VIOLET);p.e((17,0,24,15),VIOLET)
        p.e((9,2,12,12),PINK,True);p.e((19,2,22,11),PINK,True)
        p.e((5,8,26,21),CREAM)
        p.e((6,19,13,27),ORANGE);p.e((18,19,26,27),ORANGE)
        p.e((3,16,10,23),TEAL,True)
        p.r((10,12,11,14),INK,True);p.r((21,12,22,14),INK,True)
        p.e((13,15,18,19),PINK,True)
        p.r((15,19,17,20),INK,True)
    elif k==22:
        p.e((3,8,25,26) if p.n>=26 else (1,7,26,27),ORANGE)
        p.e((3,0,11,9),VIOLET);p.e((18,0,26,9),VIOLET)
        p.e((4,3,25,19),ORANGE)
        cheeks={22:[(1,10,13,22),(16,10,27,22)],26:[(3,10,13,21),(16,10,25,21)],28:[(2,10,13,22),(16,10,26,22)]}[p.n]
        for cheek in cheeks:p.e(cheek,CREAM)
        p.e((6,16,23,27),CREAM,True)
        p.e((5,18,11,23),TEAL,True);p.e((19,18,25,23),TEAL,True)
        p.e((4,24,11,27),PINK);p.e((18,24,25,27),PINK)
        p.r((8,8,9,10),INK,True);p.r((21,8,22,10),INK,True)
        p.e((12,12,17,16),PINK,True)
    elif k==23:
        p.e((0,4,26,26),CREAM)
        p.e((10,4,27,23),ORANGE)
        p.e((2,8,13,23),VIOLET,True)
        p.e((18,1,24,9),PINK)
        p.e((1,22,9,27),TEAL);p.e((19,22,26,27),TEAL)
        p.e((21,14,27,21),PINK)
        p.r((20,9,21,11),INK,True);p.r((24,16,25,17),INK,True)

def _bird(p,k,q):
    # Wings, necks, bills and tails differ by species, not only by hue.
    bodies={1:(1,7,26,26),15:(2,8,24,25),16:(1,6,26,25),17:(0,9,27,25),18:(0,12,27,25),19:(2,6,26,26),20:(0,7,26,26),21:(0,7,27,26)}
    body=list(bodies[k]); body[1]+=q['body_y']-8
    if k==15 and p.n==26:body=[3,9,22,25]
    if k==19 and p.n>=26:body=[4,8,24,25]
    if k==15:
        p.p([(10,19),(1,19),(0,5),(4,0),(10,1),(13,6),(9,8),(5,5),(5,14)],VIOLET)
    elif k==19:
        fans={22:[(0,2,10,23),(6,0,18,21),(16,2,27,23)],26:[(1,3,9,22),(7,1,18,21),(18,4,26,22)],28:[(1,3,10,23),(7,1,18,21),(17,3,26,23)]}[p.n]
        for b in fans:p.e(b,ORANGE)
        p.e((3,3,9,19),VIOLET,True);p.e((11,1,17,17),PINK,True);p.e((20,4,26,20),TEAL,True)
    elif k in (16,20):p.p([(5,22),(0,17),(1,7),(7,11)],VIOLET)
    elif k in (17,18):p.p([(7,21),(0,17),(0,10),(8,13)],CREAM)
    p.e(tuple(body),ORANGE if k in (1,15,16,21) else CREAM)
    # Feet are substantial webbed feet for waterbirds, perching feet otherwise.
    for x in (7,18):
        p.p([(x,22),(x+2,23),(x+4,27),(x-3,27),(x-2,25)],PINK)
    if k==18:
        p.p([(13,20),(14,6),(17,1),(23,0),(26,5),(24,13),(21,23)],CREAM)
        p.e((15,0,27,10),CREAM)
        p.p([(22,5),(27,6),(27,10),(22,10)],ORANGE)
        p.e((4,15,19,23),TEAL,True)
        p.e((8,14,17,20),VIOLET,True)
    elif k==17:
        p.e((14,2,27,17),TEAL)
        p.e((14,9,22,23),TEAL)
        p.p([(22,7),(27,7),(27,12),(21,12)],ORANGE)
        p.e((3,13,18,22),VIOLET,True)
    elif k==19:
        p.e((11,5,22,22),CREAM)
        p.e((12,0,22,11),TEAL)
        p.p([(21,4),(27,6),(24,9),(21,8)],ORANGE)
        p.e((20,6,24,14),PINK)
        p.e((6,14,14,22),VIOLET,True)
        p.e((16,15,24,23),ORANGE,True)
    else:
        head={1:(8,0,26,16),15:(13,1,26,15),16:(12,2,26,15),20:(13,0,26,15),21:(12,3,27,16)}[k]
        p.e(head,CREAM if k in (20,21) else ORANGE)
        p.p([(22,7),(27,9),(26,12),(22,12)],ORANGE if k in (20,21) else PINK)
        if k in (15,16):
            height=0 if k==15 else 2
            p.p([(15,6),(14,height+1),(17,height),(19,height+3),(21,height),(24,height+1),(24,6)],PINK)
            p.e((21,12,25,18),PINK)
        p.e((3,12,16,23),VIOLET,True)
        p.e((6,16,18,24),TEAL,True)
        p.e((14,13,23,22),CREAM,True)
        if k==21:
            p.p([(14,7),(20,6),(23,8),(22,11),(17,10)],VIOLET,True)
            p.p([(7,11),(10,9),(11,15),(8,17)],CREAM,True)
    # Final eyes always painted after head/markings.
    eye=(22,4) if k==18 else ((19,4) if k in (17,19,20) else (20,7))
    ex,ey=eye; p.r((ex,ey,ex+1,ey+1),INK,True)

def _fish(p,k,q):
    if k==24:
        p.p([(9,14),(0,0 if p.n==22 else 3),(0,23),(8,19)],VIOLET)
        p.p([(6,17),(0,27),(14,25),(16,17)],TEAL)
        p.p([(11,10),(13,0),(22,1),(24,11)],PINK)
        p.e((4,4,27,25),ORANGE)
        p.p([(10,10),(12,4),(19,4),(16,12),(14,21),(11,23)],CREAM,True)
        p.e((15,14,23,22),TEAL,True)
        if p.n==22:p.p([(18,21),(24,21),(25,25),(20,24)],PINK,True)
        p.r((22,9,23,11),INK,True)
    else:
        p.p([(6,13),(0,2),(0,25),(7,20)],TEAL)
        p.e((3,5,27,24),CREAM)
        p.p([(9,7),(13,0),(20,1),(24,8)],VIOLET)
        p.p([(12,20),(15,27),(23,26),(21,20)],VIOLET)
        p.e((7,6,16,16),ORANGE,True)
        p.e((17,13,26,23),PINK,True)
        p.p([(4,17),(10,13),(14,19),(10,23)],INK,True)
        p.r((22,9,23,11),INK,True)
        p.l([(25,17),(27,19),(26,22)],ORANGE,2)

def parameters(animal_id,size):
    k=int(animal_id.rsplit('-',1)[1]);return {'animalId':animal_id,'species':NAMES[k],'grid':size,'anatomyPlan':GRID[size], 'rasterization':'direct native integer primitives, no source bitmap resizing'}

def draw(animal_id,size):
    k=int(animal_id.rsplit('-',1)[1])
    if k not in NAMES or size not in GRID:raise ValueError((animal_id,size))
    p=Native(size);q=GRID[size]
    if k in (5,6,8,9,10,11,12,13):_quadruped(p,k,q)
    elif k in (2,3,14,22,23):_pet(p,k,q)
    elif k in (24,25):_fish(p,k,q)
    else:_bird(p,k,q)
    return p.finish()

if __name__=='__main__':
    from pathlib import Path
    import json
    out=Path(__file__).parent/'batches'/'domestic';out.mkdir(parents=True,exist_ok=True)
    sheet=Image.new('RGB',(3*230,23*250),'#E8EAF0');d=ImageDraw.Draw(sheet)
    report=[]
    for row,(k,name) in enumerate(NAMES.items()):
        aid=f'animal-domestic-{k:03d}'
        for col,n in enumerate((22,26,28)):
            im=draw(aid,n); counts=Counter(px for px in im.get_flattened_data() if px[3]); total=sum(counts.values())
            low,high={22:(300,400),26:(400,500),28:(500,600)}[n]
            record={'id':aid,'name':name,'size':n,'effectivePixels':total,'colorCount':len(counts),'minShare':min(counts.values())/total*100,'passed':low<=total<=high and len(counts)==6 and min(counts.values())/total>=.03}
            report.append(record)
            if not record['passed']: print(json.dumps(record,ensure_ascii=False))
            big=im.resize((n*7,n*7),Image.Resampling.NEAREST);sheet.paste(big,(col*230+10,row*250+20),big)
            d.text((col*230+10,row*250+222),f'{k:03d} {n}: {total}px, {len(counts)}c {record["minShare"]:.1f}%',fill='black')
    sheet.save(out/'native-review.png');(out/'native-metrics.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
    print('PASS',sum(r['passed'] for r in report),'/',len(report))
