"""Publish a stand-alone current versus suggestion review from paired evidence and the independent routes audit."""
from pathlib import Path
import csv,json
d=Path(__file__).resolve().parent
read=lambda name:json.loads((d/name).read_text('utf8'))
rows=read('REPORT.json')['records']
old={r['id']:r for r in read('../paths/summary.json')}
new={r['id']:r for r in read('../paths/proposals.json')}
summary=['# 原队列与八项独立建议','',
'本表的「原」指已验收美术配套的 Stage2.2 重制队列。八项均为建议，尚未套用到 125 关候选目录。每关仅交换一列内两颗未绑定的球。逐个 ID 比对后，球色、容量、绑定对象、列归属、绑定所在深度、其他球的次序、矩阵、调色板和规则完全相同。八关均保留原通关步数及实际双选次数。','',
'## 先试哪几关','',
'先交替试玩第 10、34、60 关，检查早期路线、中段唯一选择和高压缓解。第 16、40 关仍需特别关注两槽预留。第 84 关的三步前瞻成功率提升幅度较大，不能仅按算法数值决定替换。','',
'| 关卡 | 同一列从队首起交换 | 球 ID | 原步数＝新步数 | V1 | V2 | 最长连续唯一 | 其他点击仍可通关 | 缺双槽状态数 |',
'|---|---|---|---:|---|---|---|---|---|']
wins=['','## 四类策略通关率','',
'每个百分比的分母均为 2,000。各策略同一局采用相同的原队列与提案种子。表内均按原 → 建议排序。','',
'| 关卡 | 随机 % | 优先释放 % | 优先消除 % | 三步前瞻 % | 前两步安全序列 | 连续四槽 | 释放步数 |',
'|---|---|---|---|---|---|---|---|']
extra={'R010':'前两步可解序列翻倍，前 5 个证明状态合计 20 个合法操作全部有后续解，原先为 10/20。释放步数少 1。','R016':'已到队首但缺两槽的状态从 4 增至 5，建议保留现队列作为对照。','R034':'两种贪心策略在 2,000 局内都没有获胜。不代表无法通关。原路径上 10 个局部最大消除可能误导的节点仍存在。','R040':'对照意义在于首步的安全性。缺双槽状态从 2 增至 5，第 2 步起的连续 6 个唯一决策仍存在。若更在意双槽压力，保留原方案。','R052':'局部最大消除可能误导的节点从 6 降至 1，但总释放步数减少 1。','R060':'非主路径的单步可恢复比例仍不足一半，连续唯一段缩短但最早的最长段提前至第 9 步。','R084':'处于第 83 关后的高难段。建议版前瞻 306/2000，但随机及优先消除仍分别为 0 和 2.70%。','R093':'局部最大消除可能误导的节点从 1 变为 2，随机策略由 1 次通关降至 0 次。'}
notes=['','## 逐关判断','']
table=[['关号','动物','列号','深度A','球A','色A','容量A','深度B','球B','色B','容量B','版本','V1','V2','随机%','优先释放%','优先消除%','三步前瞻%','前两步可解序列','前两步合法序列','每局激活','每局双选','缺双槽态','连续四槽','连续唯一','备选数量','可恢复率%','释放步数','证明步数','主证指纹']]
trans=lambda a,b:f'{a}→{b}'
for item in rows:
 k=item['id'];name=k+' '+item['name'];c=item['change'];x,y=item['old'],item['new'];p,q=old[k],new[k]
 assert x['fingerprint']==p['fingerprint'] and y['fingerprint']==q['fingerprint']
 assert x['steps']==y['steps']==p['steps']==q['steps']
 assert p['recoverable']==x['alternatives'] and q['recoverable']==y['alternatives']
 f=lambda k:trans(x[k],y[k]);g=lambda k:trans(p[k],q[k])
 summary.append(f"| {name} | 第 {c['column']} 列第 {c['from']} ↔ {c['to']} 颗 | {c['front']['id']} ↔ {c['back']['id']} | {x['steps']} | {f('V1')} | {f('V2')} | {f('unique')} | {g('recoverPct')}% | {g('blockedTurns')} |")
 wins.append(f"| {name} | "+' | '.join(trans(a,b) for a,b in zip(x['win'],y['win']))+f" | {p['twoSafe']}/{p['twoTotal']}→{q['twoSafe']}/{q['twoTotal']} | {f('highRun')} | {f('releaseSteps')} |")
 notes.append('- **'+name+'**　'+item['reason']+extra[k])
 for label,m,a in [('Stage2.2',x,p),('独立建议',y,q)]:
  table.append([item['order'],item['name'],c['column'],c['from'],c['front']['id'],c['front']['hex'],c['front']['n'],c['to'],c['back']['id'],c['back']['hex'],c['back']['n'],label,m['V1'],m['V2'],*m['win'],a['twoSafe'],a['twoTotal'],m['actualActivationsAvg'],m['actualSelectionsAvg'],a['blockedTurns'],m['highRun'],m['unique'],m['alternatives'],a['recoverPct'],m['releaseSteps'],m['steps'],m['fingerprint']])
notes+=['','## 验证与复算','',
'1. 先按原证明最长连续唯一段定位（第 40 关改按开局），每关考察 54 个同列局部交换。排除已经绑定、同色、无法证明可解、改变双选次数等情形，再按路径、槽压和小样策略筛选。试算和求解未知均不算正式通过。第 40 关仅一项同时通过开局三路有解和其他候选筛选约束。search 目录中的 s 和 choice.json 坐标从 0 起，给策划的表格均从 1 起。','',
'2. 对选中建议重新独立求解、重放，检查六色容量、四列、双槽要求、首次激活和编辑器回读。所有建议证明终局剩余 0、无未决分支。候选衡量用的 cost 仅用于缩小试玩范围，未替代 V1、V2 评分。箭头两侧使用各自独立求解路径。可恢复率为沿证明每一步除该次实际选择外的其他合法选择中，有解者的占比。缺双槽按稳定状态计，同一对球可能跨多个状态。','',
'3. 复用 Stage2.2 现有 64,000 局，另对 8 个建议新执行 64,000 局，每关 4 种策略 × 两组 × 各 1,000 局。各关原、建议逐局种子匹配，日志摘要、指纹、计数与分组结果逐一核对。每组抽查前 16 局，前三种策略与原生选列路径逐局比对，三步前瞻与原生算法汇总字段比对，抽检不另加计。小样试算另计，不作为正式通关率。','',
'4. 第 40 关历史汇总及第 84 关提案首轮汇总出现部分小数字段与原始记录不符。逐局重算后，前者的随机胜局为 0，后者随机 0、释放 7、消除 54。表格采用日志重算结果。历史文件未改。统计方法和原始路径可在 assemble.py 与 analysis/new 复核。','',
'5. 运行环境为完整开发仓库。在独立副本中从根目录执行 node samples/v1230/proposals/pool.mjs search，再按已选择的 choice.json 执行 node samples/v1230/proposals/pool.mjs verify 和 python -X utf8 samples/v1230/proposals/assemble.py。最后用 paths 生成当前及建议路径分析，再执行 python -X utf8 samples/v1230/proposals/report.py。全部写入建议目录的脚本均不回写已验收关卡。','',
'球序修改是可供选择的提案，需由策划按单关批准。未向任何正式关卡目录写入。']
(d/'README.md').write_text('\n'.join(summary+wins+notes)+'\n',encoding='utf8')
with (d/'compare.csv').open('w',encoding='utf-8-sig',newline='') as f:csv.writer(f).writerows(table)
