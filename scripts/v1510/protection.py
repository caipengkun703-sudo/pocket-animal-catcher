"""Read-only comparison of the stable release, protected inputs and the isolated local build."""
import hashlib, json, subprocess, sys, re
from pathlib import Path

out, backup, stable, levels, art = map(Path,sys.argv[1:])
reports=out/'reports'
def sha(p):
    with p.open('rb') as f:
        h=hashlib.sha256()
        for data in iter(lambda:f.read(1024*1024),b''): h.update(data)
        return h.hexdigest()
def git(*cmd,root='.'):
    return subprocess.check_output(['git',*cmd],cwd=root).decode('utf8').strip()
def load(p):return json.loads(p.read_text(encoding='utf-8-sig'))
def checks(p):
    for line in p.read_text(encoding='utf-8-sig').splitlines():
        if line.strip():
            checksum,name=line.split('  ',1)
            yield Path(name.replace('\\','/')),checksum.lower()
base='593670f401f7e0c4cc78f8092c8a440dd64b9e6a'
old='62bc7a249acd309f53a739cc5adc490fd402ef33'
tag='093794a8b6f89369469565fcbaf3d484c7c9de10'
assert git('rev-parse','HEAD',root=stable)==old and not git('status','--porcelain',root=stable)
assert git('rev-parse','v1.1.0')==tag and git('rev-parse','v1.1.0^{}')==old
assert git('rev-parse','--abbrev-ref','HEAD',root=stable)=='release/v1.1.0'
assert git('rev-parse','--abbrev-ref','HEAD')=='feature/v1.2.0-stage5.1-integration'
assert git('rev-parse',old+':packages')==git('rev-parse',base+':packages')
assert not git('diff','--name-only',base,'--','packages','game','wechat-minigame/templates','wechat-minigame/ad-units.production.json')
assert not git('ls-files','--others','--exclude-standard','--','packages')
backups=dict(checks(reports/'backup.sha256'))
copies=0
for path,ref in backups.items():
    assert sha(backup/path)==ref,path
    if path.parts[0]=='v110-release' or path.name.startswith('pocket-animal-catcher-v1.1.0-release.zip'):
        assert sha(backup.parent/path)==ref,path
        copies+=1
prior=dict(checks(reports/'pre-integration.sha256'))
after={p:sha(p) for p in prior}
for p in prior:
    if p.parts[0]=='packages': assert prior[p]==after[p],p
(reports/'post-integration.sha256').write_text(''.join(h+'  '+p.as_posix()+'\n' for p,h in after.items()),encoding='utf8')
roots=[]
for path,ref,n in [(levels,'86c59a8a6cdeae1bcab25a16bb9303d4487d7af2815314944bd7d3bd25518b31',2202),
                   (art,'9bcd31fc19baa5f271ecedaa4c8ff654a3d76735a2f7300729d0e1aac9b1c663',646)]:
    assert sha(path/'SHA256SUMS.txt')==ref
    items=dict(checks(path/'SHA256SUMS.txt'))
    assert len(items)==n
    for p,h in items.items(): assert sha(path/p)==h,p
    roots.append(dict(name=path.name,files=n,sha256=ref))
local=out/'wechat-local'
dist=Path('wechat-minigame/dist-stage51')
def files(root):return {p.relative_to(root):sha(p) for p in root.rglob('*') if p.is_file()}
localbytes=files(local)
assert localbytes==files(dist)
pkg=load(local/'game.json')
oldpkg=load(backup/'v110-release/wechat-upload/game.json')
assert pkg['subpackages']==oldpkg['subpackages']
assert load(local/'project.config.json')['appid']=='touristappid'
assert not pkg.get('openDataContext')
code=(local/'game.js').read_text(encoding='utf8')
assert not re.search('adunit-[0-9a-f]{16}',code)
assert sha(local/'game.js')==load(reports/'boundaries.json')['digest']
rt=Path('wechat-minigame/generated/runtime-stage51.json')
levels210=load(rt)
assert len(levels210)==210
aliases=load(Path('wechat-minigame/art/rc2/gallery-paths.json'))
assert len(aliases)==12
for p in localbytes:
    if len(p.parts)>1: assert localbytes[p]==sha(backup/'v110-release/wechat-upload'/p),p
for a in levels210:
    assert all(k in code for k in [a['fingerprint'],a['level']['board']['cells'],*a['level']['queue']]),a['levelId']
    for field in ['collection','silhouette']:
        if a[field]:
            p=Path(aliases[a[field]]+'.bin' if a[field] in aliases else a[field])
            assert p in localbytes and localbytes[p]==sha(backup/'v110-release/wechat-upload'/p),a[field]
assert len([a for a in levels210 if a['collection'] and a['silhouette']])==125
totals={'main':0,**{x['name']:0 for x in pkg['subpackages']}}
for p in localbytes:
    totals[p.parts[0] if p.parts[0] in totals else 'main']+=(local/p).stat().st_size
info=dict(verifiedSources=roots,stable=old,tagObject=tag,branchBase=base,backupEntries=len(backups),
          originalFilesVerified=copies,protectedPackageFiles=sum(p.parts[0]=='packages' for p in prior),
          packagesGitTree=git('rev-parse',old+':packages'),preExistingChanges=[p.as_posix() for p in prior if prior[p]!=after[p]],
          localFiles=len(localbytes),runtimeSha256=sha(rt),gameJsSha256=sha(local/'game.js'),matchingLevelPayloads=210,
          reusedArtFiles=250,aliasCount=len(aliases),unchangedSubpackageList=True,bytes=totals,totalBytes=sum(totals.values()))
(reports/'protection.json').write_text(json.dumps(info,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
print(json.dumps(info,ensure_ascii=False))
