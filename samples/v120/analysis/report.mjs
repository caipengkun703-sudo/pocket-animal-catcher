import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {folder,parse} from './search.mjs';
import {verifyProof} from '../../../packages/operations/model.mjs';
import {replayPath} from '../../../packages/analysis/index.mjs';
import {reference} from '../../../scripts/v0300/stage2-levels-common.mjs';

const out=folder+'/analysis/',pct=n=>(100*n).toFixed(2)+'%',nf=n=>n.toFixed(2);
const table=(header,rows)=>['| '+header.join(' | ')+' |','|'+header.map(()=>'---').join('|')+'|',...rows.map(r=>'| '+r.join(' | ')+' |')].join('\n');
const policyNames=['随机合法','优先释放','优先消除','三步前瞻'];
const profiles=[],rows=[],details=[],seen=new Set();
const headers=['样例','物种','组别','组种子','策略','局数','胜局','通关率','平均步数','平均剩余像素','平均槽位占用率','平均实选绑定对数','满槽失败','双槽不足','其他无合法操作'];
for(const id of ['S01','S02','S03','S04','S05']){
 const level=parse('data/'+id),proof=parse('data/'+id+'.proof'),s=parse('data/'+id+'.stats');
 assert(await verifyProof({level,proof}));
 assert.deepEqual(JSON.parse(JSON.stringify(replayPath(level,proof.path).frames)),proof.frames);
 assert.equal(s.fingerprint,proof.fingerprint);
 assert.equal(s.metrics.coverage,1);
 const logs=readdirSync(out).filter(f=>f.startsWith(id+'-candidates-')).map(f=>parse('analysis/'+f.slice(0,-5)));
 const graded=logs.flatMap(l=>l.results);
 s.candidateCount=logs.reduce((n,e)=>n+e.counters.candidates,0);
 s.graded=graded.length;
 s.maxCandidate=Math.max(...graded.map(r=>r.score));
 const winning=new Set();
 for(const g of s.groups){
  const record=parse('analysis/'+id+'-'+g.group);
  const bytes=readFileSync(out+record.trialLog);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),g.traceSha256);
  const log=JSON.parse(gunzipSync(bytes));assert.equal(log.fingerprint,proof.fingerprint);
  assert.equal(log.traces.length,4);
  for(const [k,p] of g.policies.entries()){
   const t=log.traces[k];assert.equal(t.length,1000);
   assert.equal(p.strategy,log.strategies[k]);
   assert.equal(t.filter(x=>x.remaining===0).length,p.wins);
   assert.equal(t.reduce((n,x)=>n+x.steps,0),p.totals.steps);
   assert.equal(t.reduce((n,x)=>n+x.pressure,0),p.totals.pressure);
   assert.equal(t.reduce((n,x)=>n+x.remaining,0),p.totals.remaining);
   for(const x of t){
    assert(!seen.has(x.seed));seen.add(x.seed);
    assert.equal(x.steps,x.path.length);assert(/^[0-3]+$/.test(x.path));
    if(!x.remaining)winning.add(x.path);
   }
   rows.push([id,s.name,g.group,g.seed,policyNames[k],p.runs,p.wins,pct(p.winRate),nf(p.averageSteps),nf(p.averageRemaining),pct(p.averagePressure),nf(p.averagePairs),p.failures.full,p.failures.pairNeedsTwoSlots,p.failures.noLegalMove]);
  }
 }
 s.distinctSimulatedWinningPaths=winning.size;
 profiles.push(s);
 details.push('### '+id+' · '+s.name, '',
  '画布 '+level.board.width+' × '+level.board.height+'，'+s.pixels+' 个有效像素。按调色板顺序逐色核对像素及容量为 '+s.capacity.join(' / ')+'，四列球数为 '+level.queue.map(l=>l.length).join(' / ')+'，单列同色最长 '+s.maxColorRun+' 球。'+s.selection.editor.sourceStats.balls+' 颗原始球整理为 '+s.balls+' 颗。独立求解访问 '+s.visited+' 个节点，用时 '+nf(s.solverMs)+' ms，最高入槽需求 '+s.peak+'，最终 0 像素。','',
  '选取列序列（人工从左向右为 1–4）','',proof.path.map(c=>c+1).join(' '),'',
  '双球选取步骤（从 1 起）　'+(proof.bonds.selected.map(e=>e.step+'〔'+e.ids.join('+')+'〕').join('，')||'无')+'。首次激活、入槽前后、消除量、剩余像素、队列和完整局面见 [逐步证明](../data/'+id+'.proof.json)。[编辑器导入](../data/'+id+'.json) · [分支与可恢复路径]('+id+'-branches.json) · [A 组]('+id+'-A.json) · [B 组]('+id+'-B.json)','',
  '关卡 SHA-256　'+s.fingerprint,'');
}
assert.equal(seen.size,40000);
const archive=table(['样例','V1','V2','随机','优先释放','优先消除','三步前瞻'],[50,55,60,65,70].map(t=>{
 const r=reference(t);return [r.name+'（档 '+t+'）',r.score,r.scoreV2,...[r.random,r.release,r.remove,r.lookahead].map(pct)];
}));
const report=['# 口袋动物捕捉 · V1.2.0 Stage2 难度校准','',
 '五槽无道具证明 5 / 5，原生矩阵策略模拟 40,000 局。按沿用的 V1 实分衡量，目标 ±3 分内 '+profiles.filter(s=>Math.abs(s.target-s.score)<=3).length+' / 5。高档分数与策略胜率的变化方向并不一致，S03–S05 请策划结合试玩判断。没有把目标分写成评测分。','',
 '## 样例对照','',
 table(['样例','目标','V1 实分','偏差','V2 A / B','球数','步数','实选绑定','模拟胜局不同列序列'],profiles.map(s=>[s.id+' '+s.name,s.target,s.score,s.score-s.target,s.groups.map(g=>g.scoreV2).join(' / '),s.balls,s.steps,s.pairs,s.distinctSimulatedWinningPaths])),'',
 table(['样例',...policyNames,'平均每步消除','每步可通关选项'],profiles.map(s=>[s.id,...s.policies.map(p=>pct(p.winRate)),nf(s.pixelsPerStep),nf(s.metrics.choices)])),'',
 '每个胜率合并两组共 2,000 局。随机策略对长局的区分较差，三步前瞻成绩有梯度。S05 的低通过率值得重点关注。若人工也认为困难，应先缩短连续受限区间或调整关键颜色的出场次序，再重新测量。','',
 '## 证明路径及补救空间','',
 table(['样例','唯一正确 / 有选择','比例','最长连续唯一','三槽 / 四槽步数','最长连续高压','有释放步骤','可行备选','已证错误率'],profiles.map(s=>[s.id,s.uniqueCount+' / '+s.metrics.choiceNodes,pct(s.uniqueRatio),s.metrics.longestUnique,s.metrics.threeSteps+' / '+s.metrics.fourSteps,s.metrics.highRun,s.freeSlotSteps,s.alternativeWins,pct(s.branches.provenWrongRatio)])),'',
 '有选择指至少两个合法选项。可行备选只统计主证明路径沿途已验证可通关的其他动作。可从各关分支明细找到续走序列。已证错误包含立即失败或已证无解。分支覆盖率均为 100%，范围限于所选路径的相邻合法操作。高压是稳定占用四槽，释放指一次动作结算后至少有一颗球离场。所有首次绑定激活均检查相邻列首排和次排的斜对角，实际双选前复查两个空槽。','',
 '## 评分上限和参考','',
 '保留 packages/analysis/scoring.mjs 原权重。成功路径每步稳定占用最多四槽，压力项至多 25.2 分。每步至多四个合法动作且至少一个可通关，错误风险至多 22.5 分。唯一正确和长度项上限各 20、10 分。S05 至少需 ceil(850/12) − 5 = 66 步，绑定项至多 10 × 5 / 66。即使把各项宽松上限相加，原始总分也低于 78.46，无法进入 88 ±3。S04 要达到 75 也需多项接近理论极限。未改动原评分器，V2 另列。','',
 table(['样例','压力','风险','唯一决策','绑定','长度','候选尝试','评分记录','候选最高 V1'],profiles.map(s=>[s.id,...s.scoring.components.map(c=>nf(c.points)),s.candidateCount,s.graded,s.maxCandidate])),'',
 '候选阶段使用独立搜索种子，模拟为小样本，裁剪搜索预算时未验证路径一律淘汰。列出的候选最高分是有限搜索记录，未必能兼顾容错与前瞻策略。最终重新独立求解，验证指纹后固定队列。','',
 '沿用已验收动物园样例档案（docs/v0300-stage1/difficulty-v2/metrics/summary.json，after.B），以下为历史参照。','',archive,'',
 '## 40,000 局策略明细','',
 '5 个样例 × A、B 两组 × 4 策略 × 1,000 局。每局独立种子，计入胜负全部操作。平均槽位占用率为逐步稳定占用之和除以总步数再除以 5。最后三列是终局状态计数。满槽表示五槽无后续动作，双槽不足表示占用四槽时已无合法选项，其他归入无合法操作。数值仅用于算法比较。','',
 '[模拟明细 CSV](simulation.csv)','',
 table(headers,rows),'',
 '原始结果 Sxx-A.json.gz、Sxx-B.json.gz 可用 gzip 解压为 JSON，包含逐局 seed、path（零基列号字符串）、steps、remaining、pressure（逐步占用个数之和）、pairs、failure。A/B 文件另有分组统计及 SHA-256。前 3 策略调用 simulateTrial，第四个调用原始三步 simulateLookahead。仅在分析用内存副本加路径观察，S03–S05 增大结果缓存，未改评分、转移、随机数或前瞻深度。逐组前 16 局与原接口校对，逐条路径从原始矩阵回放计量。','',
 '## 导入与复核','',
 '导入 data 目录下的 S01.json 至 S05.json 各独立关卡文件。编辑器分配内部草稿 ID，样例不加入正式目录。容量来自编辑器同源 rules.generate，按同色总量均分为尽量少的 1–12 容量球，再搜索排列和斜向预设。关卡编号使用样例独立局部序号。','',
 '在项目根目录以 Node 24 重新验证时，下面各命令依次生成五关记录和报告。若需重跑耗时模拟，请在副本中执行以保留原始计时。','',
 '~~~',...profiles.map(s=>'node samples/v120/analysis/verify.mjs '+s.id+' '+s.selection.offset+' '+s.selection.index),'node samples/v120/analysis/report.mjs','~~~','','## 五槽无道具证明','',...details];
writeFileSync(out+'REPORT.md',report.join('\n'));
writeFileSync(out+'simulation.csv','\ufeff'+[headers,...rows].map(row=>row.join(',')).join('\r\n')+'\r\n');
console.log(profiles.map(s=>[s.id,s.score,s.groups.map(g=>g.scoreV2),s.policies.map(p=>p.winRate),s.distinctSimulatedWinningPaths]),seen.size);

