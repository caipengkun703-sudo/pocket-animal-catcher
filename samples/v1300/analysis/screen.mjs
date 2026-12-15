// Candidate-only checks, never issue a certificate. A known path seeds
// positive hits. All other branches are explored using the Stage2.2 static
// cache. Limits remain unknown. Formal scores always use native analyzeLevel.
import {staticMemo} from '../../v1220/analysis/cache.mjs';
import {legalOperations, summarizeDecision,branchMetrics,pressureMetrics} from '../../../packages/analysis/index.mjs';
import assert from 'node:assert/strict';
export function screen(level,path,frames){
 const tree=staticMemo(level),{ctx}=tree;
 const solved=new Map(); let visits=0;
 const next=(state,column)=>tree.step(ctx,state,column);
 const chain=[tree.initial];
 for(const column of path){
  solved.set(tree.key(chain.at(-1)),1);
  chain.push(next(chain.at(-1),column).state);
 }
 assert.equal(ctx.rules.outcome(chain.at(-1),5),'win');
 function solve(root,budget=850){
   let remaining=budget;
   function visit(node){
     if(node.status!=='play')return +(node.status==='win');
     const {state}=node,key=tree.key(state);
     if(solved.has(key))return solved.get(key);
     if(remaining--<=0)return -1;
     visits++;
     const options=[];
     for(const op of legalOperations(ctx.rules,state))for(const c of op.initiators){
       const child=next(state,c);
       if(child.status==='win'){solved.set(key,1);return 1;}
       if(child.status==='play')options.push(child);
     }
     options.sort((a,b)=>a.state.ss.length-b.state.ss.length||b.removed-a.removed);
     let partial=false;
     for(const child of options){
       const val=visit(child);
       if(val===1){solved.set(key,1);return 1;}
       if(val===-1)partial=true;
     }
     if(partial)return -1;
     solved.set(key,0);return 0;
   }
   return visit(root);
 }
 const decisions=path.map((_,step)=>{
   const state=chain[step];
   const operations=legalOperations(ctx.rules,state).map(op=>{
     let status='failure';
     for(const col of op.initiators){
       const node=next(state,col);
       const sol=solve(node);
       if(sol===1){status='solvable';break;}
       if(sol===-1)status='unknown';
       if(sol===0&&node.status==='play'&&status!=='unknown')status='unsolvable';
     }
     return {...op,status};
   });
   return summarizeDecision({step,operations});
 });
 const rows=[];
 for(const op of legalOperations(ctx.rules,tree.initial)){
   const state=next(tree.initial,op.initiators[0]).state;
   for(const op2 of legalOperations(ctx.rules,state)){
     const status=solve(next(state,op2.initiators[0]),1800);
     rows.push({actions:[op.key,op2.key],status:status===1?'win':status===0?'dead':'unknown'});
   }
 }
 return {decisions,branches:branchMetrics(decisions),pressure:pressureMetrics(frames),visits,
  openings:{ratio:rows.filter(r=>r.status==='win').length/rows.length,rows}};
}
