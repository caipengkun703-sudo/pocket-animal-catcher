// Run from the repository root. A batch report is written only after all
// paired logs, editor imports, identities and five-slot paths validate.
import {folder,parse,save} from './common.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {replayPath} from '../../../packages/analysis/index.mjs';
import {verifyProof} from '../../../packages/operations/model.mjs';
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs';
import {canActivateDiagonal} from '../../../packages/visible-bonds/index.mjs';
import {importAsDraft,pixelStats,queueNeedsUpdate} from '../../../packages/editor-model/index.js';
import {acyclic} from '../../../scripts/v0300/stage2-levels-common.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const names=['random','release-slots','remove-pixels','lookahead'];
const mean=a=>a.reduce((n,t)=>n+t,0)/a.length;
const round=x=>+x.toFixed(3);
const pct=x=>+(100*x).toFixed(2);
const batch=Number(process.argv[2]||0);
assert(Number.isInteger(batch)&&batch>=0&&batch<=5);
const records=parse('analysis/roster'),frozen=parse('analysis/frozen');
for(const key of ['id','order','levelId','animalId','name'])assert.equal(new Set(records.map(r=>r[key])).size,125,key);
assert.equal(records[111].internalOrder,111);
assert.equal(records[11].category,'grassland');
const name=batch?'Batch0'+batch:'REPORT';
const chunk=records.filter(r=>!batch||Math.ceil(r.order/25)===batch);
const lines=[],reviews=[],raw=[],seeds=new Set();
function readLog(side,r,group,stats){
 const path=folder+'/analysis/'+side+'/'+r.id+'-'+group.group+'.json.gz';
 const data=readFileSync(path);assert.equal(hash(data),group.traceSha256,path);
 const t=JSON.parse(gunzipSync(data));
 assert.equal(t.id,r.levelId);assert.equal(t.fingerprint,stats.fingerprint);
 assert.equal(t.seed,group.seed);assert.equal(t.group,group.group);
 assert.deepEqual(t.strategies,names);
 for(let k=0;k<4;k++){
   const rows=t.traces[k],policy=group.policies[k];
   assert.equal(rows.length,1000);assert.equal(policy.strategy,names[k]);
   const totals={runs:0,wins:0,full:0,pairNeedsTwoSlots:0,noLegalMove:0,pressure:0,pairs:0,activations:0,remaining:0,steps:0};
   for(const [i,row] of rows.entries()){
     assert.equal(row.seed,(t.seed+Math.imul(i+1,2654435761)+(k===3?0:Math.imul(k+1,2246822519)))>>>0);
     assert(/^[0-3]+$/.test(row.path)&&row.path.length===row.steps);
     assert(row.activations>=row.pairs&&row.remaining>=0&&row.pressure<=5*row.steps);
     assert.equal(row.remaining===0,row.failure==='none');
     totals.runs++;
     totals[row.failure==='none'?'wins':row.failure]++;
     for(const key of ['pressure','pairs','activations','remaining','steps'])totals[key]+=row[key];
   }
   assert.deepEqual(totals,policy.totals);
 }
}
async function check(r,side){
 const k='data/'+side+'/'+r.id;
 const level=parse(k),p=parse(k+'.proof'),s=parse(k+'.stats');
 assert.equal(level.id,r.levelId);assert.equal(level.order,r.internalOrder);assert.equal(s.animalId,r.animalId);assert.equal(s.id,r.id);
 assertLevel(level);assert(acyclic(level.queue));assert.equal(level.queue.length,4);
 const px=pixelStats(level),balls=level.queue.flat();
 assert(px.balanced&&px.colors.every(n=>n>0));assert.deepEqual(px.colors,px.capacity);
 assert.equal(px.total,s.pixels);assert.equal(px.balls,s.balls);
 assert.equal(new Set(balls.map(b=>b.id)).size,balls.length);
 assert(balls.every(b=>b.n>=1&&b.n<=12));
 assert.equal(p.capacity,5);assert.equal(p.usesTools,false);assert.equal(p.rescue,false);assert.equal(p.ad,false);
 assert.equal(p.fingerprint,s.fingerprint);assert(await verifyProof({level,proof:p}));
 const {frames}=replayPath(level,p.path);
 assert.equal(frames.length,s.steps+1);assert.equal(frames.length,p.frames.length);
 assert.equal(frames.at(-1).status,'win');assert.equal(frames.at(-1).remainingPixels,0);
 assert.equal(Math.max(...frames.map(f=>f.pressure.allocationOccupancy)),s.peak);
 assert(s.peak<=5);
 const active=new Set();let selected=0;
 for(const f of frames){
   assert.deepEqual(JSON.parse(JSON.stringify(f.state)),p.frames[f.step].state);
   if(f.selected.length===2){
     assert(f.pressure.freeBefore>=2);
     selected++;
   }
   const pos=new Map(f.state.q.flatMap((q,column)=>q.map((b,row)=>[b.id,{row,column,b}])));
   for(const [key,a] of pos){
     if(!a.b.bond||key>a.b.bond||active.has(key))continue;
     const b=pos.get(a.b.bond);
     assert.equal(b.b.bond,key);assert(canActivateDiagonal(a,b));
     active.add(key);
   }
 }
 assert.equal(selected,s.pairs);assert.equal(active.size,selected);assert.equal(selected,p.bonds.selected.length);assert.equal(active.size,p.bonds.activations.length);
 const draft=importAsDraft(level,records.map(x=>x.order));
 assert(!queueNeedsUpdate(draft));assert.deepEqual(draft.level.queue,level.queue);assert.deepEqual(draft.level.board,level.board);
 if(side==='old')assert.equal(s.fingerprint,r.oldHash);
 if(side==='new'){
   const art=parse('art/'+r.id);
   assert.deepEqual(art.palette,level.palette);
   assert.deepEqual([...art.rows.join('')].map(c=>c==='.'?-1:+c),level.board.cells);
   if(!r.frozen){
     const cal=parse('analysis/new/'+r.id+'-calibration');
     assert.deepEqual(cal.rated[cal.selectedIndex||0].queue,level.queue);
     assert.equal(p.levelId,r.levelId);assert.equal(s.solverStatus,'solved');
   }
 }
 if(r.frozen){
   const info=frozen.find(i=>i.id===r.id)[side];
   assert.equal(hash(readFileSync(folder+'/'+k+'.json')),info.levelSha256);
   assert.equal(hash(readFileSync(folder+'/'+k+'.proof.json')),info.proofSha256);
 }else{
   assert.equal(s.groups.length,2);
   for(const g of s.groups){
     if(side==='new'){assert(!seeds.has(g.seed));seeds.add(g.seed);}
     readLog(side,r,g,s);
   }
   for(let i=0;i<4;i++){
     const p=s.policies[i];assert.equal(p.runs,2000);
     for(const key of Object.keys(p.totals))assert.equal(p.totals[key],s.groups[0].policies[i].totals[key]+s.groups[1].policies[i].totals[key]);
   }
 }
 return {file:k+'.json',fingerprint:p.fingerprint,width:level.board.width,height:level.board.height,pixels:s.pixels,balls:s.balls,
   steps:s.steps,peak:s.peak,pairs:selected,actualActivations:active.size,V1:s.score,V2:mean(s.groups.map(g=>g.scoreV2)),
   seeds:s.groups.map(g=>g.seed),pressure:pct(s.pressure.averageOccupancy),highRun:s.metrics.highRun,
   high:pct(s.highRatio),unique:s.metrics.longestUnique,unknown:s.metrics.unknown,alternatives:s.alternativeWins,
   releaseSteps:s.freeSlotSteps,maxSameColor:s.maxColorRun,pixelsPerStep:round(s.pixelsPerStep),
   actualActivationsAvg:r.frozen?null:round(mean(s.policies.map(p=>p.averageActivations))),
   actualSelectionsAvg:round(mean(s.policies.map(p=>p.averagePairs))),
   solverMs:round(s.solverMs),policySeconds:round(s.groups[0].elapsedSeconds+s.groups[1].elapsedSeconds),
   win:s.policies.map(p=>pct(p.winRate)),strategies:s.policies};
}
function screen(old,n,r){
 const flags=[];
 const [lo,hi]=r.order<=5?[300,450]:r.order<=25?[400,600]:r.order<=50?[450,700]:r.order<=75?[500,800]:r.order<=100?[500,850]:[500,900];
 if(n.steps>old.steps*1.25)flags.push('步数 +25%以上');
 if(n.win[1]*100<Math.round(old.win[1]*100)-1000-.01)flags.push('释放下降超10点');
 if(n.win[3]*100<Math.round(old.win[3]*100)-1000-.01)flags.push('前瞻下降超10点');
 if(n.highRun>=4&&n.highRun>old.highRun+2&&(r.order<=25||old.V1<=35||old.win[1]>=25))flags.push('连续高压');
 if(n.unique>=old.unique+4)flags.push('连续唯一增加');
 if(n.actualActivationsAvg>=old.actualActivationsAvg+.5)flags.push('激活增多');
 if(n.actualSelectionsAvg>=old.actualSelectionsAvg+.5)flags.push('双选增多');
 if(n.pixels<lo||n.pixels>hi)flags.push('像素超参考区间');
 if(n.balls>=70)flags.push('球数较多');
 if(n.unknown>0)flags.push('存在未决支路');
 return flags;
}
for(const r of chunk){
 console.log(name,r.id);
 const old=await check(r,'old'),n=await check(r,'new');
 if(!r.frozen)assert.deepEqual(n.seeds,old.seeds);
 const flags=r.frozen?[]:screen(old,n,r);
 if(flags.length)reviews.push({id:r.id,name:r.name,flags,oldSteps:old.steps,newSteps:n.steps,releaseDelta:round(n.win[1]-old.win[1]),lookaheadDelta:round(n.win[3]-old.win[3]),longestUnique:[old.unique,n.unique],longestHigh:[old.highRun,n.highRun],activation:[old.actualActivationsAvg,n.actualActivationsAvg],selection:[old.actualSelectionsAvg,n.actualSelectionsAvg]});
 raw.push({...r,old,new:n,flags});
}
const included=raw.filter(r=>!r.frozen),runs=included.length*8000;
assert.equal(included.length,[115,21,23,24,23,24][batch]);
assert.equal(seeds.size,included.length*2);
const result={batch,levels:raw.length,remasters:included.length,historical:raw.length-included.length,
  runs:{old:runs,new:runs,total:2*runs},reviews,records:raw};
save('analysis/'+name,result);
const csv=(f,rows)=>writeFileSync(folder+'/analysis/'+f+'.csv','\ufeff'+rows.map(a=>a.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n');
const table=[['展示号','名称','关卡ID','动物ID','内部order','来源','版本','像素','球数','证明步数','最大入槽','V1','V2均值','随机%','释放%','消除%','前瞻%','证明均压%','连续高压','连续唯一','未决备选','已证其他可行分支','释放步','最长同色','证明激活','证明双选','每局激活','每局双选','求解ms','模拟秒','数据指纹','复核项']];
for(const r of raw)for(const k of ['old','new']){
 const s=r[k];
 table.push([r.order,r.name,r.levelId,r.animalId,r.internalOrder,r.frozen?'2.1冻结':'2.2本轮',k,s.pixels,s.balls,s.steps,s.peak,s.V1,s.V2,...s.win,s.pressure,s.highRun,s.unique,s.unknown,s.alternatives,s.releaseSteps,s.maxSameColor,s.actualActivations,s.pairs,s.actualActivationsAvg,s.actualSelectionsAvg,s.solverMs,s.policySeconds,s.fingerprint,r.flags.join('、')]);
}
csv(name,table);
const show=(r,field)=>r.old[field]+'→'+r.new[field];
const info=[
 '# '+(batch?'第 '+batch+' 批':'第 1–125 关')+'新旧对照与五槽验证','',
 '本表覆盖 '+raw.length+' 关，重新制作 '+included.length+' 关。两版均用原生矩阵通过编辑器回读、六色容量、四列 ID、绑定激活与五槽无道具路径回放。所有证明均以零剩余像素通关。冻结样例 '+(raw.length-included.length)+' 关保留 Stage2.1 原文件与历史统计，已核对字节摘要并重放证明。','',
 '本次正式对照原版 '+runs.toLocaleString('en-US')+' 局，新版 '+runs.toLocaleString('en-US')+' 局。每关每版 4 种策略 × 2 组种子 × 1,000 局。新旧逐局种子配对。候选筛选、废弃方案及冻结历史数据均不计入。算法表现不代表玩家胜率。','',
 '## 逐关对照','',
 '数值均按旧版 → 新版。策略胜率依次为随机、优先释放、优先消除、三步前瞻，单位为百分比。V2 为 A、B 组原评分均值。高压与唯一列分别记录证明上连续占用至少四槽、连续唯一正确决策的最长步数。每局激活和每局双选为全策略平均。冻结关的历史模拟没有逐局激活统计。','',
 '| 关卡 | 像素 | 球 | 步 | V1 | V2 | 四策略胜率 | 高压 | 唯一 | 每局激活 | 每局双选 | 复核 |',
 '|---|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---|',
 ...raw.map(r=>'| '+[r.order+' '+r.name,show(r,'pixels'),show(r,'balls'),show(r,'steps'),show(r,'V1'),show(r,'V2'),show(r,'win'),show(r,'highRun'),show(r,'unique'),r.frozen?'—':show(r,'actualActivationsAvg'),show(r,'actualSelectionsAvg'),r.frozen?'已冻结':r.flags.join('、')||'未触发'].join(' | ')+' |'),'',
 '## 偏差复核','',
 '本轮触发复核 '+reviews.length+' 关。筛查包括证明步数增加超过 25%、释放或前瞻胜率下降超过 10 个百分点、原低难度关连续高压至少 4 步且增加至少 3 步、连续唯一正确增加至少 4 步、每局激活或双选增加至少 0.5 次、像素超建议范围、球数达到 70 或有未决支路。低难度筛查覆盖前 25 关及原 V1 不高于 35 或原释放胜率不低于 25% 的关卡。70 球为本批性能复核线，未把它当作引擎上限。','',
 ...reviews.map(x=>'- '+x.id+' '+x.name+'，'+x.flags.join('、')+'。步数 '+x.oldSteps+'→'+x.newSteps+'，释放及前瞻胜率分别变化 '+x.releaseDelta+'、'+x.lookaheadDelta+' 个百分点。重点复试'+(x.flags.some(f=>/激活|双选/.test(f))?'绑定前保留两个空位的容错':'连续点球与中段释放机会')+'。'),'',
 '## 证据索引','',
 '- 同名 CSV 逐关列出替代分支、槽位占用、双选、计算耗时及指纹。同名 JSON 保留每种策略的胜率、步数、平均压力、平均残余像素和失败计数。','- data/old 与 data/new 下同 ID 的 JSON 可供编辑器导入。proof.json 记录从 0 开始的选列序列、稳定帧、激活位置、双选及峰值。旧版与冻版的展示编号通过 roster.json 映射。','- analysis/old 与 analysis/new 下的 A、B 结果及压缩日志提供逐局路径、种子和 SHA-256。每局激活等于已双选的绑定对数加终局仍在队列中的有效绑定对数，未激活的预设不计入。','- 所有最终选择均在共享引擎上核对。求解与模拟耗时来自本次开发机并发任务，包含诊断与路径核查。冻结关的求解与模拟计时沿用历史记录。'
];
writeFileSync(folder+'/analysis/'+name+'.md',info.join('\n')+'\n');
if(!batch){
 save('analysis/anomalies',reviews);
 csv('anomalies',[['样本','动物','标记','旧步','新步','释放百分点变化','前瞻百分点变化','连续唯一','连续高压','局均激活','局均双选'],...reviews.map(r=>Object.values(r))]);
}
console.log(name,runs,2*runs,reviews.map(x=>[x.id,x.flags]));
