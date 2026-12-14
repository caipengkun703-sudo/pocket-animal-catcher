import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {folder,parse,ids} from './common.mjs';
import {verifyProof} from '../../../packages/operations/model.mjs';
import {replayPath} from '../../../packages/analysis/index.mjs';
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs';
import {pixelStats} from '../../../packages/editor-model/index.js';
import {readOfficialEntries} from '../../../scripts/v0300/stage2-content.mjs';

const out=folder+'/analysis/',pct=n=>(100*n).toFixed(2)+'%',nf=n=>n.toFixed(2);
const table=(header,rows)=>['| '+header.join(' | ')+' |','|'+header.map(()=>'---').join('|')+'|',...rows.map(r=>'| '+r.join(' | ')+' |')].join('\n');
const policyNames=['随机合法','优先释放','优先消除','三步前瞻'];
const profiles=[],rows=[],details=[],seen={old:new Set(),new:new Set()},commands=[];
const headers=['样例','版本','物种','原正式序号','组别','组种子','策略','局数','胜局','通关率','平均步数','平均剩余像素','平均槽位占用率','平均实选绑定对数','满槽失败','双槽不足','其他无合法操作'];
const official=await readOfficialEntries();
for(const id of ids){
 const pair=[];
 const art=parse('art/'+id);
 for(const kind of ['old','new']){
 const key=kind+'/'+id,level=parse('data/'+key),proof=parse('data/'+key+'.proof'),s=parse('data/'+key+'.stats');
 const e=official.find(v=>v.levelId===level.id);assert(e);
 assert.equal(s.order,e.sortOrder);assert.equal(s.animalId,e.animalId);
 assert.equal(level.name,e.level.name);assert.equal(level.order,e.level.order);
 assert.equal(s.name,art.name);assert.equal(s.levelId,e.level.id);
 assertLevel(level);assert(pixelStats(level).balanced);
 if(kind==='old'){
   assert.deepEqual(level,e.level);assert.deepEqual(proof.path,e.proof.path);assert.equal(proof.fingerprint,e.proof.fingerprint);
 }else{
   assert.notEqual(proof.fingerprint,e.proof.fingerprint);
   assert.deepEqual(level.board.cells,Array.from(art.rows.join(''),c=>c==='.'?-1:+c));
   assert.deepEqual(level.palette,art.palette);
   assert.deepEqual(level.board.width,art.rows[0].length);assert.equal(level.board.height,art.rows.length);
   assert.notDeepEqual(e.level.queue,level.queue);
   assert.equal(new Set(level.queue.flat().map(b=>b.id)).size,s.balls);
   assert.equal(level.queue.flat().filter(b=>b.bond).length/2,s.pairs);
   assert.equal(level.rules.bondMilestones.length,0);
   const cfg=parse('analysis/'+key+'-calibration');
   assert.deepEqual(cfg.rated[0].queue,level.queue);
   commands.push('node samples/v1210/analysis/produce.mjs '+id+' '+cfg.offset+' '+cfg.rounds+' '+cfg.finalists);
 }
 assert(await verifyProof({level,proof}));
 assert.deepEqual(JSON.parse(JSON.stringify(replayPath(level,proof.path).frames)),proof.frames);
 assert.equal(s.fingerprint,proof.fingerprint);
 assert.deepEqual(s.colors,s.capacity);assert.equal(proof.frames.at(-1).remainingPixels,0);
 assert(proof.frames.every(f=>f.pressure.allocationOccupancy<=5));assert.equal(proof.frames.at(-1).status,'win');
 const winning=new Set();
 for(const g of s.groups){
  const record=parse('analysis/'+key+'-'+g.group);
  const bytes=readFileSync(out+kind+'/'+record.trialLog);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),g.traceSha256);
  const log=JSON.parse(gunzipSync(bytes));assert.equal(log.fingerprint,proof.fingerprint);assert.equal(record.fingerprint,proof.fingerprint);
  assert.equal(log.traces.length,4);assert.equal(log.seed,g.seed);assert.equal(g.scoreV2,record.scoreV2.value);
  for(const [k,p] of g.policies.entries()){
   const t=log.traces[k];assert.equal(t.length,1000);
   assert.equal(p.strategy,log.strategies[k]);
   assert.equal(t.filter(x=>x.remaining===0).length,p.wins);
   for(const col of ['steps','pressure','remaining','pairs'])assert.equal(t.reduce((n,x)=>n+x[col],0),p.totals[col]);
   for(const x of t){
    assert(!seen[kind].has(x.seed));seen[kind].add(x.seed);
    assert.equal(x.steps,x.path.length);assert(/^[0-3]+$/.test(x.path));
    if(!x.remaining)winning.add(x.path);
   }
   rows.push([id,kind==='new'?'重制':'原版',s.name,s.order,g.group,g.seed,policyNames[k],p.runs,p.wins,pct(p.winRate),nf(p.averageSteps),nf(p.averageRemaining),pct(p.averagePressure),nf(p.averagePairs),p.failures.full,p.failures.pairNeedsTwoSlots,p.failures.noLegalMove]);
  }
 }
 for(const [k,p] of s.policies.entries()){
  assert.equal(p.runs,2000);assert.equal(p.winRate,p.wins/2000);
  assert.equal(s.groups.reduce((n,g)=>n+g.policies[k].wins,0),p.wins);
 }
 s.distinct=winning.size;
 s.staticPairs=level.queue.flat().filter(b=>b.bond).length/2;s.milestones=level.rules.bondMilestones.length;
 s.size=level.board.width+'×'+level.board.height;
 pair.push(s);
 if(kind==='new'){
  details.push('### '+id+' · '+s.name+'（原第 '+s.order+' 关）','',
  s.size+'，'+s.pixels+' 格。六色像素和球容量逐色相等，按调色板顺序为 '+s.capacity.join(' / ')+'。四列球数 '+level.queue.map(l=>l.length).join(' / ')+'，单列同色最长 '+s.maxColorRun+' 球。独立求解访问 '+s.visited+' 个节点，用时 '+nf(s.solverMs)+' ms。最高入槽需求 '+s.peak+'，剩余 0 格。','',
  '证明列序列（从左向右编号 1–4）','',proof.path.map(c=>c+1).join(' '),'',
  '双球选取步骤（从 1 起）　'+(proof.bonds.selected.map(e=>e.step+'〔'+e.ids.join('+')+'〕').join('，')||'无')+'。步骤及球 ID、首次激活、占用变化、剩余像素与局面见 [新证明](../data/'+key+'.proof.json)。[原证明](../data/old/'+id+'.proof.json) · [关卡文件](../data/'+key+'.json) · [备选与补救路径]('+key+'-branches.json) · [A 组]('+key+'-A.json) · [B 组]('+key+'-B.json)','',
  '原指纹　'+s.oldHash,'','新指纹　'+s.fingerprint,'');
 }
 }
 profiles.push(pair);
}
assert.equal(seen.old.size,80000);assert.deepEqual(seen.old,seen.new);
const t=(columns,keys)=>table(['样例',...columns],profiles.map(([a,b])=>[a.id+' '+a.name,...keys.map(fn=>fn(a)+' → '+fn(b))]));
const combined=profiles.flat(),key=s=>s.id+(s.kind==='old'?' 原':' 新');
const delta=(a,b)=>((b-a)*100>=0?'+':'')+nf((b-a)*100);
const report=['# 口袋动物捕捉 · V1.2.0 Stage2.1 新旧关卡难度复核','',
 '10 个原关重新验证正式证明，10 个重制关独立求解，全部通过五槽、无道具、无救援重放。两版各执行 80,000 局，合计 160,000 局。统计来自实际算法运行，玩家体验、节奏与美术辨识度留待策划逐关确认。','',
 '## 原版 → 重制','',
 t(['关号','画布','像素','球数','证明步数','V1','V2 A / B'],[s=>s.order,s=>s.size,s=>s.pixels,s=>s.balls,s=>s.steps,s=>s.score,s=>s.groups.map(g=>g.scoreV2).join('/')]),'',
 'R09 按正式目录位于第 112 关，内部 order 仍为 111。R10 火烈鸟沿用草原分类和原第 12 关。原始身份见 [映射表](roster.json)。','',
 t(policyNames,policyNames.map((name,i)=>s=>pct(s.policies[i].winRate))),'',
 '每个策略合并两组共 2,000 局。下表是新减旧的胜率百分点差，正数表示该策略更容易赢。','',
 table(['样例',...policyNames,'步数变化'],profiles.map(([a,b])=>[a.id+' '+a.name,...a.policies.map((p,k)=>delta(p.winRate,b.policies[k].winRate)),b.steps-a.steps])),'',
 '## 策划试玩建议','',
 '第 1、2、3 关对应 R01、R03、R05，均保持零绑定。释放优先和前瞻策略在三关均高于原版。R05 多 13 步，随机策略下降 3.70 个百分点，建议检查连续操作是否过长。第 4、5 关未动。','',
 '- R02 奶牛释放优先提高 11.65 个百分点，消除优先下降 25 个百分点，前瞻下降 9.75 个百分点。请对照按大色块点球和优先腾出槽位两种操作，观察过早受限的风险。','',
 '- R04 大熊猫和 R07 海豚的原版四策略均无胜局，正式证明仍有效。前瞻在新版分别达到 9.30% 与 29.10%。海豚另外三个策略合计 6,000 局只有一次胜局，提前规划的收益明显提高。最长连续唯一正确决策从 17 步降到 5 步，备选增至 42 个。请验证熟练玩家是否觉得变得过易，以及新手是否仍频繁失败。','',
 '- R06 长颈鹿的有效像素从 448 增至 694，证明从 40 步到 60 步，增加 50%。单球容量上限 12，按新六色分布至少需 61 球，已采用 61 球。优先释放和消除更容易通关，前瞻从 80.90% 降至 74.25%。R10 火烈鸟也从 42 步增至 56 步。若试玩感觉过长，建议优先减少不影响轮廓的内部面积，重新求解后再测，不增大球容量。','',
 '- R08 小丑鱼的前瞻从 24.95% 降至 22.90%，重点体验开局的双槽预留。R09 水豚的 V1 从 42 降至 22，前瞻从 46.30% 升至 49.65%，而优先消除未取得胜局。请检查是否容易理解消除顺序，避免凭 V1 分数判定难度合格。','',
 '## 绑定、槽位压力与补救空间','',
 table(['版本','预设对 / 动态节点 / 实选对','入槽峰值','三槽 / 四槽步数','最长高压','有释放步骤','每步消除','每步可通关选择','唯一路口 / 可选路口','最长连续唯一','可行备选','未知分支','模拟胜局不同列序列'],combined.map(s=>[key(s),[s.staticPairs,s.milestones,s.pairs].join('/'),s.peak,s.metrics.threeSteps+' / '+s.metrics.fourSteps,s.metrics.highRun,s.freeSlotSteps,nf(s.pixelsPerStep),nf(s.metrics.choices),s.uniqueCount+' / '+s.metrics.choiceNodes,s.metrics.longestUnique,s.alternativeWins,s.metrics.unknown,s.distinct])),'',
 '三槽、四槽和高压均按所列证明每步吸附稳定后的占用统计，高压取四槽。入槽峰值包含提交球后、释放前的瞬间占用。有释放步骤至少有一颗球退场。可行备选指证明分支上已另证可通关的动作，可追溯至分支文件的后继序列。未知分支不计作失败。预设对数与证明实选对数可能不同，只有首次进入相邻列首排和次排斜向位置才会激活。已激活双球在两列头部同时选取并要求两个空槽。','',
 'R02 原预设球 ID 为 6–7、33–34，R08 为 16–17、31–32。两关的原正式证明均未激活绑定，但在各自 8,000 局其他策略路径中分别实际双选 1,560 次和 93 次。重制后各只预设 1 对，开局即可见且符合斜向要求。R02 第 19 步双选 7–20，R08 第 2 步双选 5–21。重制模拟分别双选 7,453 次和 7,994 次。总配置对数下降，但玩家实际遇到绑定的频率上升，建议单独验证这种变化是否可接受。','',
 '统计文件的 high 字段随原档案保留供对照，实际四槽高压比例取各自 highRatio。配置对数从原始队列统计，证明实选取 pairs，各策略实选总次数取 policies 中的 totals.pairs。','',
 '## 取样与复现','',
 '原、重制按同一关号配对使用同一组种子，以便比较。每版两组 × 十关 × 四种策略 × 每策略 1,000 局。每版内 80,000 个种子互不重复。候选筛选用另一组种子，排除在交付计数外。逐关胜率只对应最终选定队列，不能据此推断实际玩家表现。','',
 '采用现有编辑器同源 generate 计算各色容量，按颜色合并零碎球并保留底部暴露的供给顺序，再筛选四列排列和实选斜向配对。前期优先保护可释放球。重制均采用预设绑定，R10 原动态节点改为可验证的预设配对。候选比较只用于选队列，未改共享规则、V1 或 V2 的评分公式。V1 来源为 analyzeLevel 的实际证明路径，V2 分组调用 measureEvidence 与 scoreV2。','',
 '每局前三策略调用 simulateTrial，三步前瞻调用 simulateLookahead。为获得逐局记录，在内存副本加入被动观察，增大本地缓存。R06 B 组、R10 两组三步前瞻复用原项目竖版右侧透明列投影，前 16 局与原接口核对，所有抽取的操作序列逐局以原生矩阵回放并核对胜负总数。','',
 '[160 行分组统计 CSV](simulation.csv) 记录种子、胜局、平均步数、剩余像素、占用率、绑定与失败类型。占用率为逐步稳定占用之和除以总步数再除以 5。失败按终局分为五槽占满、四槽且没有合法操作、其他无合法操作。old 和 new 下 A、B 两组 JSON 存放统计、证据和日志 SHA-256。对应 json.gz 解压后逐局包含种子、从 0 起的列序列、步数、剩余、累计占用、绑定与终局。','',
 '从研发工程根目录执行，建议在副本中重跑以保留原始计时。','',
 '~~~','node samples/v1210/analysis/originals.mjs','node samples/v1210/analysis/verify.mjs old '+ids.join(' '),...commands,'node samples/v1210/analysis/verify.mjs new '+ids.join(' '),'node samples/v1210/analysis/report.mjs','~~~','','## 十关证明索引','',...details];
writeFileSync(out+'REPORT.md',report.join('\n'));
writeFileSync(out+'simulation.csv','\ufeff'+[headers,...rows].map(row=>row.join(',')).join('\r\n')+'\r\n');
console.log(combined.map(s=>[key(s),s.score,s.policies.map(p=>p.winRate),s.distinct]),rows.length,seen.new.size,seen.old.size);
