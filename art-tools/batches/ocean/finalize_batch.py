"""Recompute batch evidence from the actual concept and native PNG files."""
from pathlib import Path
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
import sys
from PIL import Image, ImageDraw, ImageFont

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parents[1]))
from draw_ocean_batch import draw, PALETTE, NAMES
from color_science import palette_metrics

def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def main():
    p=HERE/'concept-provenance.json'
    provenance=json.loads(p.read_text(encoding='utf-8'))
    expected={f'animal-ocean-{k:03d}' for k in NAMES}
    assert len(provenance['records'])==23
    assert {r['id'] for r in provenance['records']}==expected
    font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',15)
    sheet=Image.new('RGB',(5*250,5*280),'#eef2f6');d=ImageDraw.Draw(sheet)
    for index,record in enumerate(provenance['records']):
        f=HERE/'concepts'/(record['id']+'.png')
        with Image.open(f) as original:
            original.load();im=original.convert('RGBA')
            record.update({'savedFile':'concepts/'+f.name,'sha256':sha(f),'width':im.width,'height':im.height,
                           'role':'original generated concept exploration; not a strict six-color native game sprite'})
            im.thumbnail((232,235),Image.Resampling.LANCZOS)
            x=index%5*250;y=index//5*280
            sheet.paste(im,(x+(250-im.width)//2,y+25+(235-im.height)//2),im)
            d.text((x+8,y+4),record['id'],font=font,fill='#101e36')
        assert record.get('prompt') and record.get('generatedPath')
    provenance['completedAt']=datetime.now(timezone.utc).isoformat()
    provenance['method']='Actual built-in image_gen references, generated alongside independent native geometry authoring; no claim of direct pixel-perfect raster conversion.'
    p.write_text(json.dumps(provenance,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    sheet.save(HERE/'concept-contact-sheet.png')
    records=[];hashes=set()
    for animal_id in sorted(expected):
        with Image.open(HERE/'native'/animal_id/'large.png') as im:large=im.convert('RGBA')
        for variant,size,low,high in [('small',22,300,400),('medium',26,400,500),('large',28,500,600)]:
            f=HERE/'native'/animal_id/(variant+'.png')
            with Image.open(f) as loaded:loaded.load();im=loaded.convert('RGBA')
            assert im.size==(size,size)
            assert set(im.getchannel('A').tobytes())=={0,255}
            counts=Counter(pixel[:3] for pixel in im.get_flattened_data() if pixel[3])
            expected_colors={tuple(bytes.fromhex(h[1:])) for h in PALETTE}
            assert set(counts)==expected_colors
            total=sum(counts.values())
            assert low<=total<=high
            assert min(counts.values())/total>=.03
            assert im.tobytes()==draw(animal_id,size).tobytes()
            rgba_hash=hashlib.sha256(im.tobytes()).hexdigest()
            assert rgba_hash not in hashes;hashes.add(rgba_hash)
            not_scaled=True if size==28 else im.tobytes()!=large.resize((size,size),Image.Resampling.NEAREST).tobytes()
            assert not_scaled
            records.append({'animalId':animal_id,'variant':variant,'size':size,'effectivePixels':total,
                            'minimumColorPercent':min(counts.values())/total*100,
                            'sha256':sha(f),'rgbaSha256':rgba_hash,'reproducibleFromNativeCode':True,
                            'notNearestNeighborResizeOfLarge':not_scaled})
    metrics=palette_metrics(PALETTE)
    assert metrics['minDeltaE00']>=30
    report={'batch':'ocean-23','executedAt':datetime.now(timezone.utc).isoformat(),'passed':69,'failed':0,
            'conceptImages':23,'nativeImages':69,'distinctNativeRgbaHashes':len(hashes),
            'minimumColorPercent':min(r['minimumColorPercent'] for r in records),
            'minDeltaE00':metrics['minDeltaE00'],'palette':PALETTE,
            'sourceModuleSha256':sha(HERE.parents[1]/'draw_ocean_batch.py'),
            'records':records}
    (HERE/'batch-validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print('PASS: 23 actual original concepts, 69/69 native PNGs; identity, dimensions, alpha, exact palette, counts, >=3%, reproducibility, distinctness and separate-size authoring checked.')
    print('Minimum color share:',report['minimumColorPercent'],'minimum CIEDE2000:',report['minDeltaE00'])

if __name__=='__main__':main()
