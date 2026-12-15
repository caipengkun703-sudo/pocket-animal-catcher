"""Offline analysis, hand-off tables and evidence index. Requires the verified 210 candidate."""
from prepare import *
from itertools import groupby
import re
artdir=store/'v120-stage4.1-art-review'/'art'
samples={s['animalId']:s for s in read(artdir/'manifest.json')['art'] if s.get('animalId')}
assert len(samples)==4
doc=read(candidate/'index.json')
ls=doc['levels'];newrows=ls[175:]
baseline=read(reports/'baseline.json')
rec=read(reports/'verify-210.json')
def make_stage4():
 rows=[]
 for r in ls:
  f=r['art']
  if 'hd' in f:
   state='原有已验收，保留';hd=f['hd']['sha256'];sil=f['shadow']['sha256']
   assert h(candidate/f['hd']['file'])==hd and h(candidate/f['shadow']['file'])==sil
  elif r['animalId'] in samples:
   s=samples[r['animalId']];assert s['levelId']==r['levelId'] and s['levelFingerprint']==r['fingerprint'] and s['name']==r['name']
   hd=s['render']['sha256'];sil=s['previewMask']['sha256']
   assert h(artdir/s['render']['file'])==hd and h(artdir/s['previewMask']['file'])==sil
   state='已有 Stage4.1 样例和预览剪影，待确认'
  else:state='待 Stage4 制作';hd=sil=''
  rows.append([r['displayOrder'],r['categoryName'],r['categoryOrder'],r['name'],r['animalId'],r['levelId'],state,hd,sil,f['pixel']['sha256']])
 parts=[r for r in rows if not r[6].startswith('原有')]
 assert len(parts)==80 and sum(1 for r in parts if not r[7])==76
 hdr=['全局关号','分类','类内序号','名称','动物ID','关卡ID','图鉴处理','高清SHA256','剪影或预览剪影SHA256','关卡原生图SHA256']
 csvout(reports/'gallery-210.csv',hdr,rows)
 csvout(reports/'stage4-80.csv',hdr,parts)
 out(reports/'gallery-status.json',dict(protected=130,scope=80,reusePendingReview=[r[0] for r in parts if r[7]],notYetMade=76,newThisStage=35,source41Digest=h(artdir/'manifest.json')))
def band(r):
 best=max(r['win'])
 if best<5:return '专项复核'
 if best<10:return '建议先试'
 return '常规'
def interval(d,name):
 n=d[name+'Run'];a=d[name+'Start']
 return '—' if not n else f'第{a}至{a+n-1}步'
def analyze():
 common=['全局关号','类内序号','分类','名称','动物ID','关卡ID','V1','V2','标签','随机%','优先释放%','优先消除%','三步前瞻%','有效像素','捕捉球','操作步数','绑定对','证明实选双球次数']
 def baseinfo(r):
  return [r['displayOrder'],r['categoryOrder'],r['categoryName'],r['name'],r['animalId'],r['levelId'],r['V1'],r['V2'],r['label'],*r['win'],r['pixels'],r['balls'],r['steps'],r['activations'],r['doublePicks']]
 csvout(reports/'curve-210.csv',common+['指纹','策略数据来源'],(baseinfo(r)+[r['fingerprint'],'Stage3.2 已冻结' if i<175 else 'Stage3.3 新实测'] for i,r in enumerate(ls)))
 cols=['A组V2','B组V2','证明平均槽压%','模拟按步平均槽压%','最长高压步数','首次最长高压区间','最长连续唯一正确步数','首次最长唯一区间','开局可解组合','开局合法组合','开局未决','前两步可解%','路径可解备选','路径备选总数','路径未决','可解备选%','最佳策略%','风险','种子A','种子B','配置指纹']
 data=[];manual=[];detail=[]
 for r in newrows:
  d=r['decisions']
  assert r['highRun']==d['highRun']
  assert r['watch']==(band(r)=='专项复核')
  data.append(baseinfo(r)+[*r['groupV2'],r['pressure'],r['simulationPressurePct'],d['highRun'],interval(d,'high'),d['uniqueRun'],interval(d,'unique'),d['twoSafe'],d['twoTotal'],d['twoUnknown'],d['twoPct'],d['recoverable'],d['alternatives'],d['unknown'],d['recoverPct'],max(r['win']),band(r),*r['seeds'],r['fingerprint']])
  manual.append([r['order'],r['categoryName'],r['name'],r['label'],r['V2'],band(r),r['traits'],interval(d,'unique'),'未验收','未验收','待真机','','','',''])
  for g in read(candidate/r['stats']['file'])['groups']:
   for p in g['policies']:
    t=p['totals']
    detail.append([r['order'],r['name'],g['group'],g['seed'],p['strategy'],p['runs'],p['wins'],round(100*p['wins']/p['runs'],2),round(t['steps']/p['runs'],2),round(t['remaining']/p['runs'],2),round(100*t['pressure']/5/t['steps'],3),t['pairs'],t['full'],t['pairNeedsTwoSlots'],t['noLegalMove'],g['traceSha256']])
 csvout(reports/'difficulty-35.csv',common+cols,data)
 csvout(reports/'manual-35.csv',['关号','分类','动物','档位','V2','建议顺序','辨识重点','唯一选择关注区间','美术','难度','真机','机型','用时','结论','备注'],manual)
 assert len(detail)==280 and sum(x[5] for x in detail)==280000
 csvout(reports/'simulation-280.csv',['关号','动物','组','种子','策略','局数','胜局','模拟胜率%','平均步数','平均剩余格','平均槽压%','双选总次数','满槽失败','双槽不足','其他无合法操作','组日志SHA256'],detail)
def joinnums(rows):return '、'.join(f"{r['order']} {r['name']}（{max(r['win']):g}%）" for r in sorted(rows,key=lambda r:max(r['win']))) or '无'
def write_md():
 d=[r['decisions'] for r in newrows]
 count=lambda k:sum(t[k] for t in d)
 outcomes=rec['added'];original=rec['original'];allrec=rec['full']
 cf=read(reports/'art-check.json')
 def run(rows):return max([len(list(g)) for status,g in groupby(rows,key=lambda r:r['rank']>=3) if status],default=0)
 assert len(cf)==35 and all(r['passesMinimum20'] for r in cf)
 watch=[r for r in newrows if r['watch']]
 near=[r for r in newrows if band(r)=='建议先试']
 lines=['# 第 176—210 关实测与试玩重点','',
 '本次仅交付独立候选。175 关原始数据、标签和历史成绩均沿用 Stage3.2。新增档位取两组 V2 得分的均值，用原分档函数判定。每个分类新增轻松 1、普通 1、困难 2、挑战 1。全 210 关依次为 32、48、83、47 关。','',
 '## 人工试玩建议','',
 '第 182 关紫貂开局连点第 4 列，第 207 关蜉蝣先选第 2 列再选第 4 列或反过来选，这三种组合没有五槽无道具解。开局组合复核分别为 8/9 和 14/16。其余 33 关的全部开局两步组合均已证可解。可重点判断前三行能否看出这些风险。','',
 '第 194 关海胆的证明路径可解备选比例为 43.18%，在新关中最低。建议体验走偏一步后的补救空间。第 204 关披毛犀、第 210 关水黾的最佳策略结果接近 5%，重点记录卡关步数与是否能从可见颜色判断预留槽位。','',
 '## 难度与容错','',f"新增关连续困难或挑战最多 {run(newrows)} 关。每关四策略各用两组不同种子，每策略每组 1,000 局。原始记录共 {rec['newSimulations']:,} 局，组种子共 {rec['newSeedGroups']} 个。程序模拟胜率不代表真实玩家通关率。候选初筛、重选和旧包归档的策略记录不计入本轮总数。",'',
 f"- 四种策略最高胜率低于 5% 的专项复核关卡共 {len(watch)} 关。",f"- 最高胜率在 5% 至不足 10% 的关卡建议优先试玩，包括 {joinnums(near)}。",'',
 f"五槽证明合计 {outcomes['steps']:,} 步，实际双选 {outcomes['doublePicks']} 次。开局前两步可解 {count('twoSafe')} / {count('twoTotal')}，未决 {count('twoUnknown')}。证明沿途存在 {count('alternatives')} 个非证明操作，其中 {count('recoverable')} 个仍有解，未决 {count('unknown')}。高压最长 {max(t['highRun'] for t in d)} 步，连续只有一种可解选择最长 {max(t['uniqueRun'] for t in d)} 步。",'',
 '双球同选算一次决策。开局按前两步合法组合统计，路径备选排除证明本身。单一合法操作不计入“多选中只有一条路可解”。高压指结算后五槽至少占四槽。证明槽压为逐步占用比例均值，模拟槽压按全部实际步数加权。操作步序从 1 开始。模拟日志 path、通关证明 path 的列号从 0 开始，paths 开局复核中的 columns 及下文玩家列号从左至右为 1—4。未知解不计成功。','',
 '|关卡|V1|V2|档位|随机%|释放%|消除%|三步%|证明步|高压最长|唯一最长|开局可解%|备选可解%|','|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|']
 for r in newrows:
  t=r['decisions']
  lines.append('|'+ '|'.join(map(str,[str(r['order'])+' '+r['name'],r['V1'],r['V2'],r['label'],*r['win'],r['steps'],t['highRun'],t['uniqueRun'],t['twoPct'],t['recoverPct']]))+'|')
 lines+=['','## 查证方式','', '逐关指标和区间见 difficulty-35.csv。模拟按组拆分见 simulation-280.csv。candidate-210/new-35/analysis/new 下每关的 A、B 两份 .json.gz 保存四类程序策略逐局操作串、种子、结果及失败原因，对应 .json 保留评分证据。paths/results 提供开局两步分支与每步选项。完整候选索引以 displayOrder 为展示顺序，categoryOrder 为类内序号。','',
 '## 原生像素验收','',f"实测 {min(x['pixels'] for x in cf)}—{max(x['pixels'] for x in cf)} 个有效像素。六色中两两最小 CIEDE2000 为 {min(x['minDeltaE00'] for x in cf):.2f}。全部 PNG 逐格匹配六色矩阵，透明区全透明，有效区不含半透明像素，主体四邻域连通。放大图每格对应 12×12 个同色像素。",'',
 '优先检查 boards/related.png 中的八组对照。牦牛垂毛与野牛肩峰分开，云豹使用云斑与环尾，美洲豹为黑芯玫瑰斑，驯鹿保留分杈长角。海獭抱贝仰漂，小爪水獭直立。阿根廷龙加宽躯干，巨齿鲨正面张口，蜣螂以后腿推球。金枪鱼以纺锤形身体、黄色小鳍和新月形尾鳍辨识。建议在窄屏复核云豹的花纹、草蛉的翅脉和水黾的细长足。','',
 'Stage4 资源按动物 ID 关联。已验收的 130 组高清图与剪影不动。80 组新增需求中，迅猛龙、猛犸象、蜜蜂、光明女神蝶已有 Stage4.1 样例及预览剪影，本轮未收到其正式美术确认，保留原文件待确认。其余 76 组尚待制作，含本轮 35 种。详见 stage4-80.csv。']
 (reports/'difficulty.md').write_text('\n'.join(lines)+'\n','utf8')
 (reports/'protection.md').write_text(f"""# 175 关冻结保护核验

本次基线为 animal-catcher-175-v1.2.0-final。以原交付归档、冻结目录、候选副本作三方逐文件 SHA-256 比对，共 {baseline['equalFiles']} 项一致，包含原清单本身。

- 原 Stage3.2 压缩包 SHA-256 为 {baseline['sha256']}
- 原总索引 SHA-256 为 {baseline['indexSHA256']}
- 原文件清单 SHA-256 为 {baseline['frozen']}

175 关按原 displayOrder 读取。第 132 关保留原版，135、144、145、159、163、164 沿用已确认建议配置。原编号、动物及关卡 ID、矩阵、颜色、队列、绑定、证明、难度与标签均与冻结索引比对。外层索引仅在源引用前加 frozen-175/，并按分类原始出现顺序添加类内序号。原文件未改动。全局 176—210 的类内序号各为 26—30。旧提案中的箭毒蛙、儒艮、旗鱼未纳入。

共享引擎在本轮重放原 {original['wins']} 条证明，{original['steps']} 步，{original['frames']} 帧状态，双选 {original['doublePicks']} 次，剩余 {original['remaining']} 格。复核归档中的 {rec['archivedGamesReadOnly']:,} 局旧模拟，不计为新模拟。

新增 {outcomes['wins']} 关通过。合计 {allrec['wins']} 关、{allrec['steps']} 步、{allrec['frames']} 帧状态、{allrec['doublePicks']} 次双选。峰值 {allrec['peak']} 槽，剩余 {allrec['remaining']} 格。verify-210.json 提供每关状态序列摘要。可用 Node.js 24 运行 candidate-210/verify-210.mjs 离线重验。
""",'utf8')
 print('Review',joinnums(watch),'near',joinnums(near),'unknown',count('unknown'),count('twoUnknown'))
if __name__=='__main__':
 make_stage4();analyze();write_md()
