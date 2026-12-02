import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {canonical,context,replayPath} from '../../packages/analysis/index.mjs';
import {exportPackage,verifyProof} from '../../packages/operations/model.mjs';
import {assertLevel} from '../../packages/visible-bonds/protocol.mjs';
import {canActivatePositions} from '../../packages/visible-bonds/index.mjs';
import {readAcceptedEntries,readVisibleEntries,stem,releaseDigest,visiblePlayerFiles} from './content.mjs';
import {levelPath,manifestPath,pointerPath} from '../../packages/offline-content/layout.mjs';
import {inspectPairs} from './rearrange.mjs';
import {read,write} from '../v0251/common.mjs';

const before=await readAcceptedEntries(),after=await readVisibleEntries();
const output='docs/v0262.1/visibility/';
const files=await visiblePlayerFiles(),pointer=JSON.parse(files.get(pointerPath));
const {manifest}=JSON.parse(files.get(manifestPath(pointer.releaseId)));
assert.equal(pointer.sha256,releaseDigest(manifest));
const rows=[];
const pairKey=p=>[p.a.id,p.b.id].sort((a,b)=>a-b).join('/');
function activationTrace(level,path){
  const presets=new Set(inspectPairs(level.queue).map(pairKey));
  const active=new Set(),observedStatic=new Set(),canceled=new Set(),dynamic=new Set(),activations=[];
  let prior=new Map();
  const {frames}=replayPath(level,path);
  for(const frame of frames){
    const positions=new Map();
    frame.state.q.forEach((col,column)=>col.forEach((b,row)=>positions.set(b.id,{...b,column,row})));
    const next=new Set();
    for(const a of positions.values()){
      assert.ok(a.pendingBond===undefined||a.bond===undefined);
      const target=a.bond??a.pendingBond;
      if(target===undefined)continue;
      const b=positions.get(target);
      assert.ok(b&&a.id!==b.id&&a.column!==b.column);
      assert.equal(a.pendingBond!==undefined?b.pendingBond:b.bond,a.id);
      if(a.id>b.id)continue;
      const k=a.id+'/'+b.id;
      if(a.pendingBond!==undefined){
        assert.equal(canActivatePositions(a,b),false);
        continue;
      }
      next.add(k);
      if(active.has(k))continue;
      assert.ok(canActivatePositions(a,b),level.id+' unreachable activation at step '+frame.step);
      const isStatic=presets.has(k);
      if(isStatic)observedStatic.add(k);
      else{
        assert.equal(Math.min(a.row,b.row),0);assert.equal(Math.max(a.row,b.row),1);
        assert.equal(Math.abs(a.column-b.column),1);dynamic.add(k);
      }
      activations.push({step:frame.step,kind:isStatic?'static':'dynamic',ids:[a.id,b.id],positions:[[a.row,a.column],[b.row,b.column]]});
    }
    for(const [id,b] of prior){
      if(b.pendingBond===undefined||!positions.has(id)||positions.has(b.pendingBond))continue;
      assert.equal(positions.get(id).pendingBond,undefined);
      canceled.add([id,b.pendingBond].sort((a,b)=>a-b).join('/'));
    }
    for(const k of active){
      if(next.has(k))continue;
      const ids=k.split('/').map(Number);
      assert.ok(ids.every(id=>!positions.has(id)),'live pair separated at '+level.id+' step '+frame.step);
      assert.ok(ids.every(id=>frame.selected.some(b=>b.id===id)),'joint removal must match selection');
    }
    active.clear();next.forEach(k=>active.add(k));prior=positions;
  }
  assert.equal(frames.at(-1).status,'win');
  assert.equal(frames.at(-1).remainingPixels,0);
  assert.equal(observedStatic.size+canceled.size,presets.size);
  return {steps:frames.length-1,activations,pendingCanceled:[...canceled],staticActivated:observedStatic.size,dynamicActivated:dynamic.size};
}
for(const [i,entry] of after.entries()){
  const old=before[i],n=i+1;
  assertLevel(entry.level);await verifyProof(old);await verifyProof(entry);
  assert.equal(entry.levelId,old.levelId);assert.equal(entry.animalId,old.animalId);assert.equal(entry.sortOrder,old.sortOrder);
  assert.equal(entry.proof.fingerprint,releaseDigest(entry.level));
  const comparable=level=>({...level,queue:level.queue.flat().sort((a,b)=>a.id-b.id),rules:Object.fromEntries(Object.entries(level.rules).filter(([k])=>k!=='bondPolicy'))});
  assert.equal(canonical(comparable(old.level)),canonical(comparable(entry.level)));
  const a=inspectPairs(old.level.queue),b=inspectPairs(entry.level.queue);
  assert.deepEqual(a.map(pairKey).sort(),b.map(pairKey).sort());assert.ok(b.every(p=>p.distance<=3));
  if(i<3)assert.equal(entry.proof.fingerprint,old.proof.fingerprint);
  else assert.equal(entry.level.rules.bondPolicy,'visible-distance-3-v1');
  const counts=Array(6).fill(0),capacities=Array(6).fill(0);
  for(const c of entry.level.board.cells)if(c>=0)counts[c]++;
  for(const ball of entry.level.queue.flat())capacities[ball.c]+=ball.n;
  assert.deepEqual(counts,capacities);
  const webLevel=JSON.parse(files.get(levelPath(manifest.levels[i].sha256)));
  assert.deepEqual(webLevel,entry.level);assert.equal(manifest.levels[i].animalId,entry.animalId);
  const review=read('reports/v0262.1/visibility/difficulty/'+stem(n)+'.json');
  assert.equal(review.before.fingerprint,old.proof.fingerprint);assert.equal(review.after.fingerprint,entry.proof.fingerprint);
  assert.equal(review.before.seed,review.after.seed);
  const newTrace=activationTrace(entry.level,entry.proof.path);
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
const pkg=read('public/expert100-v2/release.json');
pkg.payload.entries=after;const release=await exportPackage(pkg.payload);
write('public/visible-bonds/release.json',release);
const more=rows.filter(r=>r.after.v2.value>r.before.v2.value).map(r=>r.order);
const weaker=rows.filter(r=>r.after.policyResults.some((p,i)=>p.wins<r.before.policyResults[i].wins)).map(r=>r.order);
const beforePairs=rows.flatMap(r=>r.originalPairs),afterPairs=rows.flatMap(r=>r.pairs);
const totals={levels:rows.length,proofsVerified:rows.length,independentlySolved:rows.length,staticPairs:afterPairs.length,
  previouslyDistant:beforePairs.filter(p=>p.distance>3).length,previouslyOutsideWindow:beforePairs.filter(p=>!p.visible).length,
  previousMaximumDistance:Math.max(...beforePairs.map(p=>p.distance)),maximumPresetDistance:Math.max(...afterPairs.map(p=>p.distance)),
  pendingAtStart:afterPairs.filter(p=>!p.visible).length,
  staticActivatedAlongProof:rows.reduce((s,r)=>s+r.trace.staticActivated,0),staticCanceledAlongProof:rows.reduce((s,r)=>s+r.trace.pendingCanceled.length,0),
  dynamicActivatedAlongProof:rows.reduce((s,r)=>s+r.trace.dynamicActivated,0),
  scoresIncreased:more,anyEstimatedPolicyRateDecreased:weaker,
  measuredTrials:rows.reduce((sum,r)=>sum+r.after.policyResults.reduce((a,p)=>a+p.runs,0)*(r.oldFingerprint===r.newFingerprint?1:2),0)};
write(output+'levels-and-difficulty.json',{policy:'visible-distance-3-v1',coordinates:'zero-based row, column',totals,rows});
const percent=x=>(x*100).toFixed(0)+'%';
const rates=state=>state.policyResults.map(p=>percent(p.winRate)).join(' / ');
const lines=['# 正式百关绑定及难度复核','',
  '正式小游戏、离线网页玩家包与研发首页采用同一组已校验关卡。第 001–003 关沿用已确认的 V0.25.1 队列及指纹。第 004–100 关按新规则启用静态预设。原始数据仍保存在此前版本目录。','',
  '## 绑定与可解性','',
  '原 200 对静态绑定中有 '+totals.previouslyDistant+' 对初始曼哈顿距离超过 3，'+totals.previouslyOutsideWindow+' 对在开局有一端或两端不可见。原最大距离为 '+totals.previousMaximumDistance+' 格。新队列最大预设距离为 '+totals.maximumPresetDistance+' 格。'+totals.pendingAtStart+' 对在开局等待满足可视条件。','',
  '100 个正式关卡的原证明和新证明均由共享规则重新验证。对新证明另逐步回放，每步检查双方位置、双向引用、两球联合选取及原像素逐色容量。新证明共激活 '+totals.staticActivatedAlongProof+' 对静态绑定与 '+totals.dynamicActivatedAlongProof+' 对动态绑定，'+totals.staticCanceledAlongProof+' 对静态预设因一端先被选择而取消。所有动物 ID、关卡 ID、像素、调色板、球属性、预设伙伴和动态阈值均逐关比对一致。','',
  '## 难度','',
  '另从每关开局以 25,000 个搜索节点为上限重新求解。100/100 关均找到合法解，独立搜索结果和路径保存在逐关 JSON 的 independentSolve 字段。','',
  '采用原 V1 与 V2 公式、相同分支预算及关卡专属种子。每个关卡版本对随机、优先释放槽位、优先消除像素及三步前瞻各运行 100 局。前三关完全相同，复用同次运行的数据，共实际执行 '+totals.measuredTrials+' 局。表内胜率按上述顺序排列，均为固定种子策略样本。详细报告保留评分区间、覆盖率及搜索配置。','',
  'V2 分数上升的关卡为 '+(more.map(stem).join('、')||'无')+'。至少一项实测策略胜率低于原样本的关卡为 '+(weaker.map(stem).join('、')||'无')+'。这些差异需结合抽样误差及玩家试玩判断。','',
  '| 关卡 | 动物 | 原 V1 → 新 | 原 V2 → 新 | 新 V2 覆盖率 | 原模拟胜率 | 新模拟胜率 |',
  '|---|---|---:|---:|---:|---|---|'];
for(const r of rows)lines.push('| '+stem(r.order)+' | '+r.name+' | '+r.before.v1.value+' → '+r.after.v1.value+' | '+r.before.v2.value+' → '+r.after.v2.value+' | '+percent(r.after.v2.coverage)+' | '+rates(r.before)+' | '+rates(r.after)+' |');
mkdirSync(output,{recursive:true});writeFileSync(output+'关卡及难度复核.md',lines.join('\n')+'\n');
console.log(JSON.stringify(totals));
