"""Build a standalone review UI. No network or game modules are required at runtime."""
import json
import shutil
import sys
import zipfile
from pathlib import Path

root = Path(sys.argv[1] if len(sys.argv)>1 else 'D:/AnimalCatcher')
out = root/'v120-stage4.1-review'
src = Path(__file__).resolve().parent
source = root/'pocket-animal-catcher-v1.2.0-stage4.1-art-review.zip'
manifest = json.loads((out/'art/manifest.json').read_text('utf-8'))
ui = out/'art/ui'
ui.mkdir(exist_ok=True)
with zipfile.ZipFile(source) as z:
    for name in ('open-album.webp','sky.webp'):
        (ui/name).write_bytes(z.read('ui/assets/rc2/'+name))
    legacy=json.loads(z.read('ui/assets/data.js').decode('utf8').strip().removeprefix('window.ART_REVIEW=').removesuffix(';'))['data']
old={x['animalId']:x for x in legacy}
groups=[]
for group in ['domestic','forest','grassland','ocean','zoo','prehistoric','insect']:
    names={a['categoryName'] for a in manifest['animals'] if a['category']==group}
    assert len(names)==1
    groups.append(dict(id=group,name=names.pop()))
animals=[]
for a in manifest['animals']:
    previous=old.get(a['animalId'])
    if a['hd']:
        assert (previous['id'],previous['name'],previous['levelId'],previous['n'])==(a['id'],a['name'],a['levelId'],a['displayOrder'])
    animals.append(dict(id=a['id'],n=a['displayOrder'],pos=a['categoryOrder'],animalId=a['animalId'],levelId=a['levelId'],
                        group=a['category'],name=a['name'],status=a['status'],pixel=a['pixel']['file'],
                        hd=a['hd'] and a['hd']['file'],shadow=a['shadow'] and a['shadow']['file'],
                        caption=previous['caption'] if a['hd'] else ''))
scenes=[dict(id=s['id'],name=s['name'],url=s['render']['file']) for s in manifest['scenes']]
data=dict(animals=animals,groups=groups,scenes=scenes)
(out/'data.js').write_text('window.GALLERY='+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
for name in ('index.html','gallery.css','gallery.js','review.html'):
    shutil.copyfile(src/name,out/name)
print(out/'index.html')
