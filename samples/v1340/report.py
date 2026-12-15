from source import *
import re,subprocess
from collections import Counter
work=HOME/'v120-stage3.4-local-checks'
repo=HERE.parents[1]
stable=repo.parents[1]/'v110-friend-ranking'/'pocket-animal-catcher'
reports=ROOT/'reports'
def git(*args,where=repo):
 return subprocess.check_output(['git',*args],cwd=where).decode('utf8').strip()
def unchanged():
 def hashdir(p):
  return {f.relative_to(p).as_posix():sha(f.read_bytes()) for f in sorted(p.rglob('*')) if f.is_file()}
 def prod(p):
  return {n:hashdir(p/n) for n in ['game','packages/core','packages/visible-bonds','packages/difficulty-v2','packages/analysis'] if (p/n).exists()}
 data=dict(release=hashdir(HOME/'v110-release/wechat-upload'),tag=prod(stable),workspace=prod(repo))
 assert data==read(work/'protected-before.json')
 changes=git('diff','--name-only',HEAD,'--','.').splitlines()
 assert all(n.startswith('samples/v1340/') for n in changes)
 assert not git('status','--porcelain','--','.',':(exclude)samples/v1340/')
 assert not git('status','--porcelain',where=stable)
 assert git('rev-parse','HEAD',where=stable)==git('rev-parse','v1.1.0^{commit}')=='62bc7a249acd309f53a739cc5adc490fd402ef33'
 engine=read(ROOT/'history/stage3.3/reports/protected-code.json')['protected']
 for path,expected in engine.items():assert sha((repo/path).read_bytes())==expected
 assert len(engine)==22
 counts={k:len(v) if k=='release' else sum(map(len,v.values())) for k,v in data.items()}
 dump(reports/'production.json',dict(featureBase=HEAD,branch=git('branch','--show-current'),releaseCommit=git('rev-parse','HEAD',where=stable),releaseStatus='clean',scope='samples/v1340/',outsideChanges=[],beforeEqualsAfter=True,stage33EngineFiles=engine,counts=counts,protected=data))
 return counts
def tests():
 data={}
 for name in ['npm-test.log','npm-wechat.log','stage34-tests.log']:
  if name.startswith('npm'):put(reports/name,(work/name).read_bytes())
  s=(reports/name).read_text('utf-8-sig')
  stats={k:int(n) for k,n in re.findall(r'(tests|pass|fail|skipped|cancelled|todo) (\d+)\s*$',s,re.M)}
  assert stats['pass']==stats['tests']>0 and not any(stats[k] for k in ['fail','skipped','cancelled','todo'])
  data[name]=stats
 dump(reports/'test-summary.json',data)
 return [d['pass'] for d in data.values()]
def main():
 L=read(ROOT/'index.json')['levels'];C=read(ROOT/'categories.json')['categories']
 records=read(reports/'replay-210.json');v=read(reports/'validation-210.json')
 assert records==read(ROOT/'history/stage3.3/reports/verify-210.json')
 t=records['full'];stats=read(reports/'checks.json');counts=unchanged()
 src=read(reports/'source.json')
 for f in ('model.mjs','pixels.mjs','test.mjs'):put(ROOT/'tools'/f,(HERE/f).read_bytes())
 put(ROOT/'verify.mjs',(HERE/'verify.mjs').read_bytes())
 standard,wx,specific=tests()
 assert [standard,wx,specific]==[1357,326,10]
 a=read(ROOT/'gallery/index.json')['byAnimalId']
 identity=['全局关号','分类','类内序号','名称','动物ID','关卡ID','源标识','内部编号']
 def ident(r):return [r[k] for k in ['displayOrder','categoryName','categoryOrder','name','animalId','levelId','id','internalOrder']]
 table(ROOT/'animals.csv',identity+['像素画','矩阵','12倍无损图','关卡配置','通关证明','图鉴状态'],(ident(r)+[r['art'][k]['file'] for k in ['pixel','matrix','large']]+[r['data']['file'],r['proof']['file'],a[r['animalId']]['status']] for r in L))
 table(reports/'difficulty-210.csv',identity+['V1','V2','档位','随机%','优先释放%','优先消除%','三步前瞻%','步数','球数','双选次数','有效像素','关卡指纹','数据来源'],(ident(r)+[r['V1'],r['V2'],r['label'],*r['win'],r['steps'],r['balls'],r['doublePicks'],r['pixels'],r['fingerprint'],'Stage3.3 已验收成绩'] for r in L))
 table(reports/'replay-210.csv',identity+['协议','列长','六色格数','各色容量','球数','绑定激活','实际双选','步数','状态帧','峰值占槽','结余像素','结果','证明文件','证明SHA256','完整状态序列SHA256'],(ident(r)+[x['protocol'],' / '.join(map(str,x['columns'])),' / '.join(map(str,x['colors'])),' / '.join(map(str,x['capacity'])),r['balls'],x['activations'],q['doublePicks'],q['steps'],q['frames'],q['peak'],q['remaining'],q['result'],r['proof']['file'],r['proof']['sha256'],q['frameSequenceSha256']] for r,x,q in zip(L,v['checks'],records['records'],strict=True)))
 table(reports/'hashes-210.csv',identity+['关卡原文','关卡规范化指纹','矩阵JSON','画布','调色板','队列','绑定','原图','12倍图','证明','统计'],(ident(r)+[r['data']['sha256'],r['fingerprint'],r['art']['matrix']['sha256'],r['boardSha256'],sha(json.dumps(r['palette'],separators=(',',':')).encode()),r['queueSha256'],r['bindingsSha256'],r['art']['pixel']['sha256'],r['art']['large']['sha256'],r['proof']['sha256'],r['stats']['sha256']] for r in L))
 summary='|分类|轻松|普通|困难|挑战|通关|复演步数|双选次数|\n|---|---:|---:|---:|---:|---:|---:|---:|\n'
 for g in C:
  ls=[L[k-1] for k in g['displayOrders']]
  summary+='|'+'|'.join(map(str,[g['name'],*g['difficulty'],len(ls),sum(r['steps'] for r in ls),sum(r['doublePicks'] for r in ls)]))+'|\n'
 summary+=f"|**合计**|**32**|**48**|**83**|**47**|**{t['wins']}**|**{t['steps']}**|**{t['doublePicks']}**|\n"
 phase=read(ROOT/'content/index.json')
 assert all(sha(json.dumps(r['palette'],separators=(',',':')).encode())==o['paletteSha256'] for r,o in zip(L,phase['levels'],strict=True))
 risk=['# 历史关注项归档','', '策划已确认 Stage3.3 美术、难度专项和真机验收通过。第 182、207 关等保持已验收配置。以下仅保留原始记录，不触发重排、降档或改动。','', '|关号|动物|V2|档位|历史最佳模拟胜率|原记录|本轮状态|','|---:|---|---:|---|---:|---|---|']
 for num,reason in [(182,'开局第 4 列连选两次无五槽解，8/9 组合可解'),(184,'历史模拟结果处于 5% 至 10% 区间'),(194,'证明路径可解备选 43.18%'),(204,'历史模拟结果接近 5%'),(207,'开局先后选第 2 和第 4 列，两种顺序均无五槽解，14/16 组合可解'),(210,'历史模拟结果接近 5%')]:
  r=L[num-1];risk.append(f"|{num}|{r['name']}|{r['V2']}|{r['label']}|{max(r['win']):g}%|{reason}|已验收，原样冻结|")
 risk.extend(['','玩家视角的列号自左至右从 1 计。个别开局无解不影响既有五槽通关路径。表中数值沿用已存策略记录，不代表真实玩家胜率。完整旧版报告在 history/stage3.3 内，仅作溯源。'])
 put(reports/'history.md','\n'.join(risk)+'\n')
 put(reports/'replay.md',f"""# 210 关全量复演报告

在本轮冻结目录中对每一关重新执行了协议校验与引擎复演。以原有五个普通槽位、四列队列、三行可见为约束，不使用道具、广告或救援。没有重新生成通关路径。

{summary}
共校验 {sum(r['balls'] for r in L):,} 个捕捉球和 {stats['totalPixels']:,} 个有效格。全部 {t['frames']:,} 个状态帧与原证明一致，首次状态包含在帧数内。每步选择包含一颗或一对球，球总数等于操作步数加双选次数。峰值 {t['peak']} 槽，所有终局均为 win，剩余像素 {t['remaining']}。

第 1—175 关重放 {records['original']['steps']:,} 步，双选 {records['original']['doublePicks']} 次。第 176—210 关重放 {records['added']['steps']:,} 步，双选 {records['added']['doublePicks']} 次。绑定激活时复查相邻列首两行可见斜向关系，双选复查可用槽位。每关球 ID 唯一，六色逐色容量相等。重放后将逐帧序列摘要与历史记录比对。

- [逐关步数、逐色容量、证明及序列摘要](replay-210.csv)
- [本轮自动复演原始输出](replay-210.json)
- [协议和绑定明细](validation-210.json)
- [V1、V2、四策略历史通关率](difficulty-210.csv)
- [全局关号顺序的 V2 曲线](curve.png)

replay-210.json 中的 newSimulations 与 archivedGamesReadOnly 是 Stage3.3 原验证程序复核的归档计数字段。Stage3.4 实际重新执行 210 条通关证明，新增随机模拟局数为 0。各档按原有 V2 边界核查，未重新拟合评分或更新难度。
""")
 notes='、'.join(f'{n}→{k}' for n,k in stats['orderExceptions'])
 put(reports/'protection.md',f"""# 正式内容冻结保护报告

## 来源与一致性

唯一关卡来源为已通过验收的 {src['file']}。源版本 Git 为 {HEAD}。外部确认的原压缩包 SHA-256 为 {SHA}。

原压缩包及解压目录 {src['archiveVerified']:,} 个文件全部对应。仅将 candidate-210/ 原封不动纳入 content/。共 {src['unchangedFiles']:,} 个文件，{src['unchangedBytes']:,} 字节，变化 0，丢失 0。原清单和内层验证程序均按 Stage3.3 存档摘要锁定。目录 history/stage3.3/ 只保留原始清单与部分历史报告，不是另一套生效数据。

- [源文件与冻结文件逐一对照](compare-2018.csv)
- [关卡配置、矩阵、队列、绑定和证明摘要](hashes-210.csv)
- [原生图及放大图逐格校验](pixel-check.json)
- [正式代码与引擎保护证据](production.json)

## 身份映射

展示只按 displayOrder 和 categoryOrder。存在 8 处已验收的全局号到内部号差异，分别为 {notes}。保留其各自的 levelId、animalId、artSourceKey 及历史样例关系，不通过 ID 尾号推导排序。每类原 25 个位置与新增 26—30 号独立映射，第 176—210 关保持全局编号。第 182、207 关及其他历史关注项未改动。

原生像素图全部直接引用。85 份历史无损放大图保持原字节，另从已验收矩阵直接导出前 125 份 12 倍预览，仅作只读展示。对两种尺寸的所有像素按原调色板逐一比对，透明格全零、六色有效格不含半透明混合色。第 126—175 关的调色板和占槽峰值直接读取对应关卡与证明，原始索引未写回。

## 工程隔离

生产 worktree 的 release/v1.1.0 分支 HEAD 与标签指向同一提交 62bc7a249acd309f53a739cc5adc490fd402ef33，检查时无工作区改动。本阶段开始与结束时，V1.1.0 上传目录 {counts['release']} 份文件、稳定工程重点目录 {counts['tag']} 份、研发工程重点目录 {counts['workspace']} 份均逐字节一致。原 Stage3.3 保护清单列出的 22 份核心、绑定、分析、评分及标签文件全部一致。相对研发基线，本轮仓库变更限定于 samples/v1340/。本次未连接生产运行目录，未执行微信上传、提审或发布。
""")
 put(ROOT/'REPORT.md',f"""# 口袋动物捕捉 · V1.2.0 Stage3.4

**正式内容已冻结，210 关全部复演通过。** 本次交付独立基线 {TARGET}，未接入正式游戏工程。

冻结日期为 2026 年 12 月 15 日。策划确认 Stage3.3 美术、难度专项、真机验收通过，跳过 Stage3.3.1。第 182、207 关与其他历史关注关保持原配置。本轮未重复进行真机试玩，未重绘像素画，未调整难度。

[打开离线内容目录](index.html)　·　[冻结保护](reports/protection.md)　·　[全量通关复演](reports/replay.md)　·　[Stage4 资源清单](gallery/README.md)

## 数量与难度

{summary}
轻松为 V2 ≤ 20，普通为 20 < V2 ≤ 30，困难为 30 < V2 ≤ 40，挑战为 V2 > 40。所有评分沿用已验收值。四策略通关率是历史程序模拟统计，未作为玩家实测结果。

## 本轮复核

|项目|实际结果|
|---|---|
|正式协议、队列及绑定|210 / 210 通过。保持四列三行和原绑定规则|
|六色容量守恒|210 / 210 逐色匹配，共 {stats['totalPixels']:,} 个有效像素|
|五槽无道具复演|210 / 210 通过，{t['steps']:,} 步、{t['doublePicks']} 次双选，终局全部清零|
|动物和关卡 ID|各 210 个，不重复、不缺失|
|分类与难度|七类各 30，四档与策划确认值一致|
|图片与矩阵|210 张原生图、210 张 12 倍图逐像素核验通过|
|来源保护|全部 2,018 个内容文件与已验收候选逐字节一致|
|生产工程|稳定分支干净，重点文件摘要前后一致|
|原有自动化|{standard:,} 项通过|
|微信专项|{wx} 项通过|
|本轮冻结专项|{specific} 项通过，含内存篡改拒绝测试|

全量与微信专项有重叠，分别统计。自动化记录见 [全量](reports/npm-test.log)、[微信专项](reports/npm-wechat.log)、[冻结专项](reports/stage34-tests.log)。[历史风险记录](reports/history.md)仅留档。

## 文件使用

- 正式入口为根目录 [index.json](index.json)。路径相对本基线根目录。读取关卡显示时以 displayOrder 为准，类内位置使用 categoryOrder。请勿以内部 order、ID 尾号或目录序号代替。
- [动物注册表](animals.json) 按 animalId 查找，[七大分类索引](categories.json) 提供不改变全局编号的类内顺序。[动物与关卡路径表](animals.csv) 方便在表格软件核查。
- [210 关难度明细](reports/difficulty-210.csv) 与 [曲线](reports/curve.png) 按全局关号排列。[逐关复演记录](reports/replay-210.csv) 可定位通关证明及完整操作帧。数字列号在证明 path 中从 0 起算。
- 原始 content/index.json 保留 Stage3.3 历史标识，其相对路径从 content/ 解析，不作为本次冻结版本号。正式冻结记录见 [freeze.json](freeze.json)。
- [图鉴 210 组](gallery/gallery-210.csv) 中已验收的 130 组高清图和剪影保留原件。后续 [80 组](gallery/stage4-80.csv) 中，[迅猛龙、猛犸象、蜜蜂、光明女神蝶](gallery/pending-4.csv) 是外部待审样例，另有 [76 组待制作](gallery/to-create-76.csv)。本轮仅校验和登记，没有制作高清原画。
- 当前包不包含生产运行时。验收过的关卡、图鉴状态、数据索引和证明分别保存。后续变更应从新版本副本开始，保持本包不变。

## 离线复验

解压后进入 {TARGET} 目录。使用 Node.js 24 执行下列命令，无需安装第三方依赖。

~~~sh
node verify.mjs
~~~

程序先核对根目录 SHA256SUMS.txt 和固定的 Stage3.3 原摘要，再执行共享引擎重放、逐色容量、绑定、像素、分类、档位、注册表与图鉴状态校验。退出码 0 表示本轮数据核验通过。请在干净的解压目录中执行，避免另存文件改变待核清单。外层 ZIP 的 SHA-256 另附，归档前后均应保留该文件。
""")
 print(counts,standard,wx,specific)
if __name__=='__main__':main()
