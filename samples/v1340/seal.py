"""Seal after all tests. Never replace an existing archive or an already sealed baseline."""
from source import *
from report import git,unchanged,work
import subprocess
from datetime import datetime,timedelta,timezone
from tempfile import TemporaryDirectory
def fresh():
 assert not FINAL.exists() and not Path(str(FINAL)+'.sha256').exists(),FINAL
 assert not (ROOT/'SHA256SUMS.txt').exists()
def run(root):
 result=subprocess.run(['node',str(root/'verify.mjs')],cwd=root,stdout=subprocess.PIPE,check=True)
 log=result.stdout.decode('utf8')
 assert f'PASS {TARGET}' in log
 print(log)
 return log
def seal():
 fresh()
 stage(False)
 assert git('rev-parse','HEAD^')==HEAD
 assert git('status','--porcelain')==''
 unchanged()
 commit=git('rev-parse','HEAD')
 diff=git('diff','--name-only',HEAD,commit).splitlines()
 assert diff and all(name.startswith('samples/v1340/') for name in diff)
 put(ROOT/'reports/git.txt',git('branch','--show-current')+'\n'+git('log','-1','--format=%H%n%s')+'\nStage3.3 '+HEAD+'\n'+git('diff','--stat',HEAD,commit)+'\n')
 paths_to_keep=['index.json','animals.json','categories.json','gallery/index.json','gallery/validation.json','reports/replay-210.json','reports/validation-210.json','reports/hashes-210.csv','reports/pixel-check.json','content/SHA256SUMS.txt','content/index.json','reports/production.json','reports/test-summary.json','reports/navigation.json']
 freeze=dict(baseline=TARGET,version='1.2.0',stage='3.4',status='frozen',date='2026-12-15',timezone='Asia/Shanghai',
             source=read(ROOT/'reports/source.json'),toolingCommit=commit,productionIntegrated=False,approval='策划确认 Stage3.3 美术、难度专项与真机验收通过。跳过 Stage3.3.1。',
             officialContent=True,authoritative='index.json',displayOrder='displayOrder',categoryOrder='categoryOrder',
             changesToApprovedData=0,newStrategyGames=0,newPhoneTests=0,newHDAssets=0,wechatUploaded=False,
             checks=read(ROOT/'reports/checks.json'),replay=read(ROOT/'reports/replay-210.json')['full'],
             gallery={'approved':130,'pending_review':4,'to_create':76},
             indexes={p:sha((ROOT/p).read_bytes()) for p in paths_to_keep})
 dump(ROOT/'freeze.json',freeze)
 values={k:sha((ROOT/k).read_bytes()) for k in paths(ROOT)}
 assert len(values)==len(set(k.lower() for k in values))
 put(ROOT/'SHA256SUMS.txt',''.join(v+'  '+k+'\n' for k,v in values.items()))
 values['SHA256SUMS.txt']=sha((ROOT/'SHA256SUMS.txt').read_bytes())
 local=run(ROOT)
 put(work/'verified-local.txt',local)
 print('Formal content digest',values['SHA256SUMS.txt'],flush=True)
 with zipfile.ZipFile(FINAL,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
  for k in sorted(values):z.write(ROOT/k,TARGET+'/'+k)
 with TemporaryDirectory(prefix='v1340-check-',dir=work) as tmp:
  target=Path(tmp)/TARGET
  with zipfile.ZipFile(FINAL) as z:
   assert z.namelist()==[TARGET+'/'+k for k in sorted(values)]
   for k in sorted(values):
    b=z.read(TARGET+'/'+k)
    assert sha(b)==values[k],k
    put(target/k,b)
  assert paths(target)==sorted(values)
  check=run(target)
  assert check==local
  put(work/'verified-archive.txt',check)
 unchanged()
 digest=sha(FINAL.read_bytes())
 put(Path(str(FINAL)+'.sha256'),digest+'  '+FINAL.name+'\n')
 summary=dict(files=len(values),verifiedMembers=len(values),localReplay=True,unpackedReplay=True,sha256=digest,bytes=FINAL.stat().st_size,manifestSha256=values['SHA256SUMS.txt'],commit=commit)
 dump(work/'archive-result.json',summary)
 print(summary)
if __name__=='__main__':seal()
