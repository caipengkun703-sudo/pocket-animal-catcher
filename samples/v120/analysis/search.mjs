// From repository root: node samples/v120/analysis/search.mjs S01 [rounds] [seed offset]
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {rulesForLevel,DIAGONAL_BOND_POLICY} from '../../../packages/visible-bonds/index.mjs';
import {context,replayPath,seededRandom,analyzeLevel,pressureMetrics} from '../../../packages/analysis/index.mjs';
import {assertDraftLevel,importAsDraft,pixelStats} from '../../../packages/editor-model/index.js';
import {simulatePolicies} from '../../../scripts/v0251/common.mjs';
import {simulateLookahead} from '../../../packages/difficulty-v2/metrics.mjs';
import {placeWitnessedPairs,pressureDeal} from '../../../scripts/v0300/difficulty-search-plan.mjs';
import {acyclic,pathMetrics,policyBoard,reference} from '../../../scripts/v0300/stage2-levels-common.mjs';

export const folder='samples/v120';
export const parse=key=>JSON.parse(readFileSync(folder+'/'+key+'.json','utf8').replace(/^\ufeff/,''));
export const save=(key,v)=>writeFileSync(folder+'/'+key+'.json',JSON.stringify(v)+'\n');
export const names=['三角龙','七星瓢虫','剑龙','兰花螳螂','霸王龙'];
const choose=(items,rng)=>items[Math.floor(items.length*rng())];
export function base(id){
 const art=parse('art/'+id),{rows,palette,name}=art,j=names.indexOf(name);
 assert.equal(id,'S0'+(j+1));assert.equal(art.id,id);assert.equal(palette.length,6);
 assert(rows.every(row=>/^[.0-5]+$/.test(row)&&row.length===rows[0].length));
 const cells=Array.from(rows.join(''),c=>c==='.'?-1:+c);
 const board={cells,width:rows[0].length,height:rows.length};
 const level=assertDraftLevel({schemaVersion:'1.0.0',id,name,order:j+1,emoji:'◆',board,palette,queue:[[],[],[],[]],
  rules:{ruleset:'animal-catcher-v0229',bondPolicy:DIAGONAL_BOND_POLICY,slotCapacity:5,queueColumns:4,visibleRows:3,legacyLevelIndex:100,bondMilestones:[]},
  generation:{algorithm:'legacy-v0229',seed:20261214+63313*j,difficulty:2}});
 // Same generator call as editor/src/queue.worker.ts. Merge same-color fragments
 // into balanced sizes retaining the relative position of their source colors.
 const rules=rulesForLevel(level),start=performance.now();
 const generated=rules.generate(cells,level.generation.seed+level.rules.legacyLevelIndex,2);
 level.queue=generated.q;
 const stats=pixelStats(level);
 assert(stats.balanced);assert(stats.colors.every(c=>c>0));
 const end=performance.now();
 const stock=[];
 for(let c=0;c<6;c++){
   const n=stats.colors[c],count=Math.ceil(n/12),ordered=level.queue.flat().filter(b=>b.c===c).sort((a,b)=>a.id-b.id);
   for(let i=0;i<count;i++){
     const a=Math.floor(i*n/count),b=Math.floor((i+1)*n/count);
     let pick=ordered[0],offset=0;
     for(const ball of ordered){offset+=ball.n;if(offset>=(a+b)/2){pick=ball;break;}}
     stock.push({c,n:b-a,order:pick.id});
   }
 }
 stock.sort((a,b)=>a.order-b.order);
 level.queue=[[],[],[],[]];stock.forEach(({c,n},i)=>level.queue[i%4].push({id:i+1,c,n}));
 assert(pixelStats(level).balanced);
 return {level,j,target:48+j*10,editor:{generatorMs:end-start,sourceStats:stats,after:pixelStats(level)}};
}
const sort=(a,b)=>a.loss-b.loss;
function mutate(q,rng,k){
 const positions=q.flatMap((lane,c)=>lane.map((b,r)=>({c,r,b}))).filter(x=>!x.b.bond);
 for(let i=0;i<k;i++){
   const x=choose(positions,rng),y=choose(positions.filter(p=>Math.abs(p.r-x.r)<7),rng);
   [q[x.c][x.r],q[y.c][y.r]]=[q[y.c][y.r],q[x.c][x.r]];
 }
}
function runLimit(q){
 let best=0;
 for(const lane of q){let last=-1,run=0;for(const ball of lane){
   if(last!==ball.c)run=0;
   run++;last=ball.c;best=Math.max(run,best);
 }}
 return best;
}
function signature(q){return q.map(lane=>lane.map(b=>b.c+':'+b.n+':'+(b.bond||0)).join(',')).join('|');}
function solve(level,budget,counters){
 const ctx=context(level),solved=ctx.rules.solveLevel(ctx.initial,{capacity:5,total:ctx.total,budget});
 if(!solved.verified){counters[solved.status]++;return null;}
 return solved.path;
}
async function search(id,rounds,offset,startAt){
 const {level:baseLevel,j,target,editor}=base(id);
 const seed=baseLevel.generation.seed+1279927+offset;
 const pressureSearch=offset>1000;
 const rng=seededRandom(seed);
 const ref=reference([50,55,60,70,70][j]);
 const goal={release:[.16,.07,.02,.006,.002][j],lookahead:[.72,.54,.34,.20,.11][j],high:[.35,.46,.58,.66,.73][j],score:[48,58,65,68,70][j]};
 const pairs=j; // lowest count in each requested band
 const counters={candidates:0,budget:0,unsolved:0,solvedWithPairs:0,graded:0};
 const queueSize=baseLevel.queue.flat().length;
 const old=[],ever=new Set(),tested=new Set(),rated=[],start=performance.now();
 if(startAt){
   const [tag,index]=startAt.split(':');
   const q=parse('analysis/'+id+'-candidates-'+tag).results[+index].queue;
   old.push({queue:q,loss:0,key:signature(q)});
   tested.add(signature(q));
 }
 for(let round=0;round<rounds;round++){
  for(let t=0;t<(pressureSearch?60:100);t++){
    counters.candidates++;
    let initial=old.length && t%(pressureSearch?15:5)!==0?choose(old.slice(0,Math.min(old.length,pressureSearch?5:11)),rng):null;
    const q=structuredClone(initial?.queue || (t%3===0?pressureDeal(baseLevel,rng):null) || baseLevel.queue);
    if(initial||t%3!==0)mutate(q,rng,1+Math.floor(rng()*(initial?(startAt||pressureSearch?2:6):queueSize*.54)));
    if(!initial && offset>30000){
       // Reschedule colors visible late in the board into staggered early
       // rows. The player controls which lanes to expose and when to wait.
       const colors=j===4?[5,4,4]:j===3?[5,5,5]:[5,4];
       const order=[0,1,2,3];for(const c of colors){
         const col=choose(order,rng);order.splice(order.indexOf(col),1);
         const row=Math.floor(rng()*4);
         const pos=q.flatMap((l,x)=>l.map((b,y)=>({x,y,b}))).filter(p=>p.b.c===c&&p.y>=4);
         if(!pos.length)continue;
         const {x,y}=choose(pos,rng);[q[col][row],q[x][y]]=[q[x][y],q[col][row]];
       }
    }
    if(runLimit(q)>4)continue;
    const level={...baseLevel,queue:q};
    if(pairs && (!initial||t%(pressureSearch?23:7)===0)){
      for(const b of q.flat()) delete b.bond;
      const path=solve(level,queueSize*4,counters);if(!path)continue;
      if(!placeWitnessedPairs(level,rng,pairs,replayPath(level,path).frames))continue;
    }
    if(!acyclic(q))continue;
    const key=signature(q);if(ever.has(key))continue;ever.add(key);
    const path=solve(level,queueSize*(pressureSearch?3:6),counters);if(!path)continue;
    const {frames}=replayPath(level,path),metrics=pressureMetrics(frames);
    if(metrics.doubleSlotChoices!==pairs)continue;
    counters.solvedWithPairs++;
    const turns=frames.slice(1);
    const high=metrics.highPressureRatio;
    const risk=turns.reduce((s,t)=>s+(1-1/t.pressure.legalChoices)*(t.pressure.before===4?1:t.pressure.before*.17),0)/path.length;
    const release=offset?0:simulatePolicies(policyBoard(level),seed,14,['release-slots'])[0].winRate;
    const loss=offset?-6*risk-3*high-2*metrics.averageOccupancy+(pressureSearch?.065:.13)*Math.max(0,metrics.longestHighPressureRun-7):
      4*Math.abs(goal.high-high)-risk*3+2*Math.abs(release-goal.release)+.07*Math.max(0,metrics.longestHighPressureRun-7);
    old.push({key,queue:q,path,loss,high,release});old.sort(sort);old.length=Math.min(32,old.length);
  }
  for(const item of old.filter(it=>!tested.has(it.key)).slice(0,pressureSearch?(round===rounds-1?3:round%4===3?1:0):offset?2:6)){
    const {queue,path,key}=item,level={...baseLevel,queue};
    tested.add(key);
    const analysis=await analyzeLevel(level,{branchBudget:pressureSearch?340:750,totalBudget:175000,runs:10,seed},{path});
    const m=pathMetrics(analysis,analysis.replay.frames);
    if(m.coverage<.98)continue;
    const score=analysis.score.value;
    const sim=policyBoard(level),release=simulatePolicies(sim,seed,pressureSearch?36:88,['release-slots'])[0].winRate;
    const la=simulateLookahead(sim,{seed,runs:pressureSearch?20:40,depth:3}).winRate;
    const loss=Math.abs(score-goal.score)+5*Math.abs(release-goal.release)+6*Math.abs(la-goal.lookahead)
        +.38*Math.max(0,m.longestUnique-7)+.4*Math.max(0,m.highRun-8)+3*Number(!la)+10*Math.max(0,1.23-m.choices);
    counters.graded++;
    rated.push({queue,path,loss,score,release,la,...m});
    rated.sort(sort);
  }
  console.log(id,round,'seconds',Math.round((performance.now()-start)/1000),counters,'best',
    rated.slice(0,4).map(t=>[t.score,t.la,t.release.toFixed(3),t.choices.toFixed(2),t.highRun,t.longestUnique]));
  save('analysis/'+id+'-candidates-'+offset,{id,target,editor,reference:ref,seed,round,counters,goal,startAt,results:rated});
 }
}
if(process.argv[1]?.replaceAll('\\','/').endsWith('/analysis/search.mjs')){
 mkdirSync(folder+'/data',{recursive:true});
 await search(process.argv[2],Number(process.argv[3]||3),Number(process.argv[4]||0),process.argv[5]);
}
