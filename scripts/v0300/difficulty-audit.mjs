import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {canonical,context,fingerprint,replayPath} from '../../packages/analysis/index.mjs';
import {verifyProof} from '../../packages/operations/model.mjs';
import {assertLevel} from '../../packages/visible-bonds/protocol.mjs';
import {canActivateDiagonal,DIAGONAL_BOND_POLICY} from '../../packages/visible-bonds/policy.mjs';
import {openStage,packStage} from '../../wechat-minigame/packed-level.mjs';
import {activationTrace} from '../visible-bonds/activation-trace.mjs';
import {inspectPairs} from '../visible-bonds/rearrange.mjs';
import {readDiagonalEntries,stem} from '../diagonal-bonds/release-entries.mjs';
import {auditUpgrade,importTypeScript} from './difficulty-audit-save.mjs';
import {sampleBondStates} from './difficulty-audit-walks.mjs';

const phase=process.argv[2]??'baseline';
assert(['baseline','candidate'].includes(phase),'Expected baseline or candidate');
const base='676624364017480945e2498ac731d2a5e0b8bbf4';
const output='docs/v0300-stage1/difficulty-v2/audit';
mkdirSync(output,{recursive:true});
const record=(name,value)=>writeFileSync(join(output,name+'.json'),JSON.stringify(value,null,2)+'\n');
const raw=p=>readFileSync(p);
const json=p=>JSON.parse(raw(p));
const digest=b=>createHash('sha256').update(b).digest('hex');
const jsonDigest=obj=>digest(canonical(obj));
const sourceFolder='campaign/v0300/stage1/levels/';
const roster='campaign/v0300/stage1/roster.json';
const old=json(roster).samples.map(s=>json(sourceFolder+s.animalId+'.json'));
const git=(args,options={})=>execFileSync('git',args,{maxBuffer:256*1024*1024,...options});

function compareBaselineFiles(paths){
  const objects=git(['cat-file','--batch'],{input:paths.map(p=>base+':'+p+'\n').join('')});
  let offset=0;
  return paths.map(path=>{
    const newline=objects.indexOf(10,offset);
    const header=objects.toString('ascii',offset,newline);
    assert.match(header,/^[a-f0-9]+ blob [0-9]+$/);
    const size=Number(header.split(' ')[2]);
    const bytes=objects.subarray(newline+1,newline+1+size);
    offset=newline+size+2;
    const bytesNow=raw(path);
    assert(bytes.equals(bytesNow),'File differs from delivered baseline: '+path);
    return {path,bytes:size,sha256:digest(bytes)};
  });
}
const formalPath=i=>i<=3?'campaign/v0251/stage1/levels/'+stem(i)+'.json':'campaign/v0262.1-diagonal/entries/'+stem(i)+'.json';
const inputs=['public/expert100-v2/release.json','public/diagonal-bonds/release.json','campaign/v0251/stage1/selection.json','packages/operations/animals.json',roster,
  ...Array.from({length:100},(_,i)=>formalPath(i+1)),
  ...Array.from({length:97},(_,i)=>'campaign/v0262.1-visible/entries/'+stem(i+4)+'.json'),
  ...old.flatMap(({animalId})=>[sourceFolder+animalId+'.json',...['metadata.json','level.png','collection.png','silhouette.png','sprite.txt'].map(n=>'assets/zoo-stage1/'+animalId+'/'+n)])];
const manifest=join(output,'baseline-files.json');
let preserved;
if(existsSync('.git') && !process.argv.includes('--use-manifest')){
  preserved=compareBaselineFiles(inputs);
  record('baseline-files',{git:base,files:preserved});
}else{
  // An exported source ZIP has no Git objects. Use the inventory captured while
  // the baseline commit was available, keeping it as an immutable input.
  const recorded=json(manifest);
  assert.equal(recorded.git,base);assert.deepEqual(recorded.files.map(f=>f.path),inputs);
  for(const {path,bytes,sha256} of recorded.files){
    const data=raw(path);assert.equal(data.length,bytes,path);assert.equal(digest(data),sha256,path);
  }
  preserved=recorded.files;
}

function capacity(level){
  const cells=Array(6).fill(0),capacity=Array(6).fill(0);
  for(const c of level.board.cells)if(c>=0)cells[c]++;
  for(const b of level.queue.flat())capacity[b.c]+=b.n;
  assert.deepEqual(cells,capacity);
  return cells;
}
const official=await readDiagonalEntries();
assert.equal(official.length,100);
const officialData=json('public/diagonal-bonds/release.json').payload.entries;
const formalRows=[];
for(const [i,entry] of official.entries()){
  const live=officialData.find(e=>e.levelId===entry.levelId);
  assert(live);assert.deepEqual(live.level,entry.level);assert.equal(live.animalId,entry.animalId);
  assertLevel(entry.level);assert(await verifyProof(entry));
  assert.equal(entry.proof.fingerprint,await fingerprint(entry.level));
  formalRows.push({order:i+1,id:entry.levelId,animalId:entry.animalId,source:formalPath(i+1),colors:capacity(entry.level),
    sha256:preserved.find(p=>p.path===formalPath(i+1)).sha256,fingerprint:entry.proof.fingerprint,winningPicks:entry.proof.path.length,slots:entry.proof.capacity,tools:entry.proof.usesTools,proofPassed:true});
}
assert.equal(new Set(formalRows.map(r=>r.animalId)).size,100);
record('formal-100',{baseline:base,verified:formalRows.length,levels:formalRows});

function immutable(level){
  const {queue,rules,...fields}=level;
  const {bondMilestones,...policy}=rules;
  const inventory=queue.flat().map(({bond,...ball})=>ball).sort((a,b)=>a.id-b.id);
  return {fields,policy,inventory};
}
function columnIsSelectable(rules,s,column){
  return !!rules.topPairColumns(s,column,5);
}
function checkJointSteps(entry,frames){
  const ctx=context(entry.level);let joint=0,oneSlotBlocks=0,noChoice=0;
  for(let i=0;i+1<frames.length;i++){
    const s=frames[i].state,op=ctx.rules.topPairColumns(s,frames[i+1].column,5);
    assert.equal(frames[i].status,'play');assert(op);
    if(!s.q.some((_,column)=>columnIsSelectable(ctx.rules,s,column)))noChoice++;
    if(op.length===2){
      joint++;
      assert.equal(s.q[op[0]][0].bond,s.q[op[1]][0].id);
      assert.equal(s.q[op[1]][0].bond,s.q[op[0]][0].id);
      assert(s.ss.length<=3);
      assert.equal(ctx.rules.topPairColumns(s,op[0],s.ss.length+1),null);
      assert.equal(ctx.rules.topPairColumns(s,op[1],s.ss.length+1),null);
      oneSlotBlocks+=2;
    }
  }
  assert.equal(noChoice,0);assert.equal(frames.at(-1).status,'win');
  return {jointPicks:joint,oneSlotRefusals:oneSlotBlocks,winningPathNonterminalStates:frames.length-1,
    forcedStallsOnProof:noChoice,everHasVerifiedContinuationOnProof:true};
}

// Without dynamic bonds, mutually blocked heads with two free slots would form a
// directed cycle of columns. Adjacent columns form a line, so that cycle contains
// two opposite-facing diagonal pairs on the same boundary in inverted row order.
function checkPresetOrder(level){
  const pairs=inspectPairs(level.queue).map(({a,b})=>a.column<b.column?[a,b]:[b,a]);
  const crossings=[];
  for(let i=0;i<pairs.length;i++)for(let j=i+1;j<pairs.length;j++){
    const [l,r]=pairs[i],[l2,r2]=pairs[j];
    if(l.column===l2.column && (l.row-l2.row)*(r.row-r2.row)<0)crossings.push([l.id,r.id,l2.id,r2.id]);
  }
  // Contract both endpoints of every authored pair into one atomic scheduling node.
  // Edges force each preceding ball in a lane to leave before the following ball.
  const nodeFor=b=>b.bond===undefined?b.id:Math.min(b.id,b.bond);
  const ids=new Set(level.queue.flat().map(nodeFor));
  const next=new Map([...ids].map(id=>[id,new Set()])),degree=new Map([...ids].map(id=>[id,0]));
  let edges=0;
  for(const lane of level.queue){
    for(let i=1;i<lane.length;i++){
      const from=nodeFor(lane[i-1]),to=nodeFor(lane[i]);
      if(next.get(from).has(to))continue;
      next.get(from).add(to);degree.set(to,degree.get(to)+1);edges++;
    }
  }
  const order=[...ids].filter(id=>degree.get(id)===0);
  for(let i=0;i<order.length;i++)for(const to of next.get(order[i])){
    degree.set(to,degree.get(to)-1);if(degree.get(to)===0)order.push(to);
  }
  const unresolved=[...ids].filter(id=>degree.get(id)>0);
  return {presetPairs:pairs.length,possibleCrossings:crossings,
    contractedGraph:{nodes:ids.size,edges,acyclic:!unresolved.length,topologicalOrder:order,unresolvedNodes:unresolved},
    staticQueueOnlyDeadlockExcluded:!level.rules.bondMilestones.length&&!crossings.length&&!unresolved.length};
}

const {GameSession}=await importTypeScript('wechat-minigame/src/session.ts');
const {CaptureTimeline}=await importTypeScript('wechat-minigame/src/capture-timeline.ts');
async function motion(entry,frames){
  const session=new GameSession([entry],new Map());assert(session.start(entry.levelId).ok);
  const timeline=new CaptureTimeline(),seen=new Map(),airborne=new Set();
  let t=0,maxSimultaneousBalls=0,parallelTurns=0,maxParticles=0;
  for(let i=0;i<entry.proof.path.length;i++){
    const before=structuredClone(session.runtime);
    const turn=session.pick(entry.proof.path[i]);assert(turn.ok,turn.message);
    const after=session.runtime,expected=frames[i+1].state;
    assert.deepEqual(after.grid,expected.a);assert.deepEqual(after.queue,expected.q);
    const balls=list=>list.filter(Boolean).map(b=>({id:b.id,c:b.c,n:b.n})).sort((a,b)=>a.id-b.id);
    assert.deepEqual(balls(after.slots),balls(expected.ss));assert.equal(after.slots.length,5);
    assert.equal(after.rescueSlots.filter(Boolean).length,0);
    for(const event of turn.events){
      assert(!seen.has(event.pixel));assert.equal(entry.level.board.cells[event.pixel],event.color);
      seen.set(event.pixel,event.ballId);
    }
    assert(timeline.pick(before,after,turn.events,t));
    let peak=0;
    while(timeline.active(t)){
      const frame=timeline.frame(after,t);
      for(const flight of frame.flights){
        assert.equal(seen.get(flight.pixel),flight.ballId);
        assert.equal(flight.color,entry.level.board.cells[flight.pixel]);airborne.add(flight.pixel);
      }
      peak=Math.max(peak,new Set(frame.flights.map(f=>f.ballId)).size);
      maxParticles=Math.max(maxParticles,frame.flights.length);t+=20;
    }
    const settled=timeline.frame(after,t);
    assert.equal(settled.flights.length,0);assert.deepEqual(settled.grid,after.grid);
    maxSimultaneousBalls=Math.max(maxSimultaneousBalls,peak);
    if(peak>=2)parallelTurns++;
  }
  assert.equal(session.outcome,'win');assert.equal(seen.size,entry.level.board.cells.filter(c=>c>=0).length);
  assert.equal(airborne.size,seen.size);assert(maxParticles<=12);
  return {source:'WeChat GameSession + CaptureTimeline under Node, 20 ms animation clock',captured:seen.size,
    pixelsSeenInFlight:airborne.size,maxConcurrentBallFlights:maxSimultaneousBalls,turnsWithConcurrentBalls:parallelTurns,
    peakVisibleParticles:maxParticles,duplicatePixels:0,engineStateMatchesAtEveryPick:true};
}

const current=phase==='candidate'?old.map(x=>json(join(process.argv.slice(3).find(a=>!a.startsWith('--'))??'campaign/v0300/difficulty-v2/selected',x.animalId+'.json'))):old;
const rows=[];
for(const [i,entry] of current.entries()){
  const source=old[i];
  assert.equal(entry.animalId,source.animalId);assert.equal(entry.levelId,source.levelId);assert.equal(entry.sortOrder,source.sortOrder);
  assert.deepEqual(immutable(entry.level),immutable(source.level));
  assert.deepEqual(openStage(packStage({level:entry.level})).level,entry.level);
  if(phase==='candidate'){assert(entry.version>source.version);assert.notEqual(entry.proof.fingerprint,source.proof.fingerprint);}
  assertLevel(entry.level);assert(await verifyProof(entry));assert.equal(entry.proof.fingerprint,await fingerprint(entry.level));
  assert.equal(entry.proof.capacity,5);assert.equal(entry.proof.usesTools,false);
  assert.equal(entry.level.rules.bondPolicy,DIAGONAL_BOND_POLICY);
  const lanes=entry.level.queue.map(lane=>lane.length);
  assert(Math.max(...lanes)-Math.min(...lanes)<=1);
  const trace=activationTrace(entry.level,entry.proof.path,canActivateDiagonal);
  const {frames}=replayPath(entry.level,entry.proof.path);
  const ctx=context(entry.level),budget=25000;
  const solution=ctx.rules.solveLevel(ctx.initial,{capacity:5,total:ctx.total,budget});
  const independent={budget,status:solution.status,verified:solution.verified,visits:solution.visits,
    path:solution.verified?solution.path:null};
  if(solution.verified)assert(ctx.rules.validateSolution(ctx.initial,solution.path,{capacity:5,total:ctx.total}).valid);
  const structure=checkPresetOrder(entry.level);
  assert.equal(structure.possibleCrossings.length,0,'Opposing static bonds can block neighboring heads');
  assert(structure.contractedGraph.acyclic,'Cycle of static bound picks in '+entry.levelId);
  rows.push({name:entry.level.name,levelId:entry.levelId,animalId:entry.animalId,oldVersion:source.version,version:entry.version,
    previous:source.proof.fingerprint,fingerprint:entry.proof.fingerprint,colors:capacity(entry.level),lanes,
    boardSha256:jsonDigest(entry.level.board),paletteSha256:jsonDigest(entry.level.palette),ballIdentitySha256:jsonDigest(immutable(entry.level).inventory),
    oldQueue:source.level.queue.map(q=>q.map(b=>b.id)),queue:entry.level.queue.map(q=>q.map(b=>b.id)),
    oldMilestones:source.level.rules.bondMilestones,milestones:entry.level.rules.bondMilestones,static:structure,
    independentSolve:independent,validity:checkJointSteps(entry,frames),randomWalks:sampleBondStates(entry.level),trace,motion:await motion(entry,frames),proof:entry.proof});
}
record(phase+'-five',{phase,baseline:base,rows});
console.log(phase,rows.map(r=>[r.levelId,r.validity.jointPicks,r.motion.maxConcurrentBallFlights]),'official proofs',formalRows.length);
const saves=await auditUpgrade(old,current);
record(phase+'-save',{phase,source:'WeChat OperationsSession and local journal, deterministic test clock',cases:saves});
if(phase==='candidate'){
  const lines=[
    '# 五个候选关卡运行结果','',
    '原 100 关均已重放原证明，232 个受检文件与四列均衡版 Git 对象字节一致。五个候选以每关 25,000 个搜索节点为独立求解预算，完整回放时逐步比对真实动画的色块归属。','',
    '| 样例 | 四列球数 | 独立求解 | 证明步数 | 联合选取 | 实际飞行像素 | 同帧最多目标球 | 随机走查局数 |',
    '|---|---|---|---:|---:|---:|---:|---:|',
    ...rows.map(r=>'| '+[r.name,r.lanes.join(' / '),r.independentSolve.verified?'验证成功':r.independentSolve.status,
      r.proof.path.length,r.validity.jointPicks,r.motion.pixelsSeenInFlight,r.motion.maxConcurrentBallFlights,r.randomWalks.runs].join(' | ')+' |'),
    '',
    '五个旧版中途存档均完成原局，重启后可读取老玩家已得收藏、体力和道具库存；新开同名关卡使用新版本和新队列。',
    '',
    '动画数据取自 Windows / Node 下实际运行的微信 GameSession 与 CaptureTimeline。随机走查只描述已执行样本。每个新旧关卡指纹、通关路径、颜色容量、绑定初次激活坐标、合法取对、视觉飞行和存档用例请见 [逐关数据](candidate-five.json) 和 [存档记录](candidate-save.json)。',''
  ];
  writeFileSync(join(output,'五关运行复验.md'),lines.join('\n'));
}
console.log('Saved collection and mid-challenge restart passed for five animals.');
