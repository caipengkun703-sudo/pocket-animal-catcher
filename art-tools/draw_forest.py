"""Two original, individually grid-authored forest animal sprites. No bitmap resampling.

Each size selects its own anatomy bounding boxes and detail sizes. All drawing is
onto the final native grid with integer coordinates, without antialiasing.
"""
from PIL import Image, ImageDraw

HEX = ['#101E36','#FFF5E1','#E58116','#8174D7','#1CC3AD','#F93665']
C = [tuple(bytes.fromhex(h[1:]))+(255,) for h in HEX]

def draw(key, size):
    if size not in (22,26,28): raise ValueError(size)
    im = Image.new('RGBA',(size,size))
    d = ImageDraw.Draw(im)
    def ellipse(b,c,outline=True): d.ellipse(b,fill=C[c],outline=C[0] if outline else None)
    def poly(p,c,outline=True): d.polygon(p,fill=C[c],outline=C[0] if outline else None)
    def rect(b,c): d.rectangle(b,fill=C[c])
    def line(p,c,w=1): d.line(p,fill=C[c],width=w)
    if key=='fox':
        # Tail, haunch, chest and ears were rebalanced independently at each grid.
        cfg={22: dict(body=(4,7,20,21),head=(7,3,21,13),tail=[(1,8),(5,6),(7,10),(6,15),(13,18),(15,21),(3,21),(0,17),(0,12)], ears=[[(7,0),(7,7),(13,5)],[(17,0),(16,6),(21,5)]]),
             26: dict(body=(5,9,24,25),head=(8,4,25,16),tail=[(1,10),(6,7),(9,11),(7,17),(15,21),(17,25),(3,25),(0,20),(0,14)],ears=[[(8,0),(8,9),(15,6)],[(20,0),(19,7),(25,6)]]),
             28: dict(body=(5,9,26,27),head=(9,4,27,17),tail=[(1,10),(7,7),(10,11),(8,18),(17,23),(18,27),(3,27),(0,22),(0,15)],ears=[[(9,0),(9,9),(16,6)],[(22,0),(20,8),(27,6)]])}[size]
        if nsize := {26: (8,10,22,25), 28: (8,10,24,27)}.get(size):
            cfg['body']=nsize
            hx,hy,hr,hb=cfg['head']; cfg['head']=(hx+1,hy+1,hr,hb)
            if size==26:
                cfg['head']=(hx+1,hy+1,hr,hb-2)
                # M has shorter, blunt ear tips, preserving the triangular ears.
                cfg['ears'][0][0]=(8,1); cfg['ears'][1][0]=(20,1)
        poly(cfg['tail'],3)
        ellipse(cfg['body'],2)
        # Tail wraps across the haunch; a single broad cyan plane, cream end.
        n=size
        poly([(0,n-10),(3,n-12),(5,n-8),(10,n-6),(n-9,n-4),(n-8,n-1),(3,n-1),(0,n-5)],4)
        poly([(1,n-10),(3,n-12),(5,n-8),(4,n-4),(1,n-5)],1,False)
        bx,by,br,bb=cfg['body']
        ellipse((bx+3,by+3,br-2,bb-2),3,False)
        for ear in cfg['ears']: poly(ear,2)
        for ear in cfg['ears']:
            x,y=ear[0]; poly([(x+1,y+2),(x+1,ear[1][1]-1),(ear[2][0]-2,ear[2][1])],5,False)
        ellipse(cfg['head'],2)
        hx,hy,hr,hb=cfg['head']; mid=(hx+hr)//2
        # Fox cheek ruff and tapering white chest are distinct from panda muzzle.
        poly([(hx,hy+7),(mid,hy+8),(hr-1,hy+6),(hr,hb-2),(mid+1,hb),(hx-1,hb-3)],1,False)
        poly([(mid-2,hb-1),(hr-4,hb-1),(hr-5,n-5),(mid,n-4),(mid-3,n-9)],1,False)
        eye_y=hy+5
        rect((mid-1,eye_y,mid,eye_y+1),0); rect((hr-3,eye_y-1,hr-2,eye_y),0)
        rect((hr-2,hb-5,hr,hb-4),0)
        line([(hr-1,hb-3),(hr-3,hb-2),(hr-5,hb-3)],0)
        # Both front socks/feet visible; dark separates limbs without extra colors.
        rect((mid,n-6,mid+2,n-1),0); rect((hr-4,n-7,hr-2,n-1),0)
        # Ear inner planes remain visible after overlapping head.
        x0=cfg['ears'][0][0][0]; x1=cfg['ears'][1][0][0]
        poly([(x0+1,2),(x0+1,6),(x0+4,5)],5,False)
        poly([(x1,2),(x1-1,5),(min(n-1,x1+2),4)],5,False)
    elif key=='panda':
        cfg={22: dict(head=(3,3,20,13),body=(2,10,20,21),ears=[(2,1,7,6),(15,1,20,6)],foot=6),
             26: dict(head=(4,3,23,15),body=(3,11,23,25),ears=[(3,1,9,6),(17,1,23,6)],foot=7),
             28: dict(head=(4,3,25,16),body=(3,12,25,27),ears=[(3,1,10,7),(19,1,25,7)],foot=8)}[size]
        n=size; f=cfg['foot']
        ellipse(cfg['body'],3)
        ellipse((7,n//2+1,n-6,n-2),1)
        # Rounded black shoulders preserve the giant panda's diagnostic markings.
        ellipse((1,n//2,6 if n==22 else 8,n-5),3)
        ellipse((n-8,n//2,n-2,n-5),0)
        for b in cfg['ears']: ellipse(b,0)
        ellipse(cfg['head'],1)
        hx,hy,hr,hb=cfg['head']
        ellipse((hx+3,hy+3,hx+7,hy+7),0)
        ellipse((hr-7,hy+3,hr-3,hy+7),0)
        rect((hx+5,hy+4,hx+5,hy+5),1); rect((hr-5,hy+4,hr-5,hy+5),1)
        mx=(hx+hr)//2
        poly([(mx-1,hb-5),(mx+2,hb-5),(mx,hb-3)],0,False)
        line([(mx-3,hb-3),(mx-2,hb-2),(mx,hb-3),(mx+2,hb-2),(mx+3,hb-3)],0)
        # Coral cheek planes occupy real face surface, not isolated filler dots.
        ellipse((hx+1,hb-5,hx+4,hb-2),5,False)
        ellipse((hr-4,hb-5,hr-1,hb-2),5,False)
        ellipse((2,n-f-1,f+2,n-1),2)
        ellipse((n-f-3,n-f-1,n-2,n-1),2)
        ellipse((3,n-f+1,f,n-3),4,False)
        ellipse((n-f-1,n-f+1,n-3,n-3),4,False)
        line([(4,n-3),(4,n-4)],0)
        line([(n-5,n-3),(n-5,n-4)],0)
    else: raise ValueError(key)
    return im

if __name__=='__main__':
    from collections import Counter
    from pathlib import Path
    root=Path(__file__).resolve().parent/'review'
    root.mkdir(exist_ok=True)
    sheet=Image.new('RGB',(3*280,2*310),'#E6E8EB'); d=ImageDraw.Draw(sheet)
    for row,key in enumerate(('fox','panda')):
        for col,n in enumerate((22,26,28)):
            im=draw(key,n); c=Counter(p for p in im.getdata() if p[3])
            print(key,n,sum(c.values()),len(c),list(c.values()))
            big=im.resize((n*9,n*9),Image.Resampling.NEAREST)
            sheet.paste(big,(col*280, row*310),big)
            d.text((col*280,row*310+260),f'{key} {n} / {sum(c.values())}',fill='black')
    sheet.save(root/'forest.png')
