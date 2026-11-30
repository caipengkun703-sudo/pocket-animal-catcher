import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {dirname} from 'node:path';
import {canonical,context,STRATEGIES,simulateTrial,transition} from '../../packages/analysis/index.mjs';
import {createHash} from 'node:crypto';
export const read=p=>JSON.parse(readFileSync(p,'utf8'));
export function write(p,value){mkdirSync(dirname(p),{recursive:true});const tmp=p+'.'+process.pid+'.tmp';writeFileSync(tmp,JSON.stringify(value)+'\n');renameSync(tmp,p);}
export const stem=n=>String(n).padStart(3,'0');
export const digest=v=>createHash('sha256').update(canonical(v)).digest('hex');
export const base=read('campaign/v0251/baseline/release-v0250.json').payload.entries.slice().sort((a,b)=>a.sortOrder-b.sortOrder);
export const SEEDS={search:25101401,holdout:18421993};
export const derived=(seed,n)=>(seed+Math.imul(n,65537))>>>0;
export function invariant(old,l){
 const {queue,...other}=l,{queue:prior,...fixed}=old;assert.deepEqual(other,fixed);
 const sorted=q=>q.flat().slice().sort((a,b)=>a.id-b.id);
 assert.deepEqual(sorted(queue),sorted(prior));
}
export function simulatePolicies(level,seed,runs,strategies=STRATEGIES){
 const ctx=context(level);let cache=new WeakMap(),entries=0;
 // Successors of an identical object and initiating column are deterministic.
 // Discarding this cache changes neither transitions nor the random sequence.
 const traversal={initial:ctx.initial,step:(ctx,state,column)=>{
   let children=cache.get(state);if(!children){if(entries>=7000){cache=new WeakMap();entries=0;}children=[];cache.set(state,children);entries++;}
   return children[column]??=transition(ctx,state,column);
 }};
 return strategies.map(strategy=>{
   const k=STRATEGIES.indexOf(strategy);assert.notEqual(k,-1);let wins=0,steps=0;
   for(let t=0;t<runs;t++){
     const trial=simulateTrial(ctx,strategy,(seed+Math.imul(t+1,2654435761)+Math.imul(k+1,2246822519))>>>0,undefined,traversal);
     assert.ok(['win','lose'].includes(trial.status));wins+=Number(trial.status==='win');steps+=trial.steps;
   }
   return {strategy,runs,wins,winRate:wins/runs,meanSteps:steps/runs};
 });
}
export function targets(n){
 const brackets=[[5,15,25,.70,.95],[10,20,30,.50,.80],[20,25,40,.35,.60],[40,35,50,.20,.40],[60,40,55,.15,.30],[80,45,60,.08,.20],[90,50,65,.05,.15],[99,55,70,.02,.1],[100,65,80,.01,.05]];
 const [,a,b,c,d]=brackets.find(t=>n<=t[0]);return {score:[a,b],rate:[c,d]};
}
