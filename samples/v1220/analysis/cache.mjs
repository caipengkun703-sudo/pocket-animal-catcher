// Cache for static, tool-free puzzle analysis only. All generated proofs
// and all selected trial paths are replayed in the unmodified engine.
// A state is a suffix per queue, its promoted pairs, queues' bottommost
// grid cell in each column, and the ordered remaining slot capacities.
// The same object is used for legalOperations, both graph directions
// (initiators of a diagonal pair) and the original scoring functions.
import assert from 'node:assert/strict';
import {context} from '../../../packages/analysis/index.mjs';
import {readFileSync} from 'node:fs';
export function staticMemo(level){
 const ctx=context(level),{width:w,height:h,cells}=level.board;
 assert.equal(level.rules.bondPolicy,'visible-diagonal-v1');
 assert.equal(level.rules.bondMilestones.length,0);
 const {rules}=ctx,top=new Int16Array(w).fill(-1),prev=new Int16Array(w*h),rank=new Int16Array(w*h);
 for(let i=0;i<cells.length;i++)if(cells[i]>=0){
   const x=i%w;prev[i]=top[x];top[x]=i;rank[i]=i+w-1-2*x;
 }
 const qids=new WeakMap(),qs=new Map();
 let nextId=0;
 function initQ(q){
   const ref={id:++nextId,edges:[null,null,null,null]};
   qids.set(q,ref);
   const k=q.map(l=>l.length).join(':')+'|'+q.flatMap(l=>l.filter(b=>b.bond||b.pendingBond).map(b=>b.id+':'+(b.bond||-b.pendingBond))).join(',');
   if(qs.has(k))return qs.get(k);
   qs.set(k,q);return q;
 }
 function childQ(q,column,cols){
   const old=qids.get(q)??(initQ(q),qids.get(q));
   if(!old.edges[column]){
     const lanes=q.map((col,c)=>col.slice(cols.includes(c)?1:0).map(b=>b.pendingBond===undefined?b:{...b}));
     rules.syncBonds(lanes,[]);
     old.edges[column]=initQ(lanes);
   }
   return old.edges[column];
 }
 function remaining(s){return s.remaining??ctx.total;}
 function key(s){
   if(s.key)return s.key;
   const q=qids.get(s.q)??(initQ(s.q),qids.get(s.q));
   // For one fixed configuration, a column only loses cells from bottom
   // to top. Their current bottom indices uniquely determine the grid.
   return s.key=q.id+'|'+String.fromCharCode(...(s.front??top))+'|'+s.ss.map(b=>b.c*16+b.n).join(',');
 }
 function step(_,s,column){
   const cols=rules.topPairColumns(s,column,5);assert(cols);
   const q=childQ(s.q,column,cols),selected=cols.map(c=>s.q[c][0]);
   const ss=s.ss.map(b=>({c:b.c,n:b.n}));
   for(const b of selected)ss.push({c:b.c,n:b.n});
   const front=(s.front??top).slice();
   let removed=0;
   // Front column heights may contain holes; advance over them via prev.
   // Each search starts at the oldest slot. A run locks the same column
   // until it is exhausted or blocked, then resumes at the lowest cell.
   for(;;){
     let order=0,mask=0;
     for(let x=0;x<w;x++)if(front[x]>=0)mask|=1<<cells[front[x]];
     while(order<ss.length&&!(mask&(1<<ss[order].c)))order++;
     if(order===ss.length)break;
     const b=ss[order],color=b.c;
     while(b.n){
       let best=-1,col=-1;
       for(let x=0;x<w;x++){
         const i=front[x];
         if(i>=0&&cells[i]===color&&rank[i]>best){best=rank[i];col=x;}
       }
       if(col===-1)break;
       do {
         front[col]=prev[front[col]];removed++;b.n--;
       }while(b.n&&front[col]>=0&&cells[front[col]]===color);
     }
     if(!b.n)ss.splice(order,1);
   }
   const count=remaining(s)-removed;
   // The static policy reads the grid only for empty/nonempty and
   // remaining-count queries. Use the exact bottom indices for state keys.
   const state={q,ss,front,remaining:count,a:counts[count]};
   return {state,removed,status:rules.outcome(state,5),probeVisits:0,selected};
 }
 const counts=Array.from({length:ctx.total+1},(_,n)=>new Uint8Array(n));
 return {ctx,initial:ctx.initial,step,key,remaining};
}
// Private telemetry and memoization injected only at the existing call sites.
// The original metrics and accompanying score functions stay on disk untouched.
export async function policies(){
 const src=readFileSync('packages/difficulty-v2/metrics.mjs','utf8');
 function replaceExactly(code,from,to){
   assert.equal(code.split(from).length,2,from);
   return code.replace(from,to);
 }
 let code=src;
 for(const [a,b] of [
  ["'../analysis/index.mjs'","'"+new URL('../../../packages/analysis/index.mjs',import.meta.url).href+"'"],
  ['const lookahead=simulateLookahead(level,options);','const lookahead=simulateLookahead(options.trialBoard,options);'],
  ['const next = transition(ctx, state, column);','const next = provider.step(ctx, state, column,false);'],
  ['function stateKey(state) {','function stateKey(state) { return provider.key(state);'],
  ['const remaining = next.state.a.reduce((n, c) => n + Number(c >= 0), 0);','const remaining = provider.remaining(next.state);'],
  ['policiesSeen.add(path);','policiesSeen.add(path);optionsObserver.push(path);'],
  ['grouped, 1800','grouped, 26000'],
  ['best, 32000','best, 150000']
 ])code=replaceExactly(code,a,b);
 code+='\nexport const optionsObserver=[];let provider;export function bind(t){provider=t;optionsObserver.length=0};';
 return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}
