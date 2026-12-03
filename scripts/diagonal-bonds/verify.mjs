import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {canonical,context} from '../../packages/analysis/index.mjs';
import {exportPackage,verifyProof} from '../../packages/operations/model.mjs';
import {assertLevel} from '../../packages/visible-bonds/protocol.mjs';
import {diagonal,opening} from './rearrange.mjs';
import {readVisibleEntries,readDiagonalEntries,stem,releaseDigest} from './release-entries.mjs';
import {diagonalPlayerFiles} from './content.mjs';
import {levelPath,manifestPath,pointerPath} from '../../packages/offline-content/layout.mjs';
import {inspectPairs} from '../visible-bonds/rearrange.mjs';
import {read,write} from '../v0251/common.mjs';

import {activationTrace} from '../visible-bonds/activation-trace.mjs';

const before=await readVisibleEntries(),after=await readDiagonalEntries();
const output='docs/v0262.1/diagonal/';
const files=await diagonalPlayerFiles(),pointer=JSON.parse(files.get(pointerPath));
const {manifest}=JSON.parse(files.get(manifestPath(pointer.releaseId)));
assert.equal(pointer.sha256,releaseDigest(manifest));
const rows=[];
const pairKey=p=>[p.a.id,p.b.id].sort((a,b)=>a-b).join('/');
for(const [i,entry] of after.entries()){
  const old=before[i],n=i+1;
  assertLevel(entry.level);await verifyProof(old);await verifyProof(entry);
  assert.equal(entry.levelId,old.levelId);assert.equal(entry.animalId,old.animalId);assert.equal(entry.sortOrder,old.sortOrder);
  assert.equal(entry.proof.fingerprint,releaseDigest(entry.level));
  const comparable=level=>({...level,queue:level.queue.flat().sort((a,b)=>a.id-b.id),rules:Object.fromEntries(Object.entries(level.rules).filter(([k])=>k!=='bondPolicy'))});
  assert.equal(canonical(comparable(old.level)),canonical(comparable(entry.level)));
  const a=inspectPairs(old.level.queue),b=inspectPairs(entry.level.queue);
  assert.deepEqual(a.map(pairKey).sort(),b.map(pairKey).sort());assert.ok(b.every(diagonal));
  const unrelated=q=>q.map(c=>c.filter(ball=>ball.bond===undefined).map(ball=>ball.id));
  assert.deepEqual(unrelated(old.level.queue),unrelated(entry.level.queue));
  if(i<3)assert.equal(entry.proof.fingerprint,old.proof.fingerprint);
  else assert.equal(entry.level.rules.bondPolicy,'visible-diagonal-v1');
  const counts=Array(6).fill(0),capacities=Array(6).fill(0);
  for(const c of entry.level.board.cells)if(c>=0)counts[c]++;
  for(const ball of entry.level.queue.flat())capacities[ball.c]+=ball.n;
  assert.deepEqual(counts,capacities);
  const webLevel=JSON.parse(files.get(levelPath(manifest.levels[i].sha256)));
  assert.deepEqual(webLevel,entry.level);assert.equal(manifest.levels[i].animalId,entry.animalId);
  const review=read('reports/v0262.1/diagonal/difficulty/'+stem(n)+'.json');
  assert.equal(review.before.fingerprint,old.proof.fingerprint);assert.equal(review.after.fingerprint,entry.proof.fingerprint);
  assert.equal(review.before.seed,review.after.seed);
  const newTrace=activationTrace(entry.level,entry.proof.path,(a,b)=>opening({a,b}));
  const ctx=context(entry.level),solveBudget=25000;
  const solved=ctx.rules.solveLevel(ctx.initial,{budget:solveBudget,total:ctx.total,capacity:5});
  assert.ok(solved.verified&&solved.status==='solved');
  assert.ok(ctx.rules.validateSolution(ctx.initial,solved.path,{total:ctx.total,capacity:5}).valid);
  rows.push({order:n,levelId:entry.levelId,animalId:entry.animalId,name:entry.name,
    oldFingerprint:old.proof.fingerprint,newFingerprint:entry.proof.fingerprint,previousVersion:old.version,version:entry.version,
    previousQueue:old.level.queue.map(c=>c.map(b=>b.id)),queue:entry.level.queue.map(c=>c.map(b=>b.id)),
    originalPairs:a,pairs:b,oldProof:old.proof,newProof:entry.proof,trace:newTrace,
    independentSolve:{status:solved.status,budget:solveBudget,path:solved.path,visits:solved.visits,probeVisits:solved.probeVisits,verified:true},
    before:review.before,after:review.after,protocol:true,conserved:counts,unchangedBoardAndBallProperties:true,webContentMatch:true});
}
const pkg=read('public/visible-bonds/release.json');
pkg.payload.entries=after;const release=await exportPackage(pkg.payload);
write('public/diagonal-bonds/release.json',release);
const more=rows.filter(r=>r.after.v2.value>r.before.v2.value).map(r=>r.order);
const weaker=rows.filter(r=>r.after.policyResults.some((p,i)=>p.wins<r.before.policyResults[i].wins)).map(r=>r.order);
const beforePairs=rows.flatMap(r=>r.originalPairs),afterPairs=rows.flatMap(r=>r.pairs);
const mean=(values)=>values.reduce((s,v)=>s+v,0)/values.length;
const differences=rows.map(r=>({order:r.order,v2:r.after.v2.value-r.before.v2.value,
  percentagePoints:r.after.policyResults.map((p,i)=>p.wins-r.before.policyResults[i].wins)}));
const changedRates=differences.filter(r=>r.percentagePoints.some(v=>v<0));
const scores=rows.map(r=>r.after.v2.value-r.before.v2.value);
const totals={beforeMeanV2:mean(rows.map(r=>r.before.v2.value)),afterMeanV2:mean(rows.map(r=>r.after.v2.value)),
  firstTenBeforeMeanV2:mean(rows.slice(0,10).map(r=>r.before.v2.value)),firstTenAfterMeanV2:mean(rows.slice(0,10).map(r=>r.after.v2.value)),
  maximumScoreIncrease:Math.max(...scores),maximumScoreDecrease:Math.min(...scores),
  largestRateDecreasePoints:Math.min(...changedRates.flatMap(r=>r.percentagePoints)),previouslyNonDiagonal:beforePairs.filter(p=>!diagonal(p)).length,affectedLayouts:rows.filter(r=>r.originalPairs.some(p=>!diagonal(p))).length,invalidNewPresets:afterPairs.filter(p=>!diagonal(p)).length,initiallyEligible:afterPairs.filter(opening).length,
  horizontalAfterActivation:rows.reduce((s,r)=>s+r.trace.horizontalAfterActivation.length,0),levels:rows.length,proofsVerified:rows.length,independentlySolved:rows.length,staticPairs:afterPairs.length,
  previouslyDistant:beforePairs.filter(p=>p.distance>3).length,previouslyOutsideWindow:beforePairs.filter(p=>!p.visible).length,
  previousMaximumDistance:Math.max(...beforePairs.map(p=>p.distance)),maximumPresetDistance:Math.max(...afterPairs.map(p=>p.distance)),
  pendingAtStart:afterPairs.filter(p=>!opening(p)).length,
  staticActivatedAlongProof:rows.reduce((s,r)=>s+r.trace.staticActivated,0),staticCanceledAlongProof:rows.reduce((s,r)=>s+r.trace.pendingCanceled.length,0),
  dynamicActivatedAlongProof:rows.reduce((s,r)=>s+r.trace.dynamicActivated,0),
  scoresIncreased:more,anyEstimatedPolicyRateDecreased:weaker,
  measuredTrials:rows.reduce((sum,r)=>sum+r.after.policyResults.reduce((a,p)=>a+p.runs,0)*(r.oldFingerprint===r.newFingerprint?1:2),0)};
const invalidOriginal=[];
for(const row of rows){
  const corrected=new Map(row.pairs.map(p=>[pairKey(p),p]));
  for(const pair of row.originalPairs.filter(p=>!diagonal(p))){
    const endpoint=p=>({id:p.id,row:p.row+1,column:p.column+1});
    const geometry=p=>({rowDifference:Math.abs(p.a.row-p.b.row),columnDifference:Math.abs(p.a.column-p.b.column)});
    const repaired=corrected.get(pairKey(pair));
    invalidOriginal.push({order:row.order,levelId:row.levelId,animalId:row.animalId,ids:[pair.a.id,pair.b.id],
      previous:{...geometry(pair),balls:[endpoint(pair.a),endpoint(pair.b)]},
      revised:{...geometry(repaired),balls:[endpoint(repaired.a),endpoint(repaired.b)]}});
  }
}
assert.equal(invalidOriginal.length,totals.previouslyNonDiagonal);
write(output+'corrected-pairs.json',{coordinates:'1-based, rows from queue head, columns from left',levels:totals.affectedLayouts,
  originalFailures:invalidOriginal.length,remainingFailures:totals.invalidNewPresets,pairs:invalidOriginal});
write(output+'levels-and-difficulty.json',{policy:'visible-diagonal-v1',coordinates:'zero-based row, column',totals,rows});
const percent=x=>(x*100).toFixed(0)+'%';
const rates=state=>state.policyResults.map(p=>percent(p.winRate)).join(' / ');
const lines=['# 正式百关绑定及难度复核','',
  '正式小游戏、离线网页玩家包与研发首页采用同一组已校验关卡。第 001–003 关沿用已确认的 V0.25.1 队列及指纹。第 004–100 关按新规则启用静态预设。原始数据仍保存在此前版本目录。','',
  '## 绑定与可解性','',
  '原有 '+totals.staticPairs+' 对预设中，'+totals.previouslyNonDiagonal+' 对分布在 '+totals.affectedLayouts+' 关，初始布局不满足相邻列、相差一行。修复后所有预设都满足该几何条件。每对异常的关卡、双方球 ID 和修改前后行列见 [异常绑定清单](./corrected-pairs.json)，该清单使用从 1 起算的行列。开局直接激活 '+totals.initiallyEligible+' 对，另外 '+totals.pendingAtStart+' 对必须等双方来到第一、第二行才可激活。已激活后自然补位成横向的有 '+totals.horizontalAfterActivation+' 对（按证明路径逐对去重）。','',
  '100 个正式关卡的原证明和新证明均由共享规则重新验证。对新证明另逐步回放，每次初始激活独立检查第一、二行、相邻列和两个可见端点。每步检查双方位置、双向引用、两球联合选取及原像素逐色容量。新证明共激活 '+totals.staticActivatedAlongProof+' 对静态绑定与 '+totals.dynamicActivatedAlongProof+' 对动态绑定，'+totals.staticCanceledAlongProof+' 对静态预设因一端先被选择而取消。所有动物 ID、关卡 ID、像素、调色板、球属性、预设伙伴和动态阈值均逐关比对一致。','',
  '## 难度','',
  '另从每关开局以 25,000 个搜索节点为上限重新求解。100/100 关均找到合法解，独立搜索结果和路径保存在逐关 JSON 的 independentSolve 字段。','',
  '采用原 V1 与 V2 公式、相同分支预算及关卡专属种子。每个关卡版本对随机、优先释放槽位、优先消除像素及三步前瞻各运行 100 局。前三关完全相同，复用同次运行的数据，共实际执行 '+totals.measuredTrials+' 局。表内胜率按上述顺序排列，均为固定种子策略样本。详细报告保留评分区间、覆盖率及搜索配置。','',
  'V2 分数上升的关卡为 '+(more.map(stem).join('、')||'无')+'。至少一项实测策略胜率低于原样本的关卡为 '+(weaker.map(stem).join('、')||'无')+'。这些差异需结合抽样误差及玩家试玩判断。','',
  '100 关平均 V2 由 '+totals.beforeMeanV2.toFixed(2)+' 变为 '+totals.afterMeanV2.toFixed(2)+'，前十关平均由 '+totals.firstTenBeforeMeanV2.toFixed(2)+' 变为 '+totals.firstTenAfterMeanV2.toFixed(2)+'。逐关最高上升 '+totals.maximumScoreIncrease+' 分，最大下降 '+(-totals.maximumScoreDecrease)+' 分。单关单策略最大观测下降 '+(-totals.largestRateDecreasePoints)+' 个百分点。统计基于每种策略 100 局，不能直接用于推断真实玩家胜率。','',
  '| 关卡 | 动物 | 原 V1 → 新 | 原 V2 → 新 | 新 V2 覆盖率 | 原模拟胜率 | 新模拟胜率 |',
  '|---|---|---:|---:|---:|---|---|'];
for(const r of rows)lines.push('| '+stem(r.order)+' | '+r.name+' | '+r.before.v1.value+' → '+r.after.v1.value+' | '+r.before.v2.value+' → '+r.after.v2.value+' | '+percent(r.after.v2.coverage)+' | '+rates(r.before)+' | '+rates(r.after)+' |');
mkdirSync(output,{recursive:true});writeFileSync(output+'关卡及难度复核.md',lines.join('\n')+'\n');
console.log(JSON.stringify(totals));
