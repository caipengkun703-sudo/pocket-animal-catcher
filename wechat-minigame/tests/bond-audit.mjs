// An independent observer. All moves, choices, absorption and dynamic generation come from the shipping rules.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
const root=fileURLToPath(new URL('../../',import.meta.url));
const out=resolve(root,'docs/v0262.1');
const source=resolve(process.env.BOND_AUDIT_ROOT||root);
const from=p=>import(pathToFileURL(join(source,p)).href);
// Historical screenshot reconstruction uses its original queue, also when invoked from a later checkout.
const {readAcceptedEntries:readReleaseEntries}=await import('../../scripts/visible-bonds/release-entries.mjs');
const {assertLevel}=await from('packages/level-format/index.js');
const {runtimeFor,initialRuntime,runtimeOutcome}=await from('packages/runtime-rescue/index.mjs');
const {confirmSelection}=await from('game/capture-turn.mjs');
const hex=text=>createHash('sha256').update(text).digest('hex');
const write=(name,data)=>writeFile(join(out,name),JSON.stringify(data,null,2)+'\n');
function index(q){
  const ids=new Map();
  for(const [col,list] of q.entries())for(const [row,ball] of list.entries()){
    assert(!ids.has(ball.id),'duplicate ID '+ball.id);
    ids.set(ball.id,{id:ball.id,col:col+1,row:row+1,mate:ball.bond??null});
  }
  return ids;
}
function pairs(q){
  const ids=index(q),result=[];
  for(const a of ids.values()){
    if(a.mate===null)continue;
    const b=ids.get(a.mate);
    assert.ok(b&&b.id!==a.id&&b.mate===a.id&&b.col!==a.col,JSON.stringify({a,b}));
    if(a.id<b.id)result.push([a,b]);
  }
  return result;
}
function choose(r,s,col){
  const refs=r.selection(s.queue,s.slots,col);
  assert.ok(refs?.length);
  const picked=refs.map(p=>s.queue[p.c][p.row]);
  if(picked[0].bond){
    assert.equal(picked.length,2);
    assert.equal(picked[0].bond,picked[1].id);
    assert.equal(picked[1].bond,picked[0].id);
    assert.notEqual(refs[0].c,refs[1].c);
    assert(refs.every(p=>p.row===0));
    assert.ok(s.slots.filter(b=>!b).length>=2);
  }else assert.equal(picked.length,1);
  for(const p of refs){
    const i=s.slots.indexOf(null);
    assert(i>=0);
    const [ball]=s.queue[p.c].splice(p.row,1);
    s.slots[i]={...ball,display:ball.n,ready:false,running:false,serial:++s.serial};
  }
  return picked.map(b=>b.id);
}
function step(r,s,col,total){
  const picked=choose(r,s,col);
  const turn=confirmSelection(r,s,total);
  const links=pairs(turn.state.queue);
  if(turn.freshBondIds.length){
    const [id,mate]=turn.freshBondIds;
    const pair=links.find(([a,b])=>a.id===Math.min(id,mate)&&b.id===Math.max(id,mate));
    assert.ok(pair,'new pair not found');
    const [a,b]=pair;
    assert.equal(Math.abs(a.col-b.col),1);
    assert.deepEqual([a.row,b.row].sort(),[1,2]);
    assert.equal(turn.state.bondsActivated,s.bondsActivated+1);
    assert.ok(turn.state.bondsActivated<=r.milestones.length);
  }
  return {turn,picked,links};
}
function levelAudit(entry){
  const level=assertLevel(entry.level),rules=runtimeFor(level);
  const staticPairs=pairs(level.queue),selected=new Map();
  let state=initialRuntime(level),events=0;
  const total=state.grid.filter(v=>v>=0).length;
  for(const [k,c] of entry.proof.path.entries()){
    const {turn,picked}=step(rules,state,c,total);
    state=turn.state;
    if(picked.length===2)selected.set(picked.slice().sort((x,y)=>x-y).join('-'),k+1);
    events+=turn.freshBondIds.length/2;
  }
  assert.equal(runtimeOutcome(rules,state),'win');
  const rows=staticPairs.map(([a,b])=>{
    const proofStep=selected.get(a.id+'-'+b.id);
    assert(proofStep);
    return {a,b,simultaneousProofStep:proofStep};
  });
  return {order:entry.sortOrder,levelId:entry.levelId,animalId:entry.animalId,fingerprint:entry.proof.fingerprint,
    queueSha256:hex(JSON.stringify(level.queue)),staticPairs:rows,dynamicActivations:events,steps:entry.proof.path.length,won:true};
}
async function reproduce(e){
  const r=runtimeFor(e.level),start=initialRuntime(e.level),total=start.grid.filter(v=>v>=0).length;
  // From the image: 11 fewer queued balls, original column tails and the four visible slots.
  const {cells}=JSON.parse(await readFile(join(out,'phone-board.json'),'utf8'));
  let matchBoard=true;
  const target=[3,26,13,38],removed=[2,5,3,1],seen=new Set();
  function find(state,actions){
    const used=state.queue.map((q,c)=>start.queue[c].length-q.length);
    if(used.some((n,i)=>n>removed[i]))return;
    if(used.every((n,i)=>n===removed[i])){
      if((!matchBoard||state.grid.every((v,i)=>v===cells[i]))&&total-state.grid.filter(c=>c>=0).length===74&&
         JSON.stringify(state.slots.map(b=>b?[b.c,b.n]:null))===JSON.stringify([[3,9],[3,9],[1,10],[1,10],null])&&
         state.queue.every((col,i)=>col[0].id===target[i]))return {state,actions};
      return;
    }
    const key=JSON.stringify([state.grid,state.queue.map(q=>q.length),state.slots.map(b=>b?[b.id,b.n,b.serial]:null)]);
    if(seen.has(key))return;
    seen.add(key);
    for(let col=0;col<4;col++){
      if(!r.selection(state.queue,state.slots,col))continue;
      const {turn,picked}=step(r,structuredClone(state),col,total);
      const result=find(turn.state,[...actions,{column:col+1,ids:picked}]);
      if(result)return result;
    }
  }
  let witness=find(start,[]);
  if(!witness){matchBoard=false;seen.clear();witness=find(start,[]);}
  assert(witness,'Could not reproduce phone indicators using normal play');
  const {state,actions}=witness,remainingQueue=pairs(state.queue);
  const map=index(state.queue);
  const slots=state.slots.map(b=>b?{id:b.id,color:b.c,remaining:b.n}:null);
  // Enumerate all continuations from this observed board, independently of the solver.
  const continuations=[];
  function visit(current,columns){
    const status=runtimeOutcome(r,current);
    if(status!=='play'){continuations.push({columns,status});return;}
    for(let c=0;c<4;c++){
      const choice=r.selection(current.queue,current.slots,c);
      if(!choice||c!==Math.min(...choice.map(p=>p.c)))continue;
      visit(step(r,structuredClone(current),c,total).turn.state,[...columns,c+1]);
    }
  }
  visit(state,[]);
  const solution=r.solveLevel({a:state.grid,q:state.queue,ss:state.slots.filter(Boolean).sort((a,b)=>a.serial-b.serial)},{capacity:5,total,budget:30000});
  return {levelId:e.levelId,order:e.sortOrder,animalId:e.animalId,pixels:total,removed:74,unselected:state.queue.flat().length,
    stateEvidence:'One reachable route matching the visible rows, slot colors/capacities and capture count. The original user input history is unknown.',
    actions,slots,identicalScreenCells:state.grid.filter((v,i)=>v===cells[i]).length,visible:state.queue.map(q=>q.slice(0,3).map(b=>map.get(b.id))),remainingQueue,
    screenshotColumn:[26,34].map(id=>({ball:map.get(id),partner:map.get(map.get(id).mate)})),
    dynamicThresholds:r.milestones,board:state.grid,allNormalContinuations:continuations,solutionFromThisState:{status:solution.status,visited:solution.visits,
    continuationColumns:solution.path?.map(c=>c+1)??null}};
}
function simulate(entry){
  const runs=100,rule=runtimeFor(entry.level),base=initialRuntime(entry.level),total=base.grid.filter(x=>x>=0).length;
  const row={levelId:entry.levelId,order:entry.sortOrder,games:[],turns:0,wins:0,losses:0,dynamicActivations:0,jointPicks:0};
  for(let trial=0;trial<runs;trial++){
    const seed=(0x261021+entry.sortOrder*1009+trial)>>>0,random=rule.rng(seed);
    let s=structuredClone(base),n=0,status,activations=0,joints=0;
    const actions=[];
    // Uniform legal play, plus varied proof prefixes to exercise late-game milestones.
    const prefix=trial%4===0?Math.floor(random()*entry.proof.path.length):0;
    pairs(s.queue);
    while((status=runtimeOutcome(rule,s))==='play'){
      const options=[];
      for(let c=0;c<4;c++){
        const choice=rule.selection(s.queue,s.slots,c);
        if(choice?.length&&choice[0].c===Math.min(...choice.map(p=>p.c))) options.push(c);
      }
      assert.ok(options.length);
      const col=n<prefix?entry.proof.path[n]:options[Math.floor(random()*options.length)];
      const {turn,picked}=step(rule,s,col,total);
      if(picked.length===2)joints++;
      if(turn.freshBondIds.length)activations++;
      actions.push(col);s=turn.state;n++;
      assert(n<=entry.level.queue.flat().length);
    }
    assert(['lose','win'].includes(status));
    row.games.push({seed,prefix,turns:n,status,dynamicActivations:activations,jointPicks:joints,trace:hex(actions.join(''))});
    row.turns+=n;row[status==='win'?'wins':'losses']++;row.dynamicActivations+=activations;row.jointPicks+=joints;
  }
  return row;
}
if(!isMainThread){
  const all=await readReleaseEntries();
  for(const i of workerData)parentPort.postMessage(simulate(all[i]));
}else{
  await mkdir(out,{recursive:true});
  const entries=await readReleaseEntries(),baseline=process.argv.includes('--baseline');
  if(process.argv.includes('--simulate')){
    const n=4,rows=[];
    const work=Array.from({length:n},(_,idx)=>new Promise((ok,bad)=>{
      const w=new Worker(new URL(import.meta.url),{workerData:entries.map((_,i)=>i).filter(i=>i%n===idx)});
      w.on('message',row=>{rows.push(row);if(rows.length%10===0)console.log(rows.length+' / 100 levels simulated');});
      w.on('error',bad);w.on('exit',code=>code?bad(Error('Worker exit '+code)):ok());
    }));
    await Promise.all(work);
    rows.sort((a,b)=>a.order-b.order);
    assert.equal(rows.length,100);
    const totals={};for(const k of ['turns','wins','losses','jointPicks','dynamicActivations'])totals[k]=rows.reduce((s,r)=>s+r[k],0);
    assert.equal(totals.wins+totals.losses,10000);
    await writeFile(join(out,baseline?'baseline-games.ndjson':'simulation-games.ndjson'),rows.flatMap(row=>row.games.map(g=>JSON.stringify({levelId:row.levelId,...g}))).join('\n')+'\n');
    await write(baseline?'simulation-baseline.json':'simulation.json',{seeds:'0x261021 + order * 1009 + trial, trial 0..99',games:10000,totals,violations:[],
      levels:rows.map(({games,...r})=>r),scope:'Deterministic 5-slot choices, no tools. Positions of dynamic pairs are checked at creation, column/identity invariants after every choice.'});
    console.log(totals);
  }else{
    const rows=entries.map(levelAudit);
    await write(baseline?'static-baseline.json':'static-final.json',{rows,violations:[],pairs:rows.reduce((s,r)=>s+r.staticPairs.length,0)});
    await write(baseline?'black-bear-original.json':'black-bear-fixed.json',await reproduce(entries[4]));
    console.log('Audited 100 levels, replayed every static pair; matched the black bear screenshot.');
  }
}
