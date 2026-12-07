import assert from 'node:assert/strict';
import {existsSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {accepted,catalog,entryPath,newAnimals,proofPath,read,reports,reference,write} from './stage2-levels-common.mjs';
const roster=read(catalog+'/roster.json').animals;
const rows=newAnimals().map(a=>read(proofPath(a.animalId))).sort((a,b)=>a.order-b.order);
const frozen=accepted.map(s=>({...reference(s.target),version:s.versions.after.B.levelVersion}));
const pct=n=>(100*n).toFixed(1)+'%';
const table=(headers,lines)=>['| '+headers.join(' | ')+' |','|'+headers.map(()=>'---').join('|')+'|',
  ...lines.map(l=>'| '+l.join(' | ')+' |')].join('\n');
const design=new Map(),curve=[];
for(const a of roster.slice().sort((l,r)=>l.order-r.order)){
  const ref=reference(a.target),archived=a.sample,s=rows.find(row=>row.animalId===a.animalId);
  if(!archived)assert.equal(s.fingerprint,read(entryPath(a.animalId)).proof.fingerprint);
  const score=archived?ref.score:s.originalScoreV1.value;
  curve.push({order:a.order,animalId:a.animalId,name:a.name,sample:archived,tier:a.target,scoreV1:score,
    scoreV2:archived?ref.scoreV2:s.groups.B.scoreV2.value,releaseRate:archived?ref.release:s.groups.B.policies[1].winRate,
    lookaheadRate:archived?ref.lookahead:s.groups.B.policies[3].winRate});
  if(!a.sample)design.set(a.target,1+(design.get(a.target)??0));
}
assert.deepEqual([...design].sort(),[[50,3],[55,5],[60,6],[65,4],[70,2]]);
assert.deepEqual(curve.map(s=>s.tier),[50,55,55,60,65,50,55,60,60,70,50,55,60,65,65,50,55,60,65,70,55,60,60,65,70]);
const groups=n=>rows.map(r=>r.groups[n]);
const completedGames=[...groups('A'),...groups('B')].flatMap(g=>g.policies).reduce((s,p)=>s+p.runs,0);
assert.equal(completedGames,160000);
for(const r of rows){
  assert.equal(r.simulationInput,'frozen-native-grid');
  assert.notEqual(r.groups.A.seed,r.groups.B.seed);
  for(const group of Object.values(r.groups))assert(group.policies.length===4&&group.policies.every(p=>p.runs===1000));
  assert.equal(r.proof.usesTools,false);assert.equal(r.proof.capacity,5);
}
const closeScore=rows.filter(r=>Math.abs(r.originalScoreV1.value-r.target)<=3).length;
const training=rows.map(r=>{
  const base=join(reports,'search',r.animalId),records=['-training','-additional-training','-pressure-training']
    .map(s=>base+s+'.json').filter(existsSync).map(read);
  const all=records.flatMap(record=>record.finalists.map(f=>f.measured));
  const highest=all.sort((a,b)=>b.score-a.score)[0],final=read(base+'.json').matched;
  return {order:r.order,animalId:r.animalId,constructed:records.reduce((n,x)=>n+x.stats.iterations,0),
    testedTwoPairs:records.reduce((n,x)=>n+x.stats.pairedProofs,0),scored:all.length,highest,final};
});
const out={completedGames,groups:{A:'Generation, selection and 1,000-run characterization',B:'Independent after candidate lock'},frozenReferences:frozen,
  newTiers:Object.fromEntries(design),closeScore,curve,rows,training};
write(join(reports,'summary.json'),out);
writeFileSync(join(reports,'difficulty-curve.csv'),'order,animalId,name,acceptedSample,experienceTarget,actualV1,actualV2,releaseRate,threeStepRate\n'+
  curve.map(r=>[r.order,r.animalId,r.name,r.sample,r.tier,r.scoreV1,r.scoreV2,r.releaseRate,r.lookaheadRate].join(',')).join('\n')+'\n');
const cells=rows.map(r=>{
  const b=r.groups.B.policies;
  return [r.order,r.name,r.target,r.originalScoreV1.value,r.groups.B.scoreV2.value,r.reference.score,pct(b[0].winRate),pct(b[1].winRate),pct(b[2].winRate),pct(b[3].winRate),pct(r.metrics.coverage)];
});
const pathRows=rows.map(r=>[r.order,r.metrics.steps,r.metrics.choiceNodes,r.metrics.uniqueCount,pct(r.metrics.uniqueRatio),
  r.metrics.choices.toFixed(2),r.metrics.threeSteps+' / '+pct(r.threeRatio),r.metrics.fourSteps+' / '+pct(r.fourRatio),
  r.metrics.highRun,r.metrics.longestUnique,r.bonds.activations.length+' / '+r.metrics.pairedSteps]);
const refs=table(['档位','已验收样例','V1','V2','随机 / 释放 / 消除 / 三步','唯一正确 / 可选择节点','平均可通关选择',
  '三槽 / 四槽步数占比','连续四槽峰值','绑定触发','通关操作'],frozen.map(f=>[f.target,f.name,f.score,f.scoreV2,
  [f.random,f.release,f.remove,f.lookahead].map(pct).join(' / '),f.uniqueCount+' / '+f.choicesCount+' ('+pct(f.uniqueRatio)+')',
  f.choices.toFixed(2),pct(f.threeRatio)+' / '+pct(f.fourRatio),f.highRun,f.pairs,f.steps]));
const bands=rows.map(r=>{
  const m=r.metrics,p=r.groups.B.policies,t=r.reference;
  return [r.order,r.name,r.originalScoreV1.value-r.target,((p[1].winRate-t.release)*100).toFixed(1),((p[3].winRate-t.lookahead)*100).toFixed(1),
    ((m.uniqueRatio-t.uniqueRatio)*100).toFixed(1),((r.fourRatio-t.fourRatio)*100).toFixed(1),(m.choices-t.choices).toFixed(2)];
});
const playReview=rows.map(r=>{
  const t=r.reference,p=r.groups.B.policies,d=[];
  if(Math.abs(r.originalScoreV1.value-t.score)>=6)d.push('同档样例 V1 '+t.score+'，本关 '+r.originalScoreV1.value);
  for(const [name,actual,ref,limit] of [['释放槽位胜率',p[1].winRate,t.release,.05],['三步前瞻胜率',p[3].winRate,t.lookahead,.12],
      ['四槽步数占比',r.fourRatio,t.fourRatio,.10],['唯一正确节点占比',r.metrics.uniqueRatio,t.uniqueRatio,.14]]){
    const rarePolicy=name==='释放槽位胜率' && ref<=.05 && Math.abs(actual-ref)>=.008 &&
      (actual<ref*.5 || actual>ref*2);
    if(Math.abs(actual-ref)>=limit || rarePolicy)d.push(name+'：样例 '+pct(ref)+'，本关 '+pct(actual));
  }
  return d.length?' - '+r.order+' '+r.name+'。'+d.join('。')+'。':null;
}).filter(Boolean);
function spread(values,format){
  const v=values.slice().sort((a,b)=>a-b),mid=Math.floor(v.length/2);
  const median=v.length%2?v[mid]:(v[mid-1]+v[mid])/2;
  return [v[0],median,v.at(-1)].map(format).join(' / ');
}
const tierRows=frozen.map(ref=>{
  const group=rows.filter(r=>r.target===ref.target);
  const v1=group.map(r=>r.originalScoreV1.value),win=i=>group.map(r=>r.groups.B.policies[i].winRate);
  return [ref.target,group.length,spread(v1,s=>Number(s.toFixed(1))),spread(win(1),pct),spread(win(3),pct),
    spread(group.map(r=>r.fourRatio),pct),spread(group.map(r=>r.metrics.uniqueRatio),pct),
    spread(group.map(r=>r.metrics.choices),s=>s.toFixed(2))];
});
const lines=['# 动物园 25 关难度复核','',
  '五个已验收样例是体验参照。它们的原始 V1 实测分数为 40、42、45、47、50，对应策划已确认的 50、55、60、65、70 五档。研发沿用原评分器，单列档位目标与实际分值。新增关卡中，V1 落在档位目标 ±3 分内的有 '+closeScore+' / 20 关。','',
  '每关每种策略、每组种子独立运行 1,000 局。共 20 × 4 × 2 × 1,000 = 160,000 局。A 组用于首次搜索及候选比较，B 组在锁定五槽无道具证明指纹后执行。候选阶段的额外抽样不计入总数。','',
  '## 策划认可的五个样例','',refs,'',
  '## 每档新增关卡的分布','',
  '各格顺序为最小值 / 中位数 / 最大值。策略列仅使用冻结关卡的独立 B 组，压力与选择列使用原生关卡证明。每档有 2 至 6 个新关，实际体验差异可结合上表同档样例逐项判断。','',
  table(['档位','新增','V1实分','释放胜率','三步胜率','四槽步数占比','唯一正确节点占比','平均可通关选择'],tierRows),'',
  '## 25 关的正式顺序','',
  '![25 关体验档位、V1 实测及两种策略胜率](difficulty-curve.png)','',
  '## 新增 20 关的独立复核','',table(['编号','动物','体验档位','实测 V1','实测 V2','样例 V1','随机','释放槽位','消除像素','三步前瞻','V1分支覆盖'],cells),'',
  '## 相对对应样例的偏差','',
  '分数列比较本关实测 V1 与策划档位，策略及压力列比较本关与对应试玩样例的实测值，单位为百分点。正的胜率差表示该策略更易通关。补救空间需同时看平均可通关选择、唯一节点占比与连续高压长度。','',
  table(['编号','动物','距档位目标 / 分','释放胜率差','三步胜率差','唯一选择占比差','四槽步数占比差','平均可通关选择差'],bands),'',
  '## 建议重点试玩的差异','',
  '以下具名列出与同档已验收样例差异较大的指标，便于安排实机复测。关注线为 V1 相差至少 6 分、释放策略相差 5 个百分点、三步策略相差 12 个百分点、四槽占比相差 10 个百分点或唯一选择占比相差 14 个百分点。对样例释放胜率不超过 5% 的关卡，还列出相差至少 0.8 个百分点且倍率超出 0.5–2 的情况。这些关注线仅供阅读测量值。','',
  ...(playReview.length?playReview:['没有指标越过上述关注线。']),'',
  '## 候选取舍','',
  '各次筛选均保留完整评分的入围队列。下表以这些候选中曾观察到的最高 V1 作对照，所列最高分不能解释为数学上界。全套目标以真实试玩样例为准。入选阶段还比较可通关选择、连续高压及策略胜率。最高分候选使用短训练采样，胜率只供选样参考。','',
  table(['编号','生成尝试','双绑成对通关候选','评分入围数','入围最高 V1','其训练释放 / 三步胜率','最终 V1','入选训练释放 / 三步胜率'],training.map((t,i)=>[t.order,t.constructed,t.testedTwoPairs,t.scored,t.highest.score,
    pct(t.highest.release)+' / '+pct(t.highest.lookahead),rows[i].originalScoreV1.value,pct(t.final.release)+' / '+pct(t.final.lookahead)])),'',
  '## 五槽无道具证明路径','',
  table(['编号','操作步数','可选节点','唯一正确节点','唯一节点占比','平均已证可通关选择','恰三槽 步 / 比例','恰四槽 步 / 比例','最长连续四槽','最长连续唯一','绑定激活 / 成对选取'],pathRows),'',
  '各关同时附有独立求解搜索结果与完整签名通关路径。唯一节点的分母为存在至少两种合法选择的节点，平均可通关选择及稳定槽位比例的分母为通关操作步数。覆盖率只描述这条证明上的合法下一步。所有新增样例采用两对静态绑定，与已验收样例一致；原引擎按可见斜对角条件激活。','',
  '## 结果文件','',
  '- [完整结构化结果及两组种子](summary.json)','- [25 关绘图数据](difficulty-curve.csv)','- [逐关证明、绑定激活坐标及存续状态](profiles/)','- [四批复核记录](batches/)','- [候选搜索与锁定记录](search/)','- [两组原始模拟结果及 V2 分支证据](groups/)','',
  '附带脚本可按批次和关卡 ID 重跑。随机策略观察到的零胜局仅说明本次有限抽样的结果。实际玩家难度需结合真机试玩。',''];
writeFileSync(join(reports,'README.md'),lines.join('\n'));
console.log(completedGames,'games; within numeric band:',closeScore+'/20');
