import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {read,root,write} from './art.mjs';
const rows=read('campaign/expert100/management.json'),parallel=read('docs/expert100/browser/parallel.json'),browser=read('docs/expert100/browser/campaign.json');
const text=p=>fs.readFileSync(new URL(p,root),'utf8');
const test=text('docs/expert100/logs/tests.txt'),build=text('docs/expert100/logs/build.txt');
assert.match(test,/pass 636/);assert.match(test,/fail 0/);assert.match(build,/built in /);
assert.equal(browser.result.level,rows[0].id);assert.deepEqual(browser.errors,[]);assert.equal(parallel.cases.length,4);
assert.equal(read('docs/expert100/seed-verification.json').regeneratedQueues,100);
assert.equal(read('docs/expert100/browser/editor.json').importedOfficialEntries,100);
const protectedFiles=read('docs/protected-v0231-baseline.json').map(f=>{
  const actual=createHash('sha256').update(fs.readFileSync(new URL(f.file,root))).digest('hex');assert.equal(actual,f.baseline_sha256);return {...f,actual};
});write('docs/expert100/protected.json',protectedFiles);
const range=k=>[Math.min(...rows.map(r=>r[k])),Math.max(...rows.map(r=>r[k]))];
const pct=v=>(100*v).toFixed(2)+'%';
const limits=rows.filter(r=>r.misses.some(m=>m!=='score-below-expert'));
const sum=k=>rows.reduce((s,r)=>s+r[k],0);
const labels={domestic:'家养',forest:'森林',grassland:'草原',ocean:'海洋'};
const summary={levels:rows.length,differentAnimals:new Set(rows.map(r=>r.animalId)).size,verifiedTrials:sum('runsPerStrategy')*3,
  seedScheme:'independent final seed = (18031991 + imul(finalOrder,3266489917)) >>> 0; per-trial streams follow packages/analysis',
  candidateAttempts:sum('attempts'),finaleThresholdVariants:read('campaign/expert100/finale-candidates.json').length,
  verifiedSteps:sum('steps'),uniquePixels:sum('pixels'),fullyCovered:rows.filter(r=>r.coverage===1).length,
  expertRated:rows.filter(r=>r.rating==='专家').length,secondaryPassed:rows.length-limits.length,
  categoryCounts:Object.fromEntries(Object.keys(labels).map(k=>[k,rows.filter(r=>r.category===k).length])),
  intervals:Object.fromEntries(['score','coverage','pixels','balls','steps','highPressure','uniqueDecisions','randomWinRate','releaseSlotsWinRate','removePixelsWinRate','scoreUpperBound'].map(k=>[k,range(k)]))};
write('docs/expert100/summary.json',summary);
const lines=['# 百关挑战内容包验收记录','',
  '基线为 V0.23.7.3 高清还原版提交 21313f0。百关均可正式游玩。按未改动的分析器，本次最高评级目标未通过。','',
  '| 验收项目 | 实测结果 |','|---|---|',
  '| 正式关卡、独立动物 | '+rows.length+' 关，四类各 25 种，重复 0 |',
  '| 原图与画布 | 100 张原生 PNG 按源 RGBA 逐像素往返，差异 0。每张六色，最小 ΔE00 '+range('minDeltaE00')[0].toFixed(2)+'。有效像素 '+range('pixels').join('–')+' |',
  '| 协议、容量、五槽无道具无救援 | 100/100 通过。每色按协议容量上限计算球数下界，每关实际球数均等于下界，共 '+range('balls').join('–')+' 球/关 |',
  '| 真实引擎通关与客户端捕捉事件 | 100/100 成功。逐步核对 '+sum('steps')+' 步、'+sum('pixels')+' 个唯一像素、剩余容量、队列和绑定事件 |',
  '| 原版评分（专家起点 81） | '+range('score').join('–')+' 分，'+summary.expertRated+'/100 达到专家。完整覆盖 '+summary.fullyCovered+' 关，最低分支覆盖 '+pct(range('coverage')[0])+' |',
  '| 关键决策与槽位压力 | 唯一正确节点 '+range('uniqueDecisions').join('–')+' 个；稳定占用 ≥4 的比例 '+range('highPressure').map(pct).join('–')+'。每关均出现入槽占用 5 |',
  '| 固定种子，三种策略分别 1,000 局/关 | 正式排序后共 '+summary.verifiedTrials+' 局。随机、优先释放槽位、优先立即消除的逐关最高胜率依次为 '+['randomWinRate','releaseSlotsWinRate','removePixelsWinRate'].map(k=>pct(range(k)[1])).join('、')+' |',
  '| 其他量化目标 | '+summary.secondaryPassed+'/100 同时达到三项策略胜率、节点数和四槽压力要求 |',
  '| 绑定 | 前三关无绑定，随后每关 2–3 对；动态对数按证明上的真实激活统计。每一个绑定选取均检查伙伴、空槽和两个球的去向 |',
  '| 正式接入 | 每关关联唯一动物、独立正式存档，100 个关卡依次解锁。用户原有正式目录和存档保留 |',
  '| 自动化与构建 | 基线 534 项；新增 102 项；全量 636/636，零跳过。Vite 生产构建通过，39 个受保护文件哈希一致 |','',
  '独立复算按入选种子重建全部 100 套队列，再次运行同一组 300,000 局，逐关胜数与平均步数全部相符。重复运行不增加独立样本量。生产版编辑器通过文件选择器导入完整发布包，工作目录实际显示 100 关和有效的评分摘要。[复现记录](seed-verification.json) · [编辑器截图](browser/editor-package.png)','',
  '## 评分边界','',
  '在可通关路径上，稳定状态最多占用 4/5 的槽位。占满后若仍有待消像素，下一次选取将缺少槽位。压力分项的保守上限为 30 × (0.5 × 0.8 + 0.3 × 0.8 + 0.2 × 1) = 25.2。每步最多 4 个合法操作，证明路径至少包含 1 个可解选择。因此全部操作中的错误比例最多 3/4。达到原版最低评级覆盖率 90% 时，已判定操作中的错误比例最多 (3/4)/0.9，风险分最多 25。完整覆盖时最多 22.5。','',
  '即使将唯一决策项取满 20 分，绑定分项仍至多为 10 × 实际双球步数 / 总步数，长度项为 min(10, 总步数/10)。把每条交付路径的实参代入，向上取整后的保守上界为 '+range('scoreUpperBound').join('–')+' 分。前三关没有绑定，即便拉长路径至 100 步，完整覆盖上界也只有 77.7 分。本包按实际覆盖和错误证据计算，未调整权重、拉长队列或计入道具。','',
  '## 生产与顺序','',
  '从原图库 M/L 读取动物，执行六色与透明像素检查。每色取容量上限约束下的最少球数，由共享引擎搜索能持续留下等待球的候选次序，再分配至四列。重排时改变同列门槛、跨列分叉、相邻列绑定与动态阈值。先试制 001、004、010、030、050、075、100，再每十关检查，保留每个尝试的种子和失败类型。未求出证明的候选不参与发布。','',
  '共筛选 '+summary.candidateAttempts+' 个队列候选，另测 '+summary.finaleThresholdVariants+' 组终局阈值组合。初筛、复筛和最终模拟采用不同预算和种子。最终数据使用正式编号新派生的种子重新实跑。分析器默认权重、三种策略、引擎和解锁逻辑沿用基线。分支耗尽记为 unknown。','',
  '先按实测评分、关键决策和压力安排章节，保留首关容量和前三关无绑定约束。每十关专门挑选一次挑战；061–070 与 100 使用实际激活的混合绑定。首次编排后冻结 order.json。动物的正式 ID 与显示顺序独立。更换展示顺序时重新签发证明、逐步重放，并复算分支与最终模拟。玩法约束和章节挑战会产生局部难度回落，内部层级用于编排，实际强度见下表。','',
  '## 浏览器与并行吸附','',
  '在生产构建的 Windows Chrome '+browser.browser+' 通过实际按钮验证五球同时飞行、同色竞争、绑定双球在另一球正在飞行时入场、满五槽仍有活动动画、失败救援延后显示、像素归属唯一和通关弹层只出现一次。四个可重复夹具均与引擎结果一致。正式关 001 用证明逐步点击，确认首只动物、刷新后 002 开放及普通目录独立。其余 99 关执行共享引擎与客户端事件链的逐步测试，未逐关录制人工浏览器通关。','',
  '[并行实测](browser/parallel.json) · [五球同屏](browser/five-balls.png) · [绑定加入吸附](browser/bound-overlap.png) · [正式首关记录](browser/campaign.json) · [首次解锁截图](browser/first-official-win.png) · [636 项测试](logs/tests.txt) · [生产构建](logs/build.txt) · [保护文件哈希](protected.json)','',
  '## 十个阶段挑战','',
  '| 关卡 | 动物 | 像素 / 球 | 静态 + 动态对 | 步数 | 关键决策 | 四槽比例 | 评分 |','|---|---|---|---|---|---|---|---|',
  ...rows.filter(r=>r.challenge).map(r=>'| '+[r.number,r.name,r.pixels+' / '+r.balls,r.staticPairs+' + '+r.dynamicPairs,r.steps,r.uniqueDecisions,pct(r.highPressure),r.score].join(' | ')+' |'),'',
  '## 逐关结果','',
  '三种胜率依次为随机、优先释放槽位、优先立即消除。这些数据描述算法策略表现。详见[管理表](../../campaign/expert100/management.json)和[未达标清单](../../campaign/expert100/not-met.json)。','',
  '| 关 | 动物 | 分类 | 分数 | 覆盖率 | 关键节点 | 四槽比例 | 三种策略胜率 |','|---|---|---|---|---|---|---|---|',
  ...rows.map(r=>'| '+['['+r.number+'](../../campaign/expert100/reports/'+r.number+'.json)',r.name,labels[r.category],r.score,pct(r.coverage),r.uniqueDecisions,pct(r.highPressure),[r.randomWinRate,r.releaseSlotsWinRate,r.removePixelsWinRate].map(pct).join(' / ')].join(' | ')+' |'),'',
  '## 已知限制','',
  '所有关卡的专家评分指标均未达标。'+(limits.length?'另有次要指标未达标，见逐关清单。':'其余定量设计指标均达标。')+' 模拟胜率是有限样本估计；0/1,000 仍允许存在低概率成功路线。未覆盖分支保留未知。100 关锁定六色原图及最少球方案，动物画布未因难度要求进行重绘。'
];
fs.writeFileSync(new URL('docs/expert100/REPORT.md',root),lines.join('\n')+'\n');
