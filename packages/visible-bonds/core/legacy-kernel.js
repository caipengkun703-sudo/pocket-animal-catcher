// The frozen engine still owns pixel exposure, serial capture order, slot admission,
// queue generation and net capacity accounting. This adapter changes which queue
// pairs participate in a move and in the bounded dynamic/net safety probes.
export function withVisibleQueue(base,syncBonds) {
const {topPairColumns,consume,outcome,netTrial}=base;
function advance(state,i,capacity=5){
 const selected=topPairColumns(state,i,capacity);if(!selected)return null;
 let a=state.a.slice(),q=state.q.map(col=>col.map(ball=>ball.pendingBond===undefined?ball:{...ball})),ss=state.ss.map(t=>({...t}));
 for(let c of selected){let t=q[c].shift();ss.push({...t});}
 syncBonds(q,ss);
 let moved;do{moved=false;for(let t of ss){let n=consume(a,t.c,t.n);t.n-=n;if(n)moved=true;}ss=ss.filter(t=>t.n>0);}while(moved);
 return {a,q,ss};
}
function solve(initial,budget=5000,capacity=5){
 let seen=new Set(),visits=0,cut=false;
 function dfs(s){let o=outcome(s,capacity);if(o==='win')return [];if(o==='lose')return null;
 if(++visits>budget){cut=true;return null;}
 let key=s.a.join(',')+'|'+s.q.map(col=>col.map(t=>t.id+':'+t.c+':'+t.n+':'+(t.bond||(t.pendingBond?-t.pendingBond:0))).join(',')).join(';')+'|'+s.ss.map(t=>t.c+':'+t.n).join(',');
 if(seen.has(key))return null;seen.add(key);
 let opts=s.q.map((col,i)=>topPairColumns(s,i,capacity)?({i,s:advance(s,i,capacity)}):null).filter(Boolean);
 opts.sort((x,y)=>x.s.ss.length-y.s.ss.length||x.i-y.i);
 for(let t of opts){let path=dfs(t.s);if(path)return [t.i,...path];if(cut)return null;}
 return null;
 }
 let path=dfs(initial);return {path,visits,status:path?'solved':cut?'unknown':'unsolvable'};
}

function rebalanceNetColor(queue,slots,color,count,mode=0) {
 const result=base.rebalanceNetColor(queue,slots,color,count,mode);
 if (result) syncBonds(result.q,result.ss);
 return result;
}
function findBalancedNetPlan(grid,queue,slots,available,random=Math.random){
 const colors=available.slice();for(let i=colors.length-1;i>0;i--){const k=Math.floor(random()*(i+1));[colors[i],colors[k]]=[colors[k],colors[i]];}
 const target=10+Math.floor(random()*6);
 let fallback=null;
 for(const color of colors){
  const trial=netTrial(grid,color,target,random);
  if(!trial.pixels.length)continue;
  for(let mode=0;mode<4;mode++){
   const revised=rebalanceNetColor(queue,slots,color,trial.pixels.length,mode);
   if(!revised)continue;
   const attempt={color,pixels:trial.pixels,queue:revised.q,slots:revised.ss};
   if(!fallback)fallback=attempt;
   // Keep the net helpful rather than generating an avoidable five-slot deadlock.
   const proof=solve({a:trial.a,q:revised.q,ss:revised.ss.filter(Boolean).sort((a,b)=>(a.serial??0)-(b.serial??0))},8500,revised.ss.length);
   if(proof.path)return attempt;
  }
 }
 return fallback;
}

return {...base,advance,solve,rebalanceNetColor,findBalancedNetPlan};
}
