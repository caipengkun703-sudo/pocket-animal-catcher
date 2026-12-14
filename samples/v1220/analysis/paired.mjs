// Cross-batch checks. report.mjs and audit.mjs must run first.
import {parse,save,folder} from './common.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {replayPath} from '../../../packages/analysis/index.mjs';
import assert from 'node:assert/strict';
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const root=parse('analysis/REPORT'),seeds=new Set(),supplemental=[];
const trials=root.records.filter(r=>!r.frozen);
assert.equal(trials.length,115);
const checks=[];
for(let i=1;i<=5;i++){
 const b=parse('analysis/Batch0'+i),audit=parse('analysis/audit-'+i);
 assert.deepEqual(b.records,root.records.slice((i-1)*25,i*25));
 assert.equal(audit.nativeSourceSha256,sha('packages/difficulty-v2/metrics.mjs'));
 for(const r of audit.checked){
   const g=parse('data/'+r.side+'/'+r.id+'.stats').groups.find(g=>g.group===r.group);
   assert.equal(g.seed,r.seed);assert.equal(g.traceSha256,r.traceSha256);
   checks.push(r.matches);
 }
}
for(const row of trials){
 assert.deepEqual(row.old.seeds,row.new.seeds);
 for(const seed of row.new.seeds)for(let i=1;i<=1000;i++)for(let k=1;k<=4;k++){
   const key=(seed+Math.imul(i,2654435761)+(k===4?0:Math.imul(k,2246822519)))>>>0;
   assert(!seeds.has(key));seeds.add(key);
 }
 for(const side of ['old','new']){
   const data=row[side];
   if(!data.unknown)continue;
   const f=parse('analysis/'+side+'/'+row.id+'-followup');
   assert.equal(data.fingerprint,f.fingerprint);
   for(const w of f.witnesses){
     if(w.path){
       const level=parse('data/'+side+'/'+row.id);
       assert.equal(replayPath(level,w.path).frames.at(-1).status,'win');
     }
     supplemental.push({id:row.id,side,verdict:w.verdict,prefix:w.prefix,visits:w.visits});
   }
 }
}
assert.equal(seeds.size,920000);
assert.equal(checks.length,460);
const sum=a=>a.reduce((s,k)=>s+k,0);
const mean=a=>sum(a)/a.length;
const summary={levels:root.records.length,currentLevels:trials.length,uniqueSeeds:seeds.size,
   runsPerVersion:seeds.size,pairedRows:2*seeds.size,nativeRowsExcludedFromTotals:sum(checks),
   branchFollowup:supplemental};
for(const k of ['old','new']){
 const rows=trials.map(r=>r[k]),field=f=>rows.map(r=>r[f]);
 const result={};summary[k]=result;
 for(const f of ['pixels','balls','steps','pairs','peak','V1','V2','highRun','unique','pressure','solverMs','policySeconds']){
   const v=field(f).sort((a,b)=>a-b);
   result[f]={minimum:v[0],mean:mean(v),median:v[57],p95:v[109],max:v.at(-1),total:sum(v)};
 }
 result.strategies=rows[0].strategies.map(({strategy},i)=>{
   const groups=rows.map(r=>r.strategies[i].totals);
   const totals=Object.fromEntries(Object.keys(groups[0]).map(f=>[f,sum(groups.map(g=>g[f]))]));
   return {strategy,...totals,winRate:totals.wins/totals.runs,pressureRate:totals.pressure/(totals.steps*5)};
 });
 assert.equal(sum(result.strategies.map(g=>g.runs)),920000);
}
summary.reviews={levels:root.reviews.length};
for(const row of root.reviews)for(const f of row.flags)summary.reviews[f]=(summary.reviews[f]||0)+1;
save('analysis/paired-summary',summary);
const list=trials.map(r=>{
 const c=parse('analysis/new/'+r.id+'-calibration');
 return [r.id,r.name,c.seed,c.offset,c.rounds,c.finalists,c.selectedIndex||0,c.eligible,r.new.seeds[0],r.new.seeds[1]];
});
writeFileSync(folder+'/analysis/reproduce.csv','\ufeff'+[['样本','名称','生成种子','偏移','候选预算','决选上限','入选候选索引','合法候选数','配对A','配对B'],...list].map(a=>a.join(',')).join('\r\n')+'\r\n');
console.log(summary.reviews,summary.nativeRowsExcludedFromTotals);

// Reverse review: a visible reduction in difficulty deserves its own check
// even though it does not violate a requested upper difficulty threshold.
const reverse=trials.filter(({old:o,new:n})=>o.V1-n.V1>=18||o.V2-n.V2>=22||n.win[3]-o.win[3]>40);
const union=new Set([...reverse.map(r=>r.id),...root.reviews.map(r=>r.id)]);
const note=[
 '# 提前排查难度变易','',
 '在常规筛查外，对 V1 下降至少 18 分、两组 V2 均分下降至少 22 分，或三步前瞻上升超过 40 个百分点的关卡额外列名。这些是人工体验提示，不调整任何评分公式。','',
 '本表共 '+reverse.length+' 关，与常规筛查 '+root.reviews.length+' 关合并去重后为 '+union.size+' 关。第 4、5 关有意保护新手体验，重点由策划确认难度梯度，未以算法胜率代替人体感受。','',
 '| 关卡 | V1 | V2 | 前瞻胜率 % | 平均压力 % | 核心筛查 |','|---|---|---|---|---|---|',
 ...reverse.map(r=>'| '+[r.id+' '+r.name,...['V1','V2'].map(f=>r.old[f]+'→'+r.new[f]),r.old.win[3]+'→'+r.new.win[3],r.old.pressure+'→'+r.new.pressure,r.flags.join('、')||'无'].join(' | ')+' |'),'',
 '## 批次均值','',
 '| 批次 | 重制数 | V1 | V2 | 证明步数 | 释放胜率 % | 前瞻胜率 % |','|---|---:|---|---|---|---|---|',
 ...[1,2,3,4,5,0].map(i=>{
   const rows=trials.filter(r=>!i||Math.ceil(r.order/25)===i);
   const fields=[s=>s.V1,s=>s.V2,s=>s.steps,s=>s.win[1],s=>s.win[3]];
   return '| '+[i||'合计',rows.length,...fields.map(fn=>['old','new'].map(k=>mean(rows.map(r=>fn(r[k]))).toFixed(2)).join('→'))].join(' | ')+' |';
 }),'',
 '## 优化取舍','',
 '第一批和第四批另选 10 关复测，采用 R016、R018、R019、R020、R022、R025、R077、R079、R100 的改进队列。R097 因重新筛选后与原版偏差增大而保留先前方案。第五批另采用 R102、R106、R107、R113、R115、R122、R123、R125 的候选修订。每关仅终版进入正式统计。','',
 'R079 的优先消除策略下降 32.35 个百分点，同关优先释放和三步前瞻分别提升 19.60、6.15 个百分点。R079 另建议观察贪心路线中的容错。',''
];
writeFileSync(folder+'/analysis/reverse-review.md',note.join('\n'));
save('analysis/reverse-review',{ids:reverse.map(r=>r.id),union:[...union].sort(),otherStrategyWatch:['R079']});
console.log('Reverse',reverse.length,'Combined',union.size);
