import {assertLevel} from '../level-format/index.js';
import {cloneState,createRules} from '../core/index.js';
import {ruleFingerprint} from '../editor-model/index.js';
import {scoreDifficulty,validateWeights,DEFAULT_WEIGHTS,SCORE_VERSION} from './scoring.mjs';

export const ANALYSIS_VERSION='1.0.0';
export {scoreDifficulty,validateWeights,DEFAULT_WEIGHTS,SCORE_VERSION};
export const PRESETS=Object.freeze({quick:{branchBudget:200,totalBudget:20000,runs:10,seed:20261126},deep:{branchBudget:5000,totalBudget:300000,runs:50,seed:20261126}});
export const STATUS_LABELS=Object.freeze({solvable:'已证明后续可解',unsolvable:'已证明后续无解',failure:'立即失败',unknown:'预算耗尽 / 未知'});
const copy=v=>JSON.parse(JSON.stringify(v));
const remaining=s=>s.a.filter(c=>c>=0).length;
export function canonical(value){if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';if(value&&typeof value==='object')return '{'+Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';return JSON.stringify(value);}
export function levelContent(level){const {referenceSolution,...rest}=level;return rest;}
export function analysisIdentity(level,revision){return revision+'|'+ruleFingerprint(level)+'|'+canonical(levelContent(level));}
export async function fingerprint(level){const bytes=new TextEncoder().encode(canonical(levelContent(level)));const digest=await crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');}
export function normalizeConfig(input={}){
 const mode=input.mode??'quick';if(!['quick','deep'].includes(mode))throw Error('分析模式无效');
 const c={mode,...PRESETS[mode],...input,weights:{...DEFAULT_WEIGHTS,...input.weights}};
 for(const [k,min,max] of [['branchBudget',1,50000],['totalBudget',1,2000000],['seed',0,4294967295]])if(!Number.isInteger(c[k])||c[k]<min||c[k]>max)throw Error(k+' 超出范围');
 if(![10,50,100].includes(c.runs))throw Error('模拟次数必须为10、50或100');validateWeights(c.weights);return c;
}
export function context(level){assertLevel(level);return {rules:createRules({size:level.board.width,levelIndex:level.rules.legacyLevelIndex,seed:level.generation.seed,bondMilestones:level.rules.bondMilestones}),total:level.board.cells.filter(c=>c>=0).length,initial:cloneState({a:level.board.cells,q:level.queue,ss:[],bondsActivated:0,bondTrySignature:''})};}
// A bonded pair is one operation. Retain both initiating columns because the
// protected runtime assigns arrival order from the clicked column.
export function legalOperations(rules,state){
 if(rules.outcome(state,5)!=='play')return [];
 const groups=new Map();
 for(let column=0;column<4;column++){
  const cols=rules.topPairColumns(state,column,5);if(!cols)continue;
  const key=cols.map(c=>state.q[c][0].id).sort((a,b)=>a-b).join('+');
  if(!groups.has(key))groups.set(key,{key,columns:cols.slice().sort((a,b)=>a-b),ids:cols.map(c=>state.q[c][0].id).sort((a,b)=>a-b),initiators:[],requiredSlots:cols.length,bound:cols.length===2});
  groups.get(key).initiators.push(column);
 }
 return [...groups.values()];
}
export function transition(ctx,state,column){
 const cols=ctx.rules.topPairColumns(state,column,5);if(!cols||ctx.rules.outcome(state,5)!=='play')throw Error('非法回放选取');
 const selected=cols.map(c=>({...state.q[c][0],column:c,color:state.q[c][0].c,capacity:state.q[c][0].n}));
 // validateSolution executes advanceRuntime + protected dynamic activation.
 const replay=ctx.rules.validateSolution(cloneState(state),[column],{total:ctx.total,capacity:5});
 if(!['win','incomplete'].includes(replay.reason))throw Error('共享引擎拒绝回放: '+replay.reason);
 return {state:replay.state,selected,events:replay.events.map(e=>({ids:e.ids})),probeVisits:replay.probeVisits,removed:remaining(state)-remaining(replay.state),status:ctx.rules.outcome(replay.state,5)};
}
export function replayPath(level,path){
 const ctx=context(level);if(!Array.isArray(path)||!path.every(c=>Number.isInteger(c)&&c>=0&&c<4))throw Error('通关路径必须是0到3的列序列');
 const proof=ctx.rules.validateSolution(ctx.initial,path,{total:ctx.total,capacity:5});if(!proof.valid)throw Error('通关证明无效: '+proof.reason);
 let state=ctx.initial;const frame=(step,extra={})=>({step,state:cloneState(state),remainingPixels:remaining(state),visibleQueue:state.q.map(q=>q.slice(0,3).map(b=>({...b}))),status:ctx.rules.outcome(state,5),...extra});
 const frames=[frame(0,{selected:[],removed:0,events:[],pressure:{before:0,after:0,required:0,freeBefore:5,freeAfter:5,legalChoices:legalOperations(ctx.rules,state).length,allocationOccupancy:0,instantaneousPeak:null}})];
 let probeVisits=0;
 for(let i=0;i<path.length;i++){
  const before=state,choices=legalOperations(ctx.rules,before),next=transition(ctx,before,path[i]);state=next.state;probeVisits+=next.probeVisits;
  frames.push(frame(i+1,{column:path[i],selected:next.selected,removed:next.removed,events:next.events,pressure:{before:before.ss.length,after:state.ss.length,required:next.selected.length,freeBefore:5-before.ss.length,freeAfter:5-state.ss.length,legalChoices:choices.length,allocationOccupancy:before.ss.length+next.selected.length,instantaneousPeak:null}}));
 }
 if(canonical(state)!==canonical(proof.state))throw Error('逐步回放与整条证明不一致');
 return {path:path.slice(),frames,probeVisits:probeVisits+proof.probeVisits};
}
export function pressureMetrics(frames){
 const turns=frames.slice(1),n=turns.length;let longest=0,current=0,start=0;const intervals=[];
 turns.forEach(f=>{if(f.pressure.after>=4){if(!current)start=f.step;current++;longest=Math.max(longest,current);}else if(current){intervals.push({start,end:f.step-1,length:current});current=0;}});
 if(current)intervals.push({start,end:turns.at(-1).step,length:current});
 const high=turns.filter(f=>f.pressure.after>=4).length;
 return {steps:n,averageOccupancy:n?turns.reduce((s,f)=>s+f.pressure.after,0)/(5*n):0,peakOccupancy:n?Math.max(...turns.map(f=>f.pressure.after))/5:0,highPressureSteps:high,highPressureRatio:n?high/n:0,longestHighPressureRun:longest,highPressureIntervals:intervals,doubleSlotChoices:turns.filter(f=>f.pressure.required===2).length,doubleSlotLoad:n?turns.reduce((s,f)=>s+(f.pressure.required===2?(f.pressure.before+2)/5:0),0)/n:0,allocationPeak:n?Math.max(...turns.map(f=>f.pressure.allocationOccupancy)):0,instantaneousPeak:null};
}
const wrong=s=>s==='unsolvable'||s==='failure';
export function summarizeDecision(decision){
 const counts={solvable:0,unsolvable:0,failure:0,unknown:0};decision.operations.forEach(o=>counts[o.status]++);
 return {...decision,counts,legalCount:decision.operations.length,uniqueCorrect:decision.operations.length>1&&counts.solvable===1&&counts.unknown===0&&counts.unsolvable+counts.failure===decision.operations.length-1,forced:decision.operations.length===1};
}
export function branchMetrics(decisions){
 const ops=decisions.flatMap(d=>d.operations),known=ops.filter(o=>o.status!=='unknown').length,failed=ops.filter(o=>wrong(o.status)).length,unknown=ops.length-known;
 return {legalOperations:ops.length,knownOperations:known,solvableOperations:ops.filter(o=>o.status==='solvable').length,wrongOperations:failed,unknownOperations:unknown,coverage:ops.length?known/ops.length:1,provenWrongRatio:known?failed/known:null,wrongRatioLower:ops.length?failed/ops.length:0,wrongRatioUpper:ops.length?(failed+unknown)/ops.length:0,uniqueCorrectNodes:decisions.filter(d=>d.uniqueCorrect).length,decisionStates:decisions.length,uncertainStates:decisions.filter(d=>d.counts.unknown>0).length};
}
function operationStatus(variants){if(variants.some(v=>v.status==='solvable'))return 'solvable';if(variants.some(v=>v.status==='unknown'))return 'unknown';if(variants.every(v=>v.status==='failure'))return 'failure';return 'unsolvable';}
export function createBudget(limit){return {limit,used:0,mainVisits:0,probeVisits:0,transitionUnits:0,cacheHits:0,get remaining(){return Math.max(0,this.limit-this.used);},charge({visits=0,probeVisits=0,transitions=0}){this.mainVisits+=visits;this.probeVisits+=probeVisits;this.transitionUnits+=transitions;this.used+=visits+probeVisits+transitions;}};}
export function analyzeDecision(ctx,state,step,config,budget,cache=new Map()){
 const operations=legalOperations(ctx.rules,state).map(op=>{
  const variants=op.initiators.map(column=>{
   if(!budget.remaining)return {column,status:'unknown',reason:'total-budget',visits:0,probeVisits:0};
   const next=transition(ctx,state,column);budget.charge({probeVisits:next.probeVisits,transitions:1});
   const base={column,removed:next.removed,occupiedAfter:next.state.ss.length};
   if(next.status==='lose')return {...base,status:'failure',visits:0,probeVisits:next.probeVisits};
   if(next.status==='win')return {...base,status:'solvable',path:[],visits:0,probeVisits:next.probeVisits};
   const key=canonical(next.state),stored=cache.get(key),nodeBudget=Math.min(config.branchBudget,Math.max(0,budget.remaining-1));
   if(stored&&(stored.status!=='unknown'||stored.budget>=nodeBudget)){budget.cacheHits++;return {...base,...copy(stored),column,cached:true};}
   if(nodeBudget<1)return {...base,status:'unknown',reason:'total-budget',visits:0,probeVisits:next.probeVisits};
   const proof=ctx.rules.solveLevel(cloneState(next.state),{total:ctx.total,capacity:5,budget:nodeBudget});budget.charge({visits:proof.visits,probeVisits:proof.probeVisits});
   const result={status:proof.status==='solved'?'solvable':proof.status==='unsolved'?'unsolvable':'unknown',reason:proof.status==='budget'?'branch-budget':proof.status,budget:nodeBudget,visits:proof.visits,probeVisits:proof.probeVisits,path:proof.path};
   cache.set(key,result);return {...base,...copy(result),column,cached:false};
  });
  return {...op,status:operationStatus(variants),variants};
 });
 return summarizeDecision({step,operations});
}
export function seededRandom(seed){let a=seed>>>0;return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
export const STRATEGIES=['random','release-slots','remove-pixels'];
export function simulateTrial(ctx,strategy,seed,budget=createBudget(Number.MAX_SAFE_INTEGER),traversal){
 if(!STRATEGIES.includes(strategy))throw Error('模拟策略无效');
 const random=seededRandom(seed),advance=traversal?.step??transition;
 let state=traversal?.initial??cloneState(ctx.initial),steps=0;const path=[];
 while(ctx.rules.outcome(state,5)==='play'){
  if(!budget.remaining)return {status:'unknown',reason:'total-budget',steps,progress:(ctx.total-remaining(state))/ctx.total,path};
  const ops=legalOperations(ctx.rules,state);let choice;
  if(strategy==='random'){const op=ops[Math.floor(random()*ops.length)],column=op.initiators[Math.floor(random()*op.initiators.length)];choice={column,next:advance(ctx,state,column)};budget.charge({probeVisits:choice.next.probeVisits,transitions:1});}
  else {
   const candidates=[];
   for(const op of ops)for(const column of op.initiators){
    if(!budget.remaining)return {status:'unknown',reason:'total-budget',steps,progress:(ctx.total-remaining(state))/ctx.total,path};
    const next=advance(ctx,state,column);budget.charge({probeVisits:next.probeVisits,transitions:1});candidates.push({column,next});
   }
   const rank=x=>strategy==='release-slots'?-x.next.state.ss.length:x.next.removed;
   const best=Math.max(...candidates.map(rank)),ties=candidates.filter(x=>rank(x)===best);choice=ties[Math.floor(random()*ties.length)];
  }
  state=choice.next.state;path.push(choice.column);steps++;
 }
 const status=ctx.rules.outcome(state,5);
 return {status,steps,progress:(ctx.total-remaining(state))/ctx.total,path,failure:status==='lose'?{remaining:remaining(state),occupied:state.ss.length,top:state.q.map(q=>q[0]??null),slots:state.ss}:null};
}
export function simulationSummary(strategy,trials,requested){
 const finished=trials.filter(t=>t.status!=='unknown'),failures=finished.filter(t=>t.status==='lose'),mean=(rows,key)=>rows.length?rows.reduce((s,t)=>s+t[key],0)/rows.length:null;
 const patterns=new Map();for(const t of failures){const key=canonical(t.failure);const item=patterns.get(key)??{count:0,state:t.failure};item.count++;patterns.set(key,item);}
 return {strategy,label:'算法策略表现，不是真实玩家通关率',requested,completed:finished.length,unknown:requested-finished.length,winRate:finished.length?finished.filter(t=>t.status==='win').length/finished.length:null,averageProgress:mean(finished,'progress'),averageFailureSteps:mean(failures,'steps'),averageOperations:mean(finished,'steps'),commonFailures:[...patterns.values()].sort((a,b)=>b.count-a.count).slice(0,5),trials};
}
export async function analyzeLevel(level,input={},options={}){
 const config=normalizeConfig(input),ctx=context(level),dataFingerprint=await fingerprint(level),budget=createBudget(config.totalBudget),cache=new Map();
 const emit=async report=>{options.onProgress?.(copy(report));if(options.yieldControl)await options.yieldControl();if(options.cancelled?.())throw Error('分析已取消');};
 let path=options.path,proofSource='current-proof';
 if(!path){proofSource='shared-solver';const proof=ctx.rules.solveLevel(ctx.initial,{budget:Math.max(1,Math.min(5000,budget.remaining-1)),capacity:5,total:ctx.total});budget.charge({visits:proof.visits,probeVisits:proof.probeVisits});if(proof.status!=='solved')throw Error(proof.status==='budget'?'通关路径搜索预算耗尽，请先用现有求解器取得证明或增大预算':'共享引擎已证明开局无解，无法回放通关路径');path=proof.path;}
 const replay=replayPath(level,path),pressure=pressureMetrics(replay.frames);
 budget.charge({transitions:path.length,probeVisits:replay.probeVisits});
 const decisions=replay.frames.slice(0,-1).map(f=>summarizeDecision({step:f.step,operations:legalOperations(ctx.rules,f.state).map(op=>({...op,status:'unknown',variants:op.initiators.map(column=>({column,status:'unknown',reason:'not-analyzed',visits:0,probeVisits:0}))}))}));
 const report={format:'animal-catcher-analysis',analysisVersion:ANALYSIS_VERSION,scoreVersion:SCORE_VERSION,level:{id:level.id,order:level.order,name:level.name,emoji:level.emoji,dataFingerprint,ruleFingerprint:ruleFingerprint(level),size:level.board.width,palette:level.palette.slice(),pixels:ctx.total,balls:level.queue.flat().length},config,proofSource,status:'partial',progress:{phase:'branches',done:0,total:decisions.length},replay,pressure,decisions,branches:branchMetrics(decisions),simulations:[],score:null,budget:{},limitations:['回放为真实引擎稳定状态，不含动画帧。瞬时峰值接口未公开；入槽占用是原子选取的槽位需求，不是动画采样。','总预算计主搜索节点、绑定探测节点和转换次数。必要证明回放先完整验证；其成本及原引擎不可切片的单次调用可能超额，随后不再启动分支或模拟工作。Worker可立即终止。','绑定联合操作只计一次；双方发起次序分别检查，详情保留各自结果。','评分基于所选通关路径及相邻合法选择，不覆盖全部可达状态；初始权重尚未用真实玩家数据校准。','评分和模拟仅解释算法表现，不等同真实玩家体验，不影响正式关卡导出。']};
 const refresh=()=>{report.branches=branchMetrics(decisions);report.score=scoreDifficulty(pressure,report.branches,config.weights);report.budget={limit:budget.limit,used:budget.used,mainVisits:budget.mainVisits,probeVisits:budget.probeVisits,transitionUnits:budget.transitionUnits,cacheHits:budget.cacheHits,overrun:Math.max(0,budget.used-budget.limit),replayProbeVisits:replay.probeVisits};};
 refresh();await emit(report);
 for(let i=0;i<decisions.length;i++){
  decisions[i]=analyzeDecision(ctx,replay.frames[i].state,i,config,budget,cache);report.progress.done=i+1;
  if(i%4===3||i===decisions.length-1){refresh();await emit(report);}
 }
 report.progress={phase:'simulations',done:0,total:config.runs*3};
 // Interleave strategies so a total budget does not silently favor a later one.
 const trials=Object.fromEntries(STRATEGIES.map(s=>[s,[]]));
 for(let trial=0;trial<config.runs;trial++)for(let k=0;k<STRATEGIES.length;k++){
  const strategy=STRATEGIES[k],seed=(config.seed+Math.imul(trial+1,2654435761)+Math.imul(k+1,2246822519))>>>0;
  trials[strategy].push({...simulateTrial(ctx,strategy,seed,budget),seed});report.progress.done++;
  if(report.progress.done%5===0){report.simulations=STRATEGIES.map(s=>simulationSummary(s,trials[s],config.runs));refresh();await emit(report);}
 }
 report.simulations=STRATEGIES.map(s=>simulationSummary(s,trials[s],config.runs));report.status='complete';report.progress.phase='complete';refresh();await emit(report);return report;
}
