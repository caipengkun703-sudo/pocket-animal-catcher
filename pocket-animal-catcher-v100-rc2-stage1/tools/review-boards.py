"""Compose the review sheets from captured screens without altering the UI artwork."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1]
out = root / 'design'
pages = [('home','首页'),('battle','挑战'),('levels','关卡选择'),('gallery','动物图鉴'),('detail','动物详情'),
         ('win','首次通关'),('rescue','失败救援'),('lose','最终失败'),('settings','设置'),('energy','体力补充')]
def font(size, bold=False):
    return ImageFont.truetype('C:/Windows/Fonts/msyh'+('bd' if bold else '')+'.ttc',size)
def paste(board, file, xy, w):
    with Image.open(file) as src:
        src = src.convert('RGB')
        board.paste(src.resize((w,round(src.height*w/src.width)),Image.Resampling.LANCZOS),xy)
for scene,title in pages[:2]:
    w = 550
    board = Image.new('RGB',(1198,1370),'#F9F7EF')
    d = ImageDraw.Draw(board)
    d.text((36,18),'口袋动物捕捉  /  '+title,fill='#294338',font=font(35,True))
    d.text((36,81),'V1.0.0  稳定版',fill='#435763',font=font(23))
    d.text((610,81),'RC2  阶段一样例',fill='#35683C',font=font(23))
    paste(board,root/'evidence'/('old-'+scene+'.png'),(36,126),w)
    paste(board,out/(scene+'.png'),(610,126),w)
    d.text((36,1328),'同一逻辑视口 390 × 844  ·  左图为稳定版 Canvas，右图为独立浏览器原型。',fill='#526165',font=font(18))
    board.save(out/('compare-'+scene+'.jpg'),quality=93,subsampling=0)
board = Image.new('RGB',(1470,1422),'#F9F7EF')
d = ImageDraw.Draw(board)
d.text((30,15),'口袋动物捕捉   /   RC2 阶段一画面总览',font=font(32,True),fill='#294338')
for i,(scene,title) in enumerate(pages):
    col,row=i%5,i//5
    x,y=30+col*288,79+row*658
    paste(board,out/(scene+'.png'),(x,y),267)
    d.text((x,y+587),title,font=font(23,True),fill='#364D42')
board.save(out/'screens-overview.jpg',quality=91,subsampling=0)
