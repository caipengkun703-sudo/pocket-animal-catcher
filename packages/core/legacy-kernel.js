/**
 * V0.22.9 algorithms, extracted without altering decisions.
 * advance/solve are historical planning algorithms; actual animated scheduling
 * is implemented by settle/advanceRuntime in index.js. Keep this distinction: the
 * historical algorithms also select generated queues and dynamic bond candidates.
 */
export function createLegacyKernel({size:N,levelIndex:level}) {
function exposed(a,i){if(a[i]<0)return false;for(let j=i+N;j<a.length;j+=N)if(a[j]>=0)return false;return true;}
// Find the currently exposed bottommost pixel of one column, if its color matches.
function exposedColorInColumn(a,c,x){
 for(let y=N-1;y>=0;y--){const i=y*N+x;if(a[i]>=0)return a[i]===c?i:-1;}
 return -1;
}
// Keep capturing a chosen column until exhausted/blocked, then pick the lowest
// available column globally. Ties between equal-height columns go left-to-right.
function nextColumnCapture(a,c,lockedColumn=-1){
 if(lockedColumn>=0){const i=exposedColorInColumn(a,c,lockedColumn);if(i>=0)return i;}
 let best=-1,bestY=-1;
 for(let x=0;x<N;x++){const i=exposedColorInColumn(a,c,x);if(i<0)continue;const y=Math.floor(i/N);if(y>bestY){best=i;bestY=y;}}
 return best;
}
function consume(a,c,n){let count=0,column=-1;while(count<n){const i=nextColumnCapture(a,c,column);if(i<0)break;a[i]=-1;column=i%N;count++;}return count;}
// Pure rules shared by gameplay and solver.
function topPairColumns(s,i,capacity=5){
 const a=s.q[i]?.[0];if(!a)return null;
 if(!a.bond)return s.ss.length+1<=capacity?[i]:null;
 let match=-1;
 for(let c=0;c<s.q.length;c++)if(c!==i&&s.q[c]?.[0]?.id===a.bond)match=c;
 return match>=0&&s.ss.length+2<=capacity?[i,match]:null;
}
// Pure rules shared by actual simultaneous capture and the hint/solvability solver.
function advance(state,i,capacity=5){
 const selected=topPairColumns(state,i,capacity);if(!selected)return null;
 let a=state.a.slice(),q=state.q.map(col=>col.slice()),ss=state.ss.map(t=>({...t}));
 for(let c of selected){let t=q[c].shift();ss.push({...t});}
 let moved;do{moved=false;for(let t of ss){let n=consume(a,t.c,t.n);t.n-=n;if(n)moved=true;}ss=ss.filter(t=>t.n>0);}while(moved);
 return {a,q,ss};
}
function outcome(s,capacity=5){
 if(s.a.every(v=>v<0))return 'win';
 return s.q.some((_,i)=>topPairColumns(s,i,capacity))?'play':'lose';
}
function solve(initial,budget=5000,capacity=5){
 let seen=new Set(),visits=0,cut=false;
 function dfs(s){let o=outcome(s,capacity);if(o==='win')return [];if(o==='lose')return null;
 if(++visits>budget){cut=true;return null;}
 let key=s.a.join(',')+'|'+s.q.map(col=>col.map(t=>t.id+':'+t.c+':'+t.n+':'+(t.bond||0)).join(',')).join(';')+'|'+s.ss.map(t=>t.c+':'+t.n).join(',');
 if(seen.has(key))return null;seen.add(key);
 let opts=s.q.map((col,i)=>topPairColumns(s,i,capacity)?({i,s:advance(s,i,capacity)}):null).filter(Boolean);
 opts.sort((x,y)=>x.s.ss.length-y.s.ss.length||x.i-y.i);
 for(let t of opts){let path=dfs(t.s);if(path)return [t.i,...path];if(cut)return null;}
 return null;
 }
 let path=dfs(initial);return {path,visits,status:path?'solved':cut?'unknown':'unsolvable'};
}

function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function generate(a,seed=1,difficulty=2){
  let random=rng(seed),copy=a.slice(),q=[],maxBall=(level===0?8:12);
  // Assemble a valid bottom-up capture path. Large connected runs share a ball;
  // genuinely small available runs receive 1-4 capacity balls.
  let guard=0;
  while(copy.some(v=>v>=0)&&guard++<1000){
    let counts=Array(6).fill(0),remain=Array(6).fill(0);
    copy.forEach((v,i)=>{if(v>=0){remain[v]++;if(exposed(copy,i))counts[v]++;}});
    let options=counts.map((n,c)=>({c,n,remain:remain[c]})).filter(x=>x.n);
    options.sort((a,b)=>b.n-a.n||a.remain-b.remain);
    let picked=options[Math.floor(random()*Math.min(3,options.length))];
    let c=picked.c, n=consume(copy,c,maxBall);
    if(n<=0)throw Error('capture path stalled');
    q.push({c,n});
  }
  if(copy.some(v=>v>=0))throw Error('capture path failed');
  const lanes=seq=>Array.from({length:4},(_,i)=>seq.filter((_,j)=>j%4===i));
  const validate=(candidate,path)=>{let s={a:a.slice(),q:candidate.map(x=>x.slice()),ss:[]};for(const i of path){if(!s.q[i]?.length||s.ss.length>=5)return null;s=advance(s,i);}return outcome(s)==='win'?s:null;};
  let base=q.slice(),best=lanes(base);
  base.forEach((ball,i)=>ball.id=i+1);
  let basePath=base.map((_,i)=>i%4);
  if(!validate(best,basePath))throw Error('base path invalid');
  let proof={path:basePath,status:'solved',visits:0};
  function assess(candidate,path){let s={a:a.slice(),q:candidate.map(x=>x.slice()),ss:[]},peak=0,pressure=0;
    for(let i of path){s=advance(s,i);peak=Math.max(peak,s.ss.length);pressure+=s.ss.length;}
    return {peak,pressure};}
  let metrics=assess(best,proof.path),score=m=>m.peak*120+m.pressure*2;
  // Hard-only: choose the most slot-intensive verified variant, but retain
  // the original guaranteed-solvable route if no candidate passes.
  for(let j=0;j<(level>=14?3:level>=9?8:48);j++){
    let candidate=base.slice();
    for(let k=0;k<candidate.length-1;k++)if(random()<.48){let other=Math.min(candidate.length-1,k+1+Math.floor(random()*4));[candidate[k],candidate[other]]=[candidate[other],candidate[k]];}
    candidate=lanes(candidate);
    let r=solve({a:a.slice(),q:candidate,ss:[]},12000);
    if(!r.path)continue;
    let m=assess(candidate,r.path);
    if(score(m)>score(metrics)){best=candidate;proof=r;metrics=m;}
  }
  return {q:best,proof,bondCount:0,metrics,ballCount:q.length,smallBalls:q.filter(x=>x.n<=4).length};
}

function rebalanceNetColor(queue,slots,color,count,mode=0){
 const q=queue.map(col=>col.map(b=>({...b}))), ss=slots.map(b=>b?({...b}):null);
 const queued=[];for(let col=0;col<q.length;col++)for(let row=0;row<q[col].length;row++){
  const b=q[col][row];if(b.c===color&&b.n>0)queued.push({ball:b,col,row});
 }
 // Remove redundant future balls first, keeping immediately playable balls intact.
 queued.sort((a,b)=>(mode%2? a.row-b.row:b.row-a.row)||(mode%2? a.col-b.col:b.col-a.col));
 const occupied=ss.map((ball,i)=>({ball,i})).filter(x=>x.ball?.c===color&&x.ball.n>0);
 const targets=mode>=2?[...occupied,...queued]:[...queued,...occupied];
 let remaining=count;
 for(const t of targets){if(!remaining)break;const used=Math.min(t.ball.n,remaining);t.ball.n-=used;remaining-=used;
  if(t.i!==undefined)t.ball.display=t.ball.n;
 }
 if(remaining)return null;
 const nextQ=q.map(col=>col.filter(ball=>ball.n>0));
 const nextSlots=ss.map(ball=>ball&&ball.n>0?ball:null);
 // A vanished ball cannot leave a phantom bond on its surviving partner.
 const ids=new Set(nextQ.flat().map(b=>b.id));
 for(const b of nextQ.flat())if(b.bond&&!ids.has(b.bond))delete b.bond;
 return {q:nextQ,ss:nextSlots};
}
function netTrial(grid,color,target,random=Math.random){
 const a=grid.slice(),pixels=[];
 for(let n=0;n<target;n++){
  const candidates=[];
  for(let i=0;i<a.length;i++)if(a[i]===color&&exposed(a,i))candidates.push(i);
  if(!candidates.length)break;
  const k=candidates[Math.floor(random()*candidates.length)];
  a[k]=-1;pixels.push(k);
 }
 return {a,pixels};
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

return {exposed,exposedColorInColumn,nextColumnCapture,consume,topPairColumns,advance,outcome,solve,rng,generate,rebalanceNetColor,netTrial,findBalancedNetPlan};
}
