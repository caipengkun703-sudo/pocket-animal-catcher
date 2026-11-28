"""Re-read actual domestic reference and native files; record reproducibility."""
from pathlib import Path
from datetime import datetime, timezone
import json, hashlib
from PIL import Image, ImageDraw
from build_library import ROOT, font, PALETTE
from build_full_library import SOURCE, ORIGINAL_IDS
from draw_domestic_batch import draw
from validate_library import inspect_png

HERE=Path(__file__).resolve().parent/'batches'/'domestic'
animals=[a for a in SOURCE['animals'] if a['categoryId']=='domestic' and a['animalId'] not in ORIGINAL_IDS]
records=[];concepts=[];hashes=set()
sheet=Image.new('RGB',(1250,1450),'#F5F2EA');d=ImageDraw.Draw(sheet)
for index,a in enumerate(animals):
    aid=a['animalId'];reference=HERE/'concepts'/f'{aid}.png'
    source=json.loads(reference.with_suffix('.json').read_text(encoding='utf8'))
    assert source['animalId']==aid and source['prompt'] and source['sourcePath']
    with Image.open(reference) as original:
        original.load();im=original.convert('RGBA');w,h=im.size
        assert w>28 and h>28
        im.thumbnail((232,235),Image.Resampling.LANCZOS)
        x=index%5*250;y=index//5*290
        d.text((x+8,y+6),f"{a['displayNumber']:03d} {a['name']}",font=font(20),fill=PALETTE[0])
        sheet.paste(im,(x+(250-im.width)//2,y+35+(235-im.height)//2),im)
    concepts.append({**source,'sha256':hashlib.sha256(reference.read_bytes()).hexdigest(),'width':w,'height':h,
                     'role':'Original generated concept exploration, not a strict six-color game PNG'})
    directory=ROOT/'domestic'/aid
    large=Image.open(directory/'large.png').convert('RGBA')
    for variant,size in [('small',22),('medium',26),('large',28)]:
        path=directory/f'{variant}.png';stats,_=inspect_png(path,variant)
        image=Image.open(path).convert('RGBA')
        assert not stats['errors'] and not stats['warnings']
        assert draw(aid,size).tobytes()==image.tobytes()
        assert stats['decodedPixelSha256'] not in hashes;hashes.add(stats['decodedPixelSha256'])
        independent=size==28 or image.tobytes()!=large.resize((size,size),Image.Resampling.NEAREST).tobytes()
        assert independent
        records.append({'animalId':aid,'variant':variant,**stats,'reproducible':True,'notNearestResizeOfLarge':independent})
assert len(concepts)==23 and len(records)==69
report={'executedAt':datetime.now(timezone.utc).isoformat(),'batch':'domestic','passed':True,'conceptImages':23,
        'nativeImages':69,'minimumColorPercentage':min(c['percentage'] for r in records for c in r['palette']),
        'minimumDeltaE00':min(r['minDeltaE00'] for r in records),'records':records}
(HERE/'batch-validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
(HERE/'concept-provenance.json').write_text(json.dumps({'method':'Built-in image_gen concepts in parallel with independent native anatomy drawing','records':concepts},ensure_ascii=False,indent=2),encoding='utf8')
sheet.save(HERE/'concept-contact-sheet.png')
print(json.dumps({k:v for k,v in report.items() if k!='records'}))
