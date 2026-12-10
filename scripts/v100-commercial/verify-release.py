"""Verify the frozen release against the accepted RC2 and records produced by this run.
Run from the release checkout, with EVIDENCE and RC2_EVIDENCE directories as arguments.
"""
from pathlib import Path
from collections import Counter, defaultdict
import sys, json, hashlib, subprocess, re, shutil
from PIL import Image
out,old=map(lambda p:Path(p).resolve(),sys.argv[1:3])
repo=Path.cwd();p=repo/'wechat-minigame';dist=p/'dist'
def read(f):return json.loads(Path(f).read_text(encoding='utf-8-sig'))
def put(f,x):(out/f).write_text(json.dumps(x,ensure_ascii=False,indent=2),encoding='utf8')
def sha(f):
    with Path(f).open('rb') as h:return hashlib.file_digest(h,'sha256').hexdigest()
def git(*a):return subprocess.check_output(['git',*a],encoding='utf8').strip()
def canonical(x):return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(',',':')).encode()).hexdigest()
rc=git('rev-parse','v1.0.0-rc.2^{commit}');assert rc=='be068bb29a1ab2de48d91c1b96efdbf5a7d284f1'
before=read(old/'runtime-sha256.json');assert all(sha(old/'production'/k)==v for k,v in before.items())
runtime={q.relative_to(dist).as_posix():sha(q) for q in sorted(dist.rglob('*')) if q.is_file()}
assert runtime.keys()==before.keys();changed=[k for k in runtime if before[k]!=runtime[k]];assert changed==['game.js']
types=Counter();dups=defaultdict(list)
for k,v in runtime.items():
    dest=out/'production'/k;dest.parent.mkdir(exist_ok=True,parents=True);shutil.copy2(dist/k,dest);assert sha(dest)==v
    types['图鉴立绘' if '-collection.' in k else '图鉴剪影' if '-silhouette.' in k else '音频' if '/audio/' in k else '首页、UI及角色美术' if k.startswith('assets/') else '主程序（含关卡）' if k=='game.js' else '清单及分包入口']+=(dist/k).stat().st_size
    dups[v].append(k)
assert set(runtime)=={q.relative_to(out/'production').as_posix() for q in (out/'production').rglob('*') if q.is_file()}
assert all(all(re.fullmatch(r'gallery\d+/game.js',k) for k in v) for v in dups.values() if len(v)>1)
put('runtime-sha256.json',runtime)
levels=read(p/'generated/runtime-campaign.json');prot=read(old/'fingerprints.json');pr=read(out/'proofs/final-levels.json')
assert len(levels)==pr['proofsPassed']==pr['capacityPass']==125 and pr['rows']==read(old/'proofs/final-levels.json')['rows']
records=[];mapping=[];cats=Counter();assetkeys=set()
converted=json.loads(subprocess.check_output(['node','--input-type=module','-e',
    "import {convertedGallery} from './wechat-minigame/rc2-assets.mjs'; console.log(JSON.stringify(convertedGallery))"],encoding='utf8'))
for i,(entry,a,r) in enumerate(zip(levels,prot['levels'],pr['rows'],strict=True),1):
    h=canonical(entry)
    assert h==a['after'] and r['fingerprint']==entry['fingerprint'] and r['proofSha256']==a['proof']
    assert r['proofPassed'] and r['tools']==False and r['slots']==5 and not r['rescues']
    assert len(r['pixels'])==6 and r['pixels']==r['capacity'] and i==r['order']==a['order'] and a['level']==entry['levelId']==r['levelId'] and a['animal']==entry['animalId']==r['animalId']
    records.append({'order':i,'level':a['level'],'animal':a['animal'],'rc2':a['after'],'release':h,'fingerprint':r['fingerprint'],'proof':a['proof'],'steps':r['pathLength']})
    cats[entry['categoryId']]+=1
    item={k:entry[k] for k in ('animalId','name','categoryId','collection','silhouette')}
    for role in ('collection','silhouette'):
        logical=item[role];k=converted[logical]['output']+'.bin' if logical in converted else logical
        item[role+'InstalledPath']=k
        assert entry['animalId'] in k and k not in assetkeys and k in runtime;assetkeys.add(k)
        with Image.open(dist/k) as im:assert im.size==(512,512);im.load()
        item[role+'Sha256']=runtime[k]
    mapping.append(item)
assert len(set(x['animal'] for x in records))==len(set(x['level'] for x in records))==125 and sorted(cats.values())==[25]*5
for e in prot['protected']:assert sha(repo/e['file'])==e['sha256']
put('fingerprints.json',{'rc2':rc,'levels':records,'protected':prot['protected'],'protectedSetSha256':canonical(prot['protected']),'orderedLevelSetSha256':canonical([e['release'] for e in records])})
put('animal-mapping.json',{'categories':dict(cats),'animals':mapping,'images':len(assetkeys)})
v=read(out/'verify.json');assert v['files']==len(runtime)==317 and runtime['game.js']==v['gameJsSha256']
def logs(k):
    t=(out/'logs'/(k+'.log')).read_text(encoding='utf-8-sig')
    nums={n:int(re.findall(r'ℹ '+n+r' (\d+)',t)[-1]) for n in ('tests','pass','fail','skipped','cancelled','todo')}
    assert nums['pass']==nums['tests'] and not any(nums[n] for n in ('fail','skipped','cancelled','todo'));return nums
unit={k:logs(k) for k in ('all','wechat')}
sub=read(out/'test-groups.json');assert all(not y['exitCode'] and y['tests']==y['passed'] for y in sub)
put('test-summary.json',{'suites':unit,'overlappingFocusedReruns':sub})
for name in ['endpoints.json','ad-lifecycle.json','ads/interaction.json','resume.json','layout/capture.json','screens/after/record.json','startup-settings.json','battle-perf.json','practice-browser/report.json','perf-idle.json','perf-loops.json']:
    o=read(out/name);assert o.get('passed',True) and not o['errors'] and o['binary']['sha256']==runtime['game.js'],name
assert all(o['equal'] for o in read(out/'upgrade-profiles.json')['fixtures'])
assert read(out/'resume.json')['numberOfSettlements']==1
assert all(x['nativeShows']==1 and x['rewardCount']==1 for x in read(out/'ad-lifecycle.json')['cases'])
assert len(read(out/'ad-lifecycle.json')['cases'])==6
units=read(p/'ad-units.production.json');expected={'revive':'adunit-d5ee38cba21d4393','energy':'adunit-8134d6da97655b4f',**dict.fromkeys(['undo','extra','grab','net'],'adunit-9d77862b76061ebd')}
conf=read(dist/'project.config.json');game=read(dist/'game.json');blob=(dist/'game.js').read_text(encoding='utf8')
assert conf['appid']=='wx56489b7ba013ff7a' and conf['compileType']=='game' and conf['setting']['urlCheck'] and not game.get('debug',False)
assert units==expected and all(i in blob for i in units.values()) and v['rewardedVideo']['mode']=='wechat' and len(v['rewardedVideo']['configuredScenes'])==6
for needle in ['vconsole','导出测试记录','模拟广告成功','createInterstitialAd','createBannerAd','requestPayment','fullPath','__WECHAT_DEV_ADS__']:
    assert needle.lower() not in blob.lower(),needle
assert 'createGameClubButton' in blob and 'createRewardedVideoAd' in blob and len(game['subpackages'])==10
receipt=read(p/'preview-local/preview-info.json')['size'];prev=read(old/'preview-info.json')['size']
assert [r['name'] for r in receipt['packages']]==[r['name'] for r in prev['packages']]
per=[{'name':a['name'],'bytes':a['size'],'rc2Bytes':b['size'],'delta':a['size']-b['size']} for a,b in zip(receipt['packages'],prev['packages'],strict=True)]
assert per[0]['bytes']==sum(x['bytes'] for x in per[1:]);assert per[1]['name']=='main' and per[1]['bytes']<=4*2**20 and receipt['total']<=30*2**20
copy=out/'preview-info.json';shutil.copy2(p/'preview-local/preview-info.json',copy);shutil.copy2(p/'preview-local/animal-catcher-preview.jpg',out/'preview.jpg')
startup=read(out/'startup-settings.json');assert startup['passed'] and not startup['packageRequests']
put('release-check.json',{'baseline':rc,'name':'口袋动物捕捉','version':'1.0.0','configuration':conf,'units':units,'onlyChangedRuntimeFiles':changed,'packages':per,'ordinarySubpackages':10,'maxMainBytes':4*2**20,'maxTotalBytes':30*2**20,'source':read(out/'platform/sources.json')[0],'localFootprint':dict(types),'startupObservedBytes':startup['bytes'],'startupFileCount':len(startup['files']),'files':len(runtime),'code':runtime['game.js'],'artMappings':len(mapping),'images':len(assetkeys),'protectedFiles':len(prot['protected']),'save':'animal-catcher.wechat.player.v2','knownCodeDefects':{'P0':0,'P1':0,'P2':0},'automatedTests':unit})
print('Verified release baseline, production-only copy, bytes, proofs, gallery, hashes and actual recorded results',flush=True)
