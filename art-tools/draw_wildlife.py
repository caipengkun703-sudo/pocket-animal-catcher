"""Original native-grid animal drawing, never resize an S/M/L image.

Each size has hand-tuned native-coordinate anatomy parameters. Pillow only
fills hard-edged integer polygons/rectangles; all output alpha is 0 or 255.
Palette is intentionally stylized for a six-colour sorting game.
"""
from PIL import Image, ImageDraw

PALETTE = ['#101E36', '#FFF5E1', '#E58116', '#8174D7', '#1CC3AD', '#F93665']
INK, CREAM, ORANGE, VIOLET, TEAL, PINK = range(6)

# Coordinates are authored for each native grid, not a resized master image.
PLANS = {
    'lion': {
        22: dict(mane=(1,1,16,15), body=(3,11,18,21), rump=(11,12,20,20),
                 face=(6,4,14,11), tail=[(18,17),(20,15),(20,9),(19,6)],
                 foot_y=19, ear_y=2, chest=(6,12,11,19)),
        26: dict(mane=(1,1,19,17), body=(3,13,22,25), rump=(13,14,23,24),
                 face=(7,5,16,13), tail=[(21,21),(24,18),(24,11),(23,7)],
                 foot_y=23, ear_y=2, chest=(7,14,13,22)),
        28: dict(mane=(1,1,21,19), body=(3,14,24,27), rump=(14,15,25,26),
                 face=(8,5,18,14), tail=[(23,23),(26,20),(26,11),(25,7)],
                 foot_y=25, ear_y=2, chest=(8,15,14,24)),
    },
    'giraffe': {
        22: dict(body=(0,13,21,18), neck=[(9,17),(9,4),(17,4),(19,17)],
                 head=(5,2,21,9), leg_y=16, horn_y=0, ear=(3,3,8,6)),
        26: dict(body=(0,15,25,21), neck=[(11,20),(11,5),(20,5),(22,20)],
                 head=(7,2,25,10), leg_y=19, horn_y=0, ear=(4,4,10,7)),
        28: dict(body=(0,15,27,23), neck=[(12,22),(12,5),(22,5),(24,22)],
                 head=(7,2,27,10), leg_y=21, horn_y=0, ear=(4,4,11,8)),
    },
    'clownfish': {
        22: dict(body=(4,3,21,19), tail=[(6,9),(1,3),(0,5),(0,18),(1,20),(6,14)],
                 dorsal=[(6,5),(8,1),(15,1),(19,5)], lower=[(8,17),(9,21),(16,21),(18,17)], band=(9,10), eye=(17,7)),
        26: dict(body=(5,3,25,22), tail=[(7,10),(1,3),(0,5),(0,22),(1,24),(7,16)],
                 dorsal=[(7,5),(9,1),(18,1),(22,6)], lower=[(9,21),(10,25),(19,25),(21,21)], band=(11,13), eye=(21,8)),
        28: dict(body=(5,3,27,25), tail=[(8,11),(1,3),(0,5),(0,24),(1,26),(8,18)],
                 dorsal=[(7,6),(10,1),(19,1),(24,7)], lower=[(10,23),(11,27),(20,27),(23,22)], band=(12,15), eye=(23,8)),
    },
    'dolphin': {
        22: dict(body=[(4,17),(2,14),(2,10),(4,6),(7,3),(11,1),(15,1),(18,3),(19,5),(21,5),(21,8),(18,9),(16,10),(14,13),(11,16),(8,18)],
                 tail=[(4,16),(7,16),(9,18),(12,20),(12,21),(9,21),(6,20),(3,21),(0,21),(0,19),(2,17)],
                 dorsal=[(5,7),(3,3),(4,0),(6,1),(9,4)], snout=(17,5,21,8),
                 flipper=[(11,9),(15,10),(18,14),(20,17),(17,18),(14,15),(10,12)],
                 belly=[(4,15),(8,11),(12,8),(18,8),(16,11),(12,15),(8,18),(5,18)],eye=(15,5)),
        26: dict(body=[(4,20),(2,17),(2,12),(4,8),(8,4),(13,2),(18,2),(21,4),(22,6),(25,6),(25,9),(22,11),(19,12),(16,15),(13,18),(9,21)],
                 tail=[(5,19),(8,19),(11,21),(15,24),(15,25),(11,25),(7,23),(3,25),(0,25),(0,22),(3,20)],
                 dorsal=[(6,9),(3,4),(4,0),(7,1),(11,5)], snout=(20,6,25,10),
                 flipper=[(13,11),(18,12),(21,17),(23,21),(20,22),(16,18),(12,14)],
                 belly=[(4,17),(8,13),(13,9),(21,9),(19,13),(15,17),(10,21),(6,21)],eye=(18,6)),
        28: dict(body=[(4,22),(1,18),(1,13),(4,8),(8,4),(13,2),(19,2),(22,4),(24,6),(27,6),(27,10),(24,12),(21,13),(18,17),(14,20),(9,23)],
                 tail=[(5,21),(9,21),(11,23),(15,25),(15,27),(11,27),(7,25),(3,27),(0,27),(0,24),(3,22)],
                 dorsal=[(6,9),(3,4),(4,0),(8,1),(12,5)], snout=(21,6,27,11),
                 flipper=[(14,12),(20,13),(23,18),(25,22),(22,24),(18,20),(13,16)],
                 belly=[(3,18),(8,13),(14,10),(23,10),(21,14),(17,19),(11,23),(6,23)],eye=(19,6)),
    },
}


class Painter:
    def __init__(self, size):
        self.n = size
        self.mask = Image.new('L', (size, size), 0)
        self.m = ImageDraw.Draw(self.mask)
        self.img = Image.new('RGBA', (size, size), PALETTE[INK])
        self.d = ImageDraw.Draw(self.img)

    def shape(self, method, points, color, **kwargs):
        getattr(self.m, method)(points, fill=255, **kwargs)
        getattr(self.d, method)(points, fill=PALETTE[color], **kwargs)

    def paint(self, method, points, color, **kwargs):
        getattr(self.d, method)(points, fill=PALETTE[color], **kwargs)

    def finish(self):
        # Exactly one native pixel contour, including concave spaces.
        a = self.mask.load()
        pixels = self.img.load()
        ink = tuple(bytes.fromhex(PALETTE[INK][1:])) + (255,)
        for y in range(self.n):
            for x in range(self.n):
                if not a[x, y]:
                    pixels[x, y] = (0, 0, 0, 0)
                elif any(nx < 0 or ny < 0 or nx >= self.n or ny >= self.n or not a[nx, ny]
                         for nx, ny in [(x-1,y),(x+1,y),(x,y-1),(x,y+1)]):
                    pixels[x, y] = ink
        return self.img


def _lion(n, q):
    p = Painter(n)
    mx,my,mr,mb=q['mane']; bx,by,br,bb=q['body']; fx,fy,fr,fb=q['face']
    p.shape('line',q['tail'],PINK,width=3)
    tx,ty=q['tail'][-1]
    p.shape('rectangle',(tx-1,ty-2,tx+1,ty+1),PINK)
    p.shape('ellipse',q['body'],VIOLET)
    p.shape('ellipse',q['rump'],VIOLET)
    p.shape('rectangle',(bx+1,by+3,bx+6,bb),VIOLET)
    p.shape('rectangle',(bx+8,by+3,bx+13,bb),VIOLET)
    p.shape('ellipse',q['mane'],ORANGE)
    p.shape('rectangle',(mx+3,my,mx+6,my+3),ORANGE)
    p.shape('rectangle',(mr-6,my,mr-3,my+3),ORANGE)
    p.paint('polygon',[(mx+2,mb-6),(mx+4,mb-1),(mx+7,mb),(mx+6,mb-6)],PINK)
    p.paint('rectangle',(mr-3,my+5,mr-1,my+9),PINK)
    cx,cy,cr,cb=q['chest']
    p.paint('polygon',[(cx,cy),(cr,cy),(cr-1,cb),(cx+2,cb-2)],TEAL)
    p.paint('ellipse',q['face'],CREAM)
    eye_width=2 if n>=26 else 1
    p.paint('rectangle',(fx+1,fy+2,fx+eye_width,fy+3),INK)
    p.paint('rectangle',(fr-1-eye_width,fy+2,fr-2,fy+3),INK)
    center=(fx+fr)//2
    p.paint('rectangle',(center,fb-3,center+1,fb-2),INK)
    p.paint('rectangle',(center-1,fb-1,center+2,fb-1),INK)
    p.paint('rectangle',(mx+4,my+2,mx+5,my+3),CREAM)
    p.paint('rectangle',(mr-5,my+2,mr-4,my+3),CREAM)
    y=q['foot_y']
    p.paint('rectangle',(bx+1,y,bx+6,bb),CREAM)
    p.paint('rectangle',(bx+8,y,bx+13,bb),CREAM)
    p.paint('line',[(bx+7,by+5),(bx+7,bb-1)],INK,width=1)
    return p.finish()


def _giraffe(n,q):
    p=Painter(n)
    bx,by,br,bb=q['body']; hx,hy,hr,hb=q['head']; ly=q['leg_y']
    p.shape('line',[(2,by+2),(0,by-2),(0,by+6)],VIOLET,width=2)
    p.shape('ellipse',q['body'],ORANGE)
    for x in [bx+3,bx+8,br-7,br-2]:
        p.shape('rectangle',(x-1,ly-1,x+2,n-1),ORANGE)
    p.shape('polygon',q['neck'],ORANGE)
    p.shape('ellipse',q['ear'],CREAM)
    p.shape('ellipse',q['head'],ORANGE)
    for x in [hx+3,hx+8]:
        p.shape('rectangle',(x,q['horn_y'],x+1,hy+3),VIOLET)
        p.shape('rectangle',(x-1,q['horn_y'],x+2,q['horn_y']+1),VIOLET)
    p.paint('rectangle',(hr-5,hy+4,hr,hb-1),CREAM)
    p.paint('rectangle',(hr-7,hy+3,hr-6,hy+4),INK)
    p.paint('rectangle',(hr-2,hy+5,hr-1,hy+5),INK)
    # Large, deliberate patches follow head, neck and flank anatomy.
    p.paint('rectangle',(hx+1,hy+3,hx+4,hy+5),PINK)
    nx=q['neck'][0][0]
    p.paint('polygon',[(nx+1,hb),(nx+5,hb),(nx+5,hb+4),(nx+2,hb+4)],VIOLET)
    p.paint('rectangle',(nx+4,hb+5,nx+8,hb+8),PINK)
    p.paint('rectangle',(bx+3,by+2,bx+6,by+5),VIOLET)
    p.paint('rectangle',(bx+8,by+4,bx+12,by+7),VIOLET)
    p.paint('polygon',[(bx+2,bb-3),(br-2,bb-3),(br-3,bb-1),(bx+4,bb-1)],TEAL)
    p.paint('rectangle',(bx+8,by+1,bx+11,by+3),CREAM)
    for x in [bx+3,bx+8,br-7,br-2]:
        p.paint('rectangle',(x-1,n-3,x+2,n-1),VIOLET)
    return p.finish()


def _clownfish(n,q):
    p=Painter(n);bx,by,br,bb=q['body']; a,b=q['band']; ex,ey=q['eye']
    p.shape('polygon',q['tail'],VIOLET)
    p.shape('polygon',q['dorsal'],VIOLET)
    p.shape('polygon',q['lower'],PINK)
    p.shape('ellipse',q['body'],ORANGE)
    p.paint('polygon',[(1,7),(5,11),(5,bb-5),(1,bb-1)],TEAL)
    # Three cream clownfish bands separated from orange with dark edging.
    p.paint('rectangle',(bx+1,by+2,bx+3,bb-2),INK)
    p.paint('rectangle',(bx+2,by+2,bx+2,bb-2),CREAM)
    p.paint('polygon',[(a-1,by),(b+1,by),(b,bb),(a-2,bb)],INK)
    p.paint('polygon',[(a,by),(b,by),(b-1,bb),(a-1,bb)],CREAM)
    p.paint('polygon',[(ex-3,by),(ex-1,by),(ex-2,bb),(ex-4,bb)],INK)
    p.paint('polygon',[(ex-2,by),(ex-1,by),(ex-3,bb),(ex-4,bb)],CREAM)
    p.paint('polygon',[(b+1,ey+5),(b+4,ey+4),(b+4,ey+7),(b+1,ey+9)],TEAL)
    p.paint('rectangle',(br-5,bb-7,br-1,bb-2),PINK)
    p.paint('rectangle',(ex-1,ey+1,ex,ey+2),INK)
    p.paint('rectangle',(br-2,ey+4,br,ey+4),INK)
    return p.finish()


def _dolphin(n,q):
    p=Painter(n);ex,ey=q['eye']
    p.shape('polygon',q['tail'],PINK)
    p.shape('polygon',q['dorsal'],TEAL)
    p.shape('polygon',q['body'],VIOLET)
    if n==22:
        p.paint('polygon',[(5,4),(8,4),(7,6),(5,7)],TEAL)
    p.paint('polygon',q['belly'],CREAM)
    p.paint('rectangle',q['snout'],ORANGE)
    p.shape('polygon',q['flipper'],ORANGE)
    p.paint('rectangle',(ex,ey,ex+1,ey+1),INK)
    p.paint('line',[(ex+2,ey+3),(n-2,ey+3)],INK,width=1)
    # Flipper seam marks anatomical overlap without making a detached shape.
    points=q['flipper']
    p.paint('line',[points[0],points[-1],points[-2]],INK,width=1)
    return p.finish()


def draw(key, size):
    if key not in PLANS or size not in (22,26,28):
        raise ValueError('Expected lion/giraffe/clownfish/dolphin and native size 22/26/28')
    return globals()['_'+key](size,PLANS[key][size])


def parameters(key, size):
    """Native anatomy parameters for production metadata/auditing."""
    return {'method':'native integer-polygon drawing; no inter-size resizing',
            'species':key,'nativeSize':size,'anatomy':PLANS[key][size],
            'contourWidth':1,'palette':PALETTE}


if __name__=='__main__':
    from collections import Counter
    from pathlib import Path
    out=Path(__file__).parent/'test-data'/'wildlife'
    out.mkdir(parents=True,exist_ok=True)
    sheet=Image.new('RGB',(3*240,4*270),'#edf0f6')
    d=ImageDraw.Draw(sheet)
    for j,key in enumerate(PLANS):
        for i,n in enumerate((22,26,28)):
            im=draw(key,n);im.save(out/f'{key}-{n}.png')
            counts=Counter(px[:3] for px in im.getdata() if px[3])
            total=sum(counts.values())
            print(key,n,total,{PALETTE[k]:counts[tuple(bytes.fromhex(c[1:]))] for k,c in enumerate(PALETTE)},'min%',round(min(counts.values())/total*100,2))
            zoom=im.resize((n*8,n*8),Image.Resampling.NEAREST)
            sheet.paste(zoom,(i*240+(240-n*8)//2,j*270+24),zoom)
            d.text((i*240+12,j*270+4),f'{key} {n} / {total} px',fill='#172b4d')
    sheet.save(out/'review.png')
