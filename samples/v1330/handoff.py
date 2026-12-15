"""Pack the local Stage 3.3 review and check the actual files before archiving."""
from prepare import *
import subprocess,re
git=lambda *args:subprocess.check_output(['git',*args],cwd=here).decode('utf-8').strip()
baseline='a6f805e007252a5bf0dbd8f424debdb42e416d9f'
assert git("rev-parse","v1.1.0^{commit}")=='62bc7a249acd309f53a739cc5adc490fd402ef33'
def write(p,s):
 p.parent.mkdir(parents=True,exist_ok=True)
 p.write_bytes(s.encode('utf8'))
def transfer(src,dst):
 dst.parent.mkdir(exist_ok=True,parents=True)
 shutil.copyfile(src,dst)
 assert h(src)==h(dst)
def tests():
 cat=read(candidate/'index.json')
 newrows=cat['levels'][175:]
 web=read(here/'web/checks/browser-home.json')
 pl=read(here/'web/play-checks/browser-results.json')
 wx=read(here/'wx/checks/desktop-checks.json')
 for n in ['index.html','play.html','README.md']:transfer(here/'web'/n,dist/'web'/n)
 transfer(here/'README.md',dist/'README.md')
 transfer(here/'wx/README.md',reports/'微信试玩说明.md')
 ide=store/'v120-stage3.3-wechat-local'
 info={}
 for n in ['game.js','game.json','project.config.json']:
  src=here/'wx/dist'/n
  assert h(src)==h(ide/n)
  transfer(src,dist/'wechat'/n)
  info[n]=dict(sha256=h(src),bytes=src.stat().st_size)
 assert wx['gameSHA256']==h(dist/'wechat/game.js')
 assert web['html']==h(dist/'web/index.html') and pl['sha256']==h(dist/'web/play.html')
 for name in ['web/checks','web/play-checks','wx/checks']:
  for f in (here/name).iterdir():
   if f.suffix=='.json' or f.suffix=='.png' and (name.startswith('web') or f.name.endswith('-390.png')):
    transfer(f,reports/name/f.name)
 assert len(web['screens'])==6==len(pl['screens'])==len(wx['screens'])
 assert web['levels']==210 and web['fresh']==35 and web['frozenSearchAndDecode']==175
 assert all(x['overflow']==0 and x['selected']==35 for x in web['screens'])
 assert wx['screens'][0]['curveChecked']==210 and wx['screens'][0]['width']==320
 assert all(x['entered']==35 and x['cards']==35 for x in wx['screens'])
 for suite in [pl,wx]:
  assert len(suite['replays'])==35
  assert sorted((r['id'],r['fingerprint'],r['steps']) for r in suite['replays'])==sorted((r['id'],r['fingerprint'],r['steps']) for r in newrows)
 assert all(r['ms']==180 and r['status']=='win' and r['remaining']==0 and r['steps']==r['log'] for r in pl['replays'])
 def log(name):
  data=(reports/name).read_text('utf-8-sig')
  vals={k:int(v) for k,v in re.findall(r'(tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$',data,re.M)}
  assert vals['pass']==vals['tests']>0 and not any(vals[k] for k in ['fail','cancelled','skipped','todo'])
  return vals
 tests=log('npm-test.log');special=log('npm-wechat.log')
 assert not git('diff',baseline,'--name-only','--','../..',':(exclude,top)samples/v1330/**')
 names=git('ls-files','--full-name','--','../../packages/core','../../packages/analysis','../../packages/visible-bonds','../../packages/difficulty-v2','../../game/level-badges.mjs').splitlines()
 assert len(names)>10
 digests={}
 for name in names:
  digest=h(here.parents[1]/name)
  assert digest==sha(subprocess.check_output(['git','show',baseline+':'+name],cwd=here))
  digests[name]=digest
 out(reports/'protected-code.json',dict(baseline=baseline,algorithm='SHA-256',changedOutsideSamples=[],protected=digests))
 out(reports/'ide.json',dict(checkedFiles=info,version='2.02.2609250 Stable',mode='本地普通编译',library='3.18.2',platform='Windows',result='编译后加载成功，模拟器第 210 关抽测',initial='ReactiveCache cleared',recompile='未再出现红色错误，基础库提示 HarmonyOS 兼容性',ios='未测试',android='未测试',upload=False,tests=tests,wechatTests=special))
 write(reports/'results.md',f"""# Stage3.3 本轮测试记录

|检查|本轮实测结果|证据|
|---|---|---|
|全部原自动化|{tests['pass']} 通过，0 失败、跳过或取消|npm-test.log|
|微信专项|{special['pass']} 通过，0 失败、跳过或取消|npm-wechat.log|
|原有数据|Stage3.2 的 1,517 个文件与交付压缩包、冻结目录完全相同|baseline.json|
|共享代码|所检 {len(digests)} 份核心、绑定、评分及分析文件 SHA-256 与开发基线一致|protected-code.json|
|原生像素|35 张六色透明图、矩阵与 12 倍放大图逐像素对应|art-check.json|
|关卡协议及证明|210 关五槽通关，逐色容量守恒、球 ID 唯一、绑定激活与双选校验通过|verify-210.json|
|逐局日志|四策略各两组，每组 1,000 局，35 关合计 280,000 局、70 个组种子。四档分布按实测符合七个分类配比|candidate-210/new-35/analysis/audit.json|
|网页|Chrome 158 离线，6 种视口，35 关共 2,507 步点击回放，180ms，均清零。检索解码原 175 关，备注及导出通过|web/checks、web/play-checks|
|微信模拟触控|Chrome 158 离线 Canvas 运行 game.js，6 种尺寸各遍历 35 关、在 320 宽度逐点校验 210 个曲线值，分配到各尺寸合计 35 次完整回放、2,507 步|wx/checks/desktop-checks.json|
|微信官方工具|Windows 本地普通编译通过，模拟器抽测昆虫王国、水黾、双球选择和返回|ide.json|
|iOS 与安卓手机|均未实测，待策划验收|manual-35.csv|

全量和微信专项部分重叠，不能将两项数字相加当成用例总数。所有程序模拟均为固定策略。桌面点击回放使用受控时钟，不提供手机帧率、耗时、真实玩家胜率或授权行为结论。

## 官方工具观察

使用微信开发者工具 2.02.2609250 Stable、基础库 3.18.2。导入独立目录的三文件副本，按 SHA-256 核对与交付版一致，共 {sum(r['bytes'] for r in info.values()):,} 字节。首次打开显示过 ReactiveCache cleared，调用栈位于工具 app.asar 的 createSimulator 附近。执行普通编译后未再出现该红色记录，控制台留有基础库的 HarmonyOS 兼容提示。未对此归因作进一步推断。

实际模拟器从家养动物切换到昆虫王国，查看第 210 关水黾的 54×45 画布、833 格、73 球、3 对绑定、V2 44 分。点首列后左侧斜向绑定补位为同行，再点第二列双选入槽。第 2 步剩余 70 球，捕捉进度显示 2%，随后返回选关。官方工具仅抽测该流程，其余完整回放均来自上表的独立离线测试。截图目录中的图片均为离线浏览器结果。

手机上仍需检查窄屏像素辨识度、连续触控及吸附表现、中文键盘、系统剪贴板与分段导出。验收前不接入生产工程，不上传、提审或发布。
""")
 template=(here/'review.html').read_text('utf8')
 data=[{k:r[k] for k in ['order','name','id','categoryName','V1','V2','rank','label','win','steps','doublePicks','decisions']} for r in newrows]
 write(dist/'index.html',template.replace('__GROUPS__',json.dumps([c['name'] for c in cat['categories']],ensure_ascii=False)).replace('__DATA__',json.dumps(data,ensure_ascii=False)))
 print('Validated',tests,special,len(digests),'files protected')
def archive():
 assert git('rev-parse','HEAD^')==baseline
 assert not git('status','--porcelain','--','.')
 changed=git('diff','--name-only',baseline,'HEAD').splitlines()
 assert changed and all(p.startswith('samples/v1330/') for p in changed)
 for rel in git('ls-files','.').splitlines():
  path=here/rel
  if path.suffix in ['.py','.mjs','.css'] or path.name in ['.gitignore','README.md','shelf.html','review.html','archive.json','roster.json']:
   transfer(path,dist/'development/samples/v1330'/rel)
 txt='\n'.join([git('branch','--show-current'),git('log','-1','--format=%H%n%s'),'Parent '+baseline,'V1.1.0 '+git('rev-parse','v1.1.0^{commit}'),git('diff','--shortstat',baseline,'HEAD'),'\nAll paths in this change\n',*changed])
 write(reports/'git.txt',txt+'\n')
 verify='''import hashlib,sys
from pathlib import Path
root=Path(__file__).resolve().parent
lines=(root/'SHA256SUMS.txt').read_text(encoding='utf-8').splitlines()
for line in lines:
    digest,rel=line.split('  ',1)
    path=(root/rel).resolve()
    if root not in path.parents or not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest()!=digest:sys.exit('Mismatch: '+rel)
print('Verified',len(lines),'files')
'''
 write(dist/'verify-files.py',verify)
 digs={p:h(dist/p) for p in files(dist) if p!='SHA256SUMS.txt'}
 assert all('smoke/' not in s and 'pilot/' not in s and not s.endswith('partial.json') for s in digs)
 write(dist/'SHA256SUMS.txt',''.join(v+'  '+k+'\n' for k,v in digs.items()))
 digs['SHA256SUMS.txt']=h(dist/'SHA256SUMS.txt')
 target=store/'pocket-animal-catcher-v1.2.0-stage3.3-review.zip'
 assert not target.exists()
 with zipfile.ZipFile(target,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
  for k in sorted(digs):z.write(dist/k,k)
 with zipfile.ZipFile(target) as z:
  assert z.namelist()==sorted(digs)
  for k in digs:assert sha(z.read(k))==digs[k],k
 val=h(target)
 write(Path(str(target)+'.sha256'),val+'  '+target.name+'\n')
 print('Verified all ZIP members',len(digs),target.stat().st_size,val)
if __name__=='__main__':
 tests()
 if 'zip' in sys.argv:archive()
