"""Render catalog overviews from delivered PNGs, without changing animal art."""
from PIL import Image, ImageDraw
from build_library import ROOT, PALETTE, font, checker
from build_full_library import refresh_index, category_sheets
manifest,metadata=refresh_index()
assert len(manifest['producedAnimalIds'])==100
sheet=Image.new('RGB',(1600,2000),'#F5F2EA');d=ImageDraw.Draw(sheet)
d.text((24,12),'动物捕捉器 · 100种六色像素动物',font=font(32,True),fill=PALETTE[0])
d.text((24,58),'四大分类 · S / M / L独立原生网格 · 500张核心PNG · ΔE00 ≥ 31.163',font=font(18),fill='#586477')
for i,a in enumerate(manifest['animals']):
    x=8+(i%10)*159;y=100+(i//10)*189
    d.rounded_rectangle((x,y,x+151,y+180),radius=8,fill='white')
    im=Image.open(ROOT/a['files']['large']).convert('RGBA').resize((112,112),Image.Resampling.NEAREST)
    checker(sheet,(x+19,y+31,112,112),8);sheet.paste(im,(x+19,y+31),im)
    d.text((x+8,y+7),f"{a['displayNumber']:03d} {a['name']}",font=font(15,True),fill=PALETTE[0])
    values=metadata[a['animalId']]['variants']
    d.text((x+8,y+151),'/'.join(str(values[v]['effectivePixels']) for v in ['small','medium','large']),font=font(14),fill='#586477')
sheet.save(ROOT/'contact-sheets'/'library-100.png')
for category in ['domestic','forest','grassland','ocean']:category_sheets(manifest,metadata,category)
print('Rendered 100-animal overview plus 20 category/color-vision sheets from actual PNGs.')
