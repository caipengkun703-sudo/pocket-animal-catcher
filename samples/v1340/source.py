"""Stage 3.4. Reconstruct the read-only input tree only from the approved Stage 3.3 archive."""
from pathlib import Path, PurePosixPath
import csv, json, hashlib, zipfile, os, sys
if not __debug__: raise RuntimeError('Assertions must be enabled')
HOME=Path(os.getenv('ANIMAL_DELIVERIES','D:/AnimalCatcher'))
TARGET='animal-catcher-210-v1.2.0-final'
ROOT=HOME/TARGET
SRC=HOME/'v120-stage3.3-review'
ARCHIVE=HOME/'pocket-animal-catcher-v1.2.0-stage3.3-review.zip'
SHA='fe554101812b49aad6ed3b303db26eb678570bd7ea1158c608d61072e25eb16f'
CAT='5e53b3d4d306734aced88e31c99da3252f44bcf8e628deab2fbe10c4b6f53879'
HEAD='bb9b3a00c76d7de066310efbe8004c8c67bb91c2'
FINAL=HOME/'pocket-animal-catcher-v1.2.0-stage3.4-final.zip'
HERE=Path(__file__).resolve().parent
def sha(data):return hashlib.sha256(data).hexdigest()
def put(p,data):
 p.parent.mkdir(exist_ok=True,parents=True)
 p.write_bytes(data if isinstance(data,bytes) else data.encode('utf-8'))
def dump(p,data):put(p,json.dumps(data,ensure_ascii=False,indent=2)+'\n')
def read(p):return json.loads(p.read_text(encoding='utf-8-sig'))
def table(p,cols,rows):
 p.parent.mkdir(exist_ok=True,parents=True)
 with p.open('w',encoding='utf-8-sig',newline='') as f:
  w=csv.writer(f);w.writerow(cols);w.writerows(rows)
def paths(root):return sorted(f.relative_to(root).as_posix() for f in root.rglob('*') if f.is_file())
def manifest(data):
 m={}
 for l in data.decode('utf-8-sig').splitlines():
  digest,name=l.split('  ',1)
  assert len(bytes.fromhex(digest))==32
  assert not PurePosixPath(name).is_absolute() and not {'..','.',''}&set(name.split('/'))
  assert ':' not in name and '\\' not in name and name not in m
  m[name]=digest
 return m
def stage(build):
 assert sha(ARCHIVE.read_bytes())==SHA==Path(str(ARCHIVE)+'.sha256').read_text(encoding='utf-8-sig').split()[0]
 if build:
  assert not ROOT.exists() and not FINAL.exists(), 'Existing freeze protected'
 with zipfile.ZipFile(ARCHIVE) as z:
  outer=manifest(z.read('SHA256SUMS.txt'))
  outer['SHA256SUMS.txt']=sha(z.read('SHA256SUMS.txt'))
  assert sorted(outer)==sorted(z.namelist()) and len(outer)==2133
  inner=manifest(z.read('candidate-210/SHA256SUMS.txt'))
  inner['SHA256SUMS.txt']=sha(z.read('candidate-210/SHA256SUMS.txt'))
  assert len(inner)==2018 and inner['index.json']==CAT
  assert sorted(inner)==paths(SRC/'candidate-210')
  history={'reports/verify-210.json','reports/gallery-210.csv','reports/stage4-80.csv','reports/curve-210.csv','reports/boards/curve-210.png','reports/difficulty.md','reports/boards/new-35.png','reports/boards/related.png','reports/git.txt','reports/protection.md','reports/protected-code.json','reports/baseline.json'}
  history.update(f'reports/boards/class-0{i}.png' for i in range(1,8))
  assert history.issubset(outer)
  trace=[]
  for k in sorted(outer):
   data=z.read(k)
   assert sha(data)==outer[k],k
   assert sha((SRC/k).read_bytes())==outer[k],k
   if k.startswith('candidate-210/'):
    short=k.removeprefix('candidate-210/')
    assert inner[short]==outer[k]
    path=ROOT/'content'/short
    if build:put(path,data)
    current=sha(path.read_bytes())
    assert current==inner[short],k
    trace.append([k,path.relative_to(ROOT).as_posix(),len(data),outer[k],current,'一致'])
   elif k in history:
    dest=ROOT/'history/stage3.3'/k
    if build:put(dest,data)
    assert sha(dest.read_bytes())==outer[k]
  assert len(trace)==2018 and paths(ROOT/'content')==sorted(inner)
  if build:
   put(ROOT/'history/stage3.3/SHA256SUMS.txt',z.read('SHA256SUMS.txt'))
   table(ROOT/'reports/compare-2018.csv',['Stage3.3 路径','冻结路径','字节','Stage3.3 SHA-256','冻结 SHA-256','结论'],trace)
   dump(ROOT/'reports/source.json',{'file':ARCHIVE.name,'sha256':SHA,'git':HEAD,'archiveVerified':len(outer),'localReviewMatched':len(outer),'sourceManifest':outer['SHA256SUMS.txt'],'contentIndex':CAT,'candidateManifest':inner['SHA256SUMS.txt'],'unchangedFiles':len(trace),'changedFiles':0,'unchangedBytes':sum(r[2] for r in trace),'excludedFromRuntime':['Stage3.3 web trial','WeChat trial','player state']})
  print('Stage3.3 source verified:',len(outer),'archive + local;',len(trace),'candidate files identical,',sum(r[2] for r in trace),'bytes')
if __name__=='__main__':stage('--init' in sys.argv)
