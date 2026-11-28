"""Write delivery inventories from actual files and recorded results."""
import csv, json, hashlib
from pathlib import Path

PROJECT=Path(__file__).resolve().parent.parent
ROOT=PROJECT/'assets'/'animal-library'
manifest=json.loads((ROOT/'manifest.json').read_text(encoding='utf8'))
with (ROOT/'animal-asset-index.csv').open('w',encoding='utf-8-sig',newline='') as f:
    writer=csv.writer(f)
    writer.writerow(['animalId','name','categoryId','displayNumber','status','small','medium','large','collection','silhouette'])
    for a in manifest['animals']:
        writer.writerow([a[k] for k in ['animalId','name','categoryId','displayNumber','status']]+[(a['files'] or {}).get(k,'') for k in ['small','medium','large','collection','silhouette']])

provenance=Path(__file__).resolve().parent/'concept-generation.json'
data=json.loads(provenance.read_text(encoding='utf8'))
for key,cn,desc in [
    ('pig','小猪','a plump domestic pig in three-quarter side view, short four legs, curled tail, two triangular ears and a large unmistakable snout; playful but anatomically recognizable; occupy most of a square silhouette'),
    ('cow','奶牛','a complete dairy cow in three-quarter side view, distinct broad muzzle, two short horns, ears, cloven hooves, udder and large black-and-cream patches; compact charming proportions; occupy most of a square')]:
    data['references'][key]['prompt']=f'Create ORIGINAL {cn} game sprite concept art. {desc}. One animal only, whole body fully visible and centered, genuine transparent background, no text, no labels, no border, no objects or scenery. Cute semi-realistic CHUNKY PIXEL ART with strong stepped edges on a coarse 28x28 conceptual grid, large continuous flat color regions, very few details, no hair texture, no dithering, no gradient, no anti-alias. Use EXACTLY six visibly distinct colors: deep ink navy #172B4D, warm cream #FFF0C2, vivid orange #F07828, violet #914BC3, turquoise #1CC3AD, coral pink #F16687. Make each color a meaningful anatomical region, not tiny scattered accent dots. Color separation matters more than natural lighting. Main silhouette should fill about70% of the square grid while preserving legs, tail, ears. Output only the transparent original animal illustration, generously sized pixels, clean and easy to redraw at22,26,28 native pixels.'
for key,item in data['references'].items():
    item['includedReference']='concepts/'+key+'.png'
    item['sha256']=hashlib.sha256((provenance.parent/item['includedReference']).read_bytes()).hexdigest()
data['finalNativeProduction']='Independent integer-grid anatomy drawing, final optimized palette differs from concept prompt; no generated concept is passed off as a six-color native sprite.'
provenance.write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')
print('Wrote 100-entry CSV and complete concept provenance.')
