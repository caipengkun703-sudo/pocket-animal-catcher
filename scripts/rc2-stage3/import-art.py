"""Import shipped Stage2 textures by digest; retain only approved runtime artifacts."""
import hashlib,json,sys,shutil
from pathlib import Path
from PIL import Image
from io import BytesIO
root=Path(__file__).resolve().parents[2]; source=Path(sys.argv[1])/'rc2-art';target=root/'wechat-minigame/art/rc2'
target.mkdir(parents=True,exist_ok=True)
def read(p):return json.loads(p.read_text(encoding='utf8'))
def write(p,value):p.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
def sha(b):return hashlib.sha256(b).hexdigest()
entries=read(source/'manifests/runtime-allowlist.json'); paths={}; files=[]
for row in entries:
 p=row['path']
 if not p.endswith('.webp') or '/originals/' in p:continue
 local=p.removeprefix('runtime/assets/')
 out=target/'textures'/local;out.parent.mkdir(parents=True,exist_ok=True)
 data=(source/p).read_bytes();assert sha(data)==row['sha256'];out.write_bytes(data)
 paths[p]='assets/rc2/'+local
 files.append({'file':'textures/'+local,'output':paths[p],'sha256':row['sha256'],'source':p})
maps=read(source/'manifests/animal-visual-map.json')
brands={v['animalId']:{'key':v['key'],'image':paths[v['home']],'atlas':paths[v['atlas']]} for v in maps if v['brand']}
islands={v['categoryId']:paths[v['island']] for v in maps}
assert len(maps)==125 and len(brands)==len(islands)==5
write(target/'visuals.json',{'brands':brands,'islands':islands,'animals':{v['animalId']:v['categoryId'] for v in maps}})
shutil.copyfile(source/'animation/rigs.json',target/'rigs.json')
# Precompute verified lossless runtime derivatives. Catalog IDs and save resource keys stay stable.
official=read(root/'wechat-minigame/generated/runtime-campaign.json')
originalRows=read(source.parent.parent/'pocket-animal-catcher-v100-rc2-stage1.3/evidence/original-art.json')
lookup={x['animalId']:x['source'] for x in originalRows if x['path'].endswith('collection.png')}
gallery={}
for c in read(source/'manifests/lossless-budget-trial.json')['candidates']:
 path=c['path']; animal=next(v for v in official if v['collection']==path)
 orig=root/lookup[animal['animalId']];pic=Image.open(orig).convert('RGBA');buf=BytesIO()
 pic.save(buf,'WEBP',lossless=True,exact=True,method=4);data=buf.getvalue()
 assert Image.open(BytesIO(data)).convert('RGBA').tobytes()==pic.tobytes()
 dest=target/'gallery'/Path(path).with_suffix('.webp').name;dest.parent.mkdir(exist_ok=True);dest.write_bytes(data)
 gallery[path]={'output':path[:-4]+'.webp','file':'gallery/'+dest.name,'original':sha(orig.read_bytes()),'sha256':sha(data)}
write(target/'files.json',files);write(target/'gallery.json',gallery)
print(len(files),'textures;',len(gallery),'pixel-identical format conversions')
