import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const dir='docs/v0300-stage1/difficulty-v2/metrics';
const plans=[['001',50,[50,60],[.15,.25]],['011',55,[60,70],[.05,.15]],
  ['021',60,[70,80],[.01,.05]],['023',65,[70,80],[.01,.05]],['025',70,[75,85],[.01,.03]]];
const read=(phase,id,part)=>JSON.parse(readFileSync(join(dir,phase,id+'-'+part+'.json'),'utf8'));
const fmt=n=>n===null?'未定级':Number(n.toFixed(2)).toString();
const pct=n=>(n*100).toFixed(1)+'%';
const report={baseline:'6766243',strategies:['random','release-slots','remove-pixels','lookahead'],depth:3,
  seedGroups:{A:{base:30071001,role:'搜索种子组'},B:{base:0x30bb5200,role:'独立复核种子组'}},
  runsPerCell:1000,completedTrials:0,measuredSeconds:0,samples:[]};
for(const [id,target,numberedScoreBand,rateBand] of plans){
  const row={id,target,numberedScoreBand,rateBand,versions:{}};
  for(const phase of ['before','after']){
    const p=read(phase,id,'path');row.name=p.name;row.versions[phase]={};
    for(const group of ['A','B']){
      const s=read(phase,id,'strategy-'+group),v=read(phase,id,'evidence-'+group);
      assert.equal(s.fingerprint,p.fingerprint);assert.equal(v.fingerprint,p.fingerprint);
      assert.equal(s.seed,v.seed);
      const policies=[...s.policies,v.evidence.lookahead];
      assert.deepEqual(policies.map(p=>p.strategy),report.strategies);
      assert(policies.every(p=>p.runs===1000&&p.wins>=0&&p.wins<=p.runs));
      const keyGroup=report.seedGroups[group],seed=(keyGroup.base+(100+Number(id))*65537)>>>0;assert.equal(seed,s.seed);
      const decisions=v.evidence.decisions,steps=p.decisionCount;
      assert.equal(decisions.unknown+decisions.proofResolved,p.branches.unknownOperations,'Stale branch classifications in '+id);
      const candidateAvg=(decisions.operations-decisions.wrong-decisions.unknown)/steps;
      const scoreV1=p.scoreV1.value,releaseRate=policies[1].winRate,scoreV2=v.scoreV2.value;
      const seconds=s.seconds+v.seconds;
      const observed={seed,levelVersion:p.levelVersion,fingerprint:p.fingerprint,scoreV1,scoreV2,
        v1Rating:p.scoreV1.rating,v2Rating:v.scoreV2.rating,v1Coverage:p.branches.coverage,v2Coverage:v.scoreV2.coverage,
        v1Range:p.scoreV1.range,v2Range:v.scoreV2.range,policySeconds:seconds,policies:policies.map(({strategy,wins,runs,winRate,meanSteps})=>({strategy,wins,runs,winRate,meanSteps})),
        proofSteps:steps,choiceNodes:decisions.choiceNodes,uniqueCorrectNodes:decisions.uniqueCorrect,
        longestConsecutiveUnique:p.longestUniqueRun,meanProvedWinningChoices:candidateAvg,
        meanPossibleWinningChoices:candidateAvg+decisions.unknown/steps,unknownBranches:decisions.unknown,
        stableSlotsExactly3:p.stableSlotHistogram[3],stableSlotsExactly4:p.stableSlotHistogram[4],
        stableSlotsAtLeast3:p.stableSlotHistogram.slice(3).reduce((a,b)=>a+b),stableSlotsAtLeast4:p.pressure.highPressureSteps,
        longestHighRun:p.pressure.longestHighPressureRun,staticTriggers:p.bondActivations.filter(a=>a.kind==='static').length,
        dynamicTriggers:p.dynamicEngineActivations,boundSelections:p.boundSelections.length,proof:p.proof,
        sampleScoreDifference:scoreV1===null?null:scoreV1-target,sampleScoreExact:scoreV1===target,
        indexedScoreWithinBand:scoreV1!==null&&scoreV1>=numberedScoreBand[0]&&scoreV1<=numberedScoreBand[1],
        indexedRateWithinBand:releaseRate>=rateBand[0]&&releaseRate<=rateBand[1]};
      row.versions[phase][group]=observed;
      report.completedTrials+=policies.reduce((n,policy)=>n+policy.runs,0);report.measuredSeconds+=seconds;
    }
    assert.notEqual(row.versions[phase].A.seed,row.versions[phase].B.seed);
  }
  report.samples.push(row);
}
assert.equal(report.completedTrials,80000);
const table=(headers,rows)=>['| '+headers.join(' | ')+' |','|'+headers.map(()=>'---').join('|')+'|',...rows.map(row=>'| '+row.join(' | ')+' |')].join('\n');
const policyTable=group=>table(['预留编号','动物','版本','随机','释放槽位','消除像素','三步前瞻','关卡种子'],report.samples.flatMap(row=>['before','after'].map(phase=>{
  const s=row.versions[phase][group];return [Number(row.id)+100,row.name,phase==='before'?'原':'新',...s.policies.map(p=>p.wins+' / '+p.runs),s.seed];
})));
const scoreTable=table(['预留编号','动物','样例 V1 目标','V1 原 → 新','V2 原 → 新','新 V1 分支覆盖','按预留编号的释放槽位目标','独立释放槽位胜率','目标差（分）'],report.samples.map(r=>{
 const a=r.versions.before.B,b=r.versions.after.B;
 return [100+Number(r.id),r.name,r.target,fmt(a.scoreV1)+' → '+fmt(b.scoreV1),fmt(a.scoreV2)+' → '+fmt(b.scoreV2),
 pct(b.v1Coverage),r.rateBand.map(pct).join('–'),pct(b.policies[1].winRate),fmt(b.sampleScoreDifference)];
}));
const pathTable=table(['预留编号','版本','通关操作','可选节点','已证唯一正确','最长连续唯一','平均已证可通关选择','未定分支','三槽','四槽','最长连续四槽及以上','静态／动态激活','成对选取'],report.samples.flatMap(r=>['before','after'].map(phase=>{
 const b=r.versions[phase].B;
 return [100+Number(r.id),phase==='before'?'原':'新',b.proofSteps,b.choiceNodes,b.uniqueCorrectNodes,b.longestConsecutiveUnique,
 fmt(b.meanProvedWinningChoices),b.unknownBranches,b.stableSlotsExactly3,b.stableSlotsExactly4,b.longestHighRun,b.staticTriggers+' / '+b.dynamicTriggers,b.boundSelections];
})));
const finished=report.samples.map(r=>r.versions.after.B);
const ladder=finished.map(s=>s.scoreV1).join('、');
const passedScores=finished.filter(s=>s.sampleScoreExact).length;
const passedRates=finished.filter(s=>s.indexedRateWithinBand).length;
const foresight='B 组三步前瞻通关率依样例顺序为 '+finished.map(s=>pct(s.policies[3].winRate)).join('、')+'。其中象龟在 1,000 局随机合法策略下的胜局为 '+finished[4].policies[0].wins+' 局，在三步前瞻下为 '+finished[4].policies[3].wins+' 局。模拟说明不同策略的难度顺序有差异；观察到零胜仍然可以存在合法通关路径。';
const finding='五关独立复核的 V1 分别为 '+ladder+'。达到指定样例分值 '+passedScores+' / 5，达到预留编号对应的释放槽位策略区间 '+passedRates+' / 5。各关分差逐项列在下表。三步前瞻和释放槽位依据不同的决策规则，通关率应分别读取。';
const notes=['# 动物园五关难度对照','',
'基线取自提交 6766243。各关维持原生画布和六色像素。比较的单位是一个关卡版本在五槽无道具条件下的引擎局。每种策略在两个互相独立的种子组内各完成 1,000 局，修订前后总计 80,000 局。相同关卡在前后版本使用相同种子，便于对照。','',
'## 分值和目标','',finding,'',
'样例顺序采用 50、55、60、65、70 五个 V1 试制目标；每个预留编号的未来正式分数区间另存于 summary.json。V1 和 V2 由项目既有评分器直接计算。分支覆盖率描述证明路径各步骤的合法下一步，未覆盖整个可达状态空间。','',scoreTable,'',
'## B 组独立复核','',policyTable('B'),'',foresight,'',
'## A 组复核','',policyTable('A'),'',
'两组种子均按「组基种＋正式预留编号 × 65,537」生成。两种贪心策略与随机策略使用项目既有 simulatePolicies，三步前瞻使用 simulateLookahead，深度为 3。相同输入的引擎状态允许缓存。两组的基础种子与每组关卡种子可在 summary.json 中复查。表中列出胜局数及实际样本量。','',
'## 通关路径与压力','',
'表内三槽、四槽分别统计每次选择及吸附结算后恰占用三个和四个槽位的步数。最长高压区间取连续至少四槽的步数。平均可通关选择按全部证明路径步骤计算，已知通关证明用于确认对应操作。唯一正确节点要求有至少两种合法操作，且其中恰有一种可解、其余全部被证明失败。相同绑定球的两个发起方向作为一次绑定选择。','',pathTable,'',
'激活次数按证明路径统计。潜伏静态配置要等实际获准激活才计入。每一步的分支分类、激活球 ID、选择球 ID 及完整证明见 before/ 和 after/ 下的 path.json 后缀文件。得分置信区间、其余 V2 证据、仿真见证路径和随机种子保存在同目录对应 evidence 文件。种子模拟描述策略表现，实际玩家体验须由策划复核。',''];
writeFileSync(join(dir,'summary.json'),JSON.stringify(report,null,2)+'\n');
writeFileSync(join(dir,'README.md'),notes.join('\n'));
console.log('Audited',report.completedTrials,'completed games across',report.samples.length,'pairs of sample versions.');
