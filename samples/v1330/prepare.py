"""Build an isolated review copy. No writes under any production or freeze directory."""
import sys,hashlib,shutil,json,zipfile,csv,os
from pathlib import Path
from collections import Counter
if not __debug__: raise RuntimeError("assertions required")
here=Path(__file__).resolve().parent
store=Path(os.getenv('POCKET_DELIVERIES','D:/AnimalCatcher'))
base=store/'animal-catcher-175-v1.2.0-final'
dist=store/'v120-stage3.3-review'
candidate=dist/'candidate-210'
reports=dist/'reports'
old=candidate/'frozen-175'
new=candidate/'new-35'
for x in (reports,old,new): x.mkdir(parents=True,exist_ok=True)
read=lambda p:json.loads(p.read_text('utf-8-sig'))
def out(p,o): p.write_text(json.dumps(o,ensure_ascii=False,indent=2)+'\n','utf-8')
def sha(b): return hashlib.sha256(b).hexdigest()
def h(p): return sha(p.read_bytes())
def csvout(p,headers,rows):
 with p.open('w',encoding='utf-8-sig',newline='') as f:
  w=csv.writer(f);w.writerow(headers);w.writerows(rows)
def copy(p,d):
 d.parent.mkdir(exist_ok=True,parents=True)
 if not d.exists():shutil.copyfile(p,d)
 assert h(d)==h(p),p
def files(root): return sorted(p.relative_to(root).as_posix() for p in root.rglob('*') if p.is_file())
def checkbase():
 src=store/'pocket-animal-catcher-v1.2.0-stage3.2-final.zip'
 assert h(src)=='e6ecd79075575b28a0d162cdeb7afd6875bf4e692d278d9407dab1dfcc5dc601'
 assert h(base/'reports/final-175.json')=='6f77d2e486c8e110801fe7600971fba4e3ac807698b20633c48de41e4f34e771'
 entries={k:v for v,k in (r.split('  ',1) for r in (base/'SHA256SUMS.txt').read_text('utf8').splitlines())}
 entries['SHA256SUMS.txt']=h(base/'SHA256SUMS.txt')
 assert sorted(entries)==files(base) and len(entries)==1517
 with zipfile.ZipFile(src) as z:
  zs=[n for n in z.namelist() if not n.endswith('/')]
  prefix=next(n.removesuffix('reports/final-175.json') for n in zs if n.endswith('reports/final-175.json'))
  assert sorted(zs)==sorted(prefix+n for n in entries)
  for n,dig in entries.items():
   assert sha(z.read(prefix+n))==dig,n
   copy(base/n,old/n)
   assert h(old/n)==dig
 assert files(old)==files(base)
 rows=read(old/'reports/final-175.json')['levels']
 out(reports/'baseline.json',dict(source=src.name,sha256=h(src),frozen=h(base/'SHA256SUMS.txt'),originalFileCount=len(entries),equalFiles=len(entries),originalLevels=len(rows),indexSHA256=entries['reports/final-175.json'],selected=[i['displayOrder'] for i in rows if i['stage31Adopted']],kept132=rows[131]['fingerprint'],beforeAndAfterEqual=True))
 print('Protected',len(entries),'files including Stage3.2 manifest, original zip = freeze = copy')
def audit():
 import sys
 sys.dont_write_bytecode=True
 sys.path.insert(0,str(here.parents[1]/'art-tools'))
 from color_science import palette_metrics
 from PIL import Image
 result=[]
 for row in read(here/'order.json'):
  key=row['id']
  p=here/'art'/(key+'.json')
  if not p.exists():continue
  a=read(p);rows=a['rows'];pal=a['palette']
  w=len(rows[0]);ht=len(rows)
  assert all(len(s)==w for s in rows) and max(w,ht)<=64
  assert set(''.join(rows))==set('.012345') and len(set(pal))==6
  cells={(x,y) for y,s in enumerate(rows) for x,c in enumerate(s) if c!='.'}
  size=len(cells)
  stack=[cells.pop()]
  while stack:
   x,y=stack.pop()
   for pt in [(x,y+1),(x,y-1),(x-1,y),(x+1,y)]:
    if pt in cells:cells.remove(pt);stack.append(pt)
  rgb=b''.join(b'\0'*4 if c=='.' else bytes.fromhex(pal[int(c)][1:]+'FF') for c in ''.join(rows))
  pic=Image.open(p.with_suffix('.png')).convert('RGBA')
  big=Image.open(p.with_name(key+'-large.png')).convert('RGBA')
  assert pic.size==(w,ht) and pic.tobytes()==rgb
  assert big.size==(w*12,ht*12) and big.tobytes()==pic.resize(big.size,Image.Resampling.NEAREST).tobytes()
  color=palette_metrics(pal)
  err=[]
  if not 400<=size<=1000:err.append('count')
  if cells:err.append('parts')
  if not color['passesMinimum20']:err.append('contrast')
  if err:print(key,err,len(cells),size,round(color['minDeltaE00'],3))
  assert a['id']==key and a['name']==row['name']
  result.append(dict(order=row['order'],name=a['name'],id=key,animalId=row['animalId'],width=w,height=ht,pixels=size,otherParts=len(cells),rgbaSha256=sha(rgb),fileSha256=h(p.with_suffix('.png')),matrixSha256=h(p),largeSha256=h(p.with_name(key+'-large.png')),native=True,nearest12x=True,traits=a['traits'],**color))
 assert len(set(r['rgbaSha256'] for r in result))==len(result)
 out(reports/'art-check.json',result)
 print('Native',len(result),'minDE',min(r['minDeltaE00'] for r in result),'pixels',min(r['pixels'] for r in result),max(r['pixels'] for r in result))
 if len(result)==35:
  for r in result:assert 400<=r['pixels']<=1000 and r['otherParts']==0,r['name']
  csvout(reports/'art-35.csv',['关号','名称','编号','动物ID','宽','高','有效格','最小ΔE00','配色','辨识特点','原生PNG','矩阵','12倍预览','原生SHA256'],([r['order'],r['name'],r['id'],r['animalId'],r['width'],r['height'],r['pixels'],round(r['minDeltaE00'],3),' '.join(r['palette']),r['traits'],*['../candidate-210/new-35/art/'+r['id']+s for s in ['.png','.json','-large.png']],r['fileSha256']] for r in result))
if __name__=='__main__':
 if 'freeze' in sys.argv:checkbase()
 audit()
