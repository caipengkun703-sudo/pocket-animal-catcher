import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {context,pressureMetrics,replayPath,branchMetrics,summarizeDecision,scoreDifficulty} from '../../packages/analysis/index.mjs';
import {assertLevel} from '../../packages/level-format/index.js';
import {emptyLibrary,emptyPlayer,backupArchivedPackage,readArchivedPackage,verifyProof,completeLevel,sha} from '../../packages/operations/model.mjs';
import {confirmCaptures} from '../../game/capture-animation.mjs';
import {artwork,artBase,animals,num,root,read,write} from './art.mjs';
const base='campaign/expert100/';

export function verifyParallel(level,path){
  const ctx=context(level);
  let state=ctx.initial;
  const used=new Set(),picked=new Set(),events=[];
  let multi=0,pairs=0;
  for(const [step,col] of path.entries()){
    const expected=ctx.rules.advanceRuntime(state,col),queue=structuredClone(state.q);
    assert.ok(expected);
    const occupied=state.ss.map(b=>({...b})),padded=[...occupied,...Array(5-occupied.length).fill(null)];
    const choice=ctx.rules.selection(queue,padded,col);
    assert.ok(choice&&choice.length<=5-occupied.length);
    let serial=Math.max(0,...occupied.map(b=>b.serial));
    for(const sel of choice){
      const ball=queue[sel.c].shift();assert.ok(!picked.has(ball.id));picked.add(ball.id);
      occupied.push({...ball,serial:++serial,ready:true,running:false});
    }
    if(choice.length===2)pairs++;
    const grid=state.a.slice(),captures=confirmCaptures(ctx.rules,grid,occupied);
    for(const event of captures){assert.ok(!used.has(event.pixel));used.add(event.pixel);assert.equal(state.a[event.pixel],event.color);}
    if(new Set(captures.map(e=>e.ballId)).size>1)multi++;
    const survivors=occupied.filter(b=>b.n);
    assert.deepEqual(grid,expected.a);assert.deepEqual(survivors,expected.ss);
    assert.deepEqual(queue,expected.q);
    const binding=ctx.rules.activateBonds({grid,queue,slots:[...survivors,...Array(5-survivors.length).fill(null)],total:ctx.total,
      bondsActivated:state.bondsActivated,bondTrySignature:state.bondTrySignature});
    if(binding.activated)events.push({step,ids:binding.freshBondIds});
    state={a:grid,q:queue,ss:survivors,bondsActivated:binding.bondsActivated,bondTrySignature:binding.bondTrySignature};
  }
  assert.equal(ctx.rules.outcome(state,5),'win');assert.equal(used.size,ctx.total);
  assert.equal(picked.size,level.queue.flat().length);
  return {steps:path.length,multiBallCaptureSteps:multi,uniquePixels:used.size,boundActions:pairs,dynamicEvents:events};
}

export async function validateItem(n){
  const stem=num(n),l=assertLevel(read(base+'levels/'+stem+'.json')),r=read(base+'reports/'+stem+'.json');
  const art=await artwork(r.designNumber,r.art.endsWith('/large.png')?'large':'medium');
  assert.deepEqual(art,read(base+'art/'+stem+'.json'));assert.deepEqual(l.board,art.board);assert.deepEqual(l.palette,art.palette);
  assert.equal(l.order,n);assert.equal(l.id,'expert-'+art.animalId);assert.equal(r.animalId,art.animalId);
  const minBalls=art.counts.reduce((s,c)=>s+Math.ceil(c/(n===1?8:12)),0);
  assert.equal(l.queue.flat().length,minBalls);assert.equal(r.balls,minBalls);
  const staticPairs=l.queue.flat().filter(b=>b.bond).length/2;assert.equal(staticPairs,r.staticPairs);
  if(n<=3)assert.equal(staticPairs+l.rules.bondMilestones.length,0);else assert.ok(staticPairs>=2&&staticPairs+l.rules.bondMilestones.length<=3);
  const ctx=context(l),p=ctx.rules.solveLevel(ctx.initial,{capacity:5,total:ctx.total,budget:5000});
  assert.equal(p.verified,true);assert.deepEqual(p.path,r.proof.path);await verifyProof({proof:r.proof,level:l});
  const replay=replayPath(l,p.path),pressure=pressureMetrics(replay.frames);assert.deepEqual(pressure,r.analysis.pressure);
  const branches=branchMetrics(r.analysis.decisions.map(d=>summarizeDecision(d)));
  assert.deepEqual(branches,r.analysis.branches);assert.deepEqual(scoreDifficulty(pressure,branches),r.analysis.score);
  const parallel=verifyParallel(l,p.path);assert.deepEqual(parallel.dynamicEvents,r.dynamicEvents);assert.equal(parallel.boundActions,staticPairs+r.dynamicEvents.length);
  assert.equal(r.simulations.length,3);for(const s of r.simulations){assert.equal(s.runs,1000);assert.equal(s.winRate,s.wins/s.runs);}
  const wins=r.simulations.map(s=>s.winRate),coverage=branches.coverage;
  const flags=[...(coverage<.9?['insufficient-coverage']:[]),...(r.analysis.score.rating!=='专家'?['score-below-expert']:[]),
    ...(branches.uniqueCorrectNodes<10?['unique-decisions-below-10']:[]),...(pressure.highPressureRatio<.30?['pressure-below-30pct']:[]),
    ...r.simulations.filter((s,k)=>s.winRate>[.01,.05,.1][k]).map(s=>s.strategy+'-win-rate')];
  assert.deepEqual(flags,r.misses);
  // At least one continuation wins at every proof state; at most four choices.
  // Known-risk denominator is bounded below by 90% for any published rating.
  const upper=25.2+30*(.75/.9)+20+10*Math.min(1,p.path.length/100)+10*parallel.boundActions/p.path.length;
  return {number:stem,id:l.id,animalId:art.animalId,name:art.name,category:art.category,displayNumber:art.displayNumber,
    tier:r.designTier,challenge:r.challenge,pixels:art.pixels,colorCount:6,minDeltaE00:art.minDeltaE00,balls:minBalls,staticPairs,dynamicPairs:r.dynamicEvents.length,
    score:r.analysis.score.value,rating:r.analysis.score.rating,coverage,steps:p.path.length,uniqueDecisions:branches.uniqueCorrectNodes,
    highPressure:pressure.highPressureRatio,stablePeak:pressure.peakOccupancy*5,allocationPeak:pressure.allocationPeak,
    randomWinRate:wins[0],releaseSlotsWinRate:wins[1],removePixelsWinRate:wins[2],runsPerStrategy:1000,scoreUpperBound:Math.ceil(upper),
    designNumber:r.designNumber,queueSeed:r.queueSeed,seed:r.seed,simulationSeed:r.simulationSeed,solver:p.status,replay:'win',acceptance:r.acceptance,misses:flags,attempts:r.attempts.length,parallel};
}
export async function release(){
  const rows=[],library=emptyLibrary();
  for(let n=1;n<=100;n++){
    const row=await validateItem(n),stem=num(n),l=read(base+'levels/'+stem+'.json'),r=read(base+'reports/'+stem+'.json');
    const a=library.animals.find(v=>v.animalId===row.animalId),files=animals.find(x=>x.animalId===a.animalId).files;
    for(const type of ['collection','silhouette']){
      const bytes=fs.readFileSync(new URL(artBase+files[type],root)),assetId=a.animalId+'-'+type;
      library.assets[assetId]={assetId,sha256:await sha(bytes),dataUrl:'data:image/png;base64,'+bytes.toString('base64')};
      if(type==='collection')a.image=assetId;else a.silhouette={mode:'asset',assetId};
    }
    // Reconstruct this immutable historical snapshot with its original rule marker and proof.
    const e={levelId:l.id,name:l.name,animalId:a.animalId,sortOrder:n,enabled:true,archived:false,version:1,level:l,proof:r.proof,analysisSummary:{score:row.score,rating:row.rating,coverage:row.coverage,fingerprint:r.proof.fingerprint,version:r.analysis.score.version}};
    library.entries.push(e);rows.push(row);
    if(n%10===0)console.log('validated',n-9,n);
  }
  assert.equal(new Set(rows.map(r=>r.animalId)).size,100);assert.equal(new Set(rows.map(r=>r.id)).size,100);
  const pack=await backupArchivedPackage(library),checked=await readArchivedPackage(pack);
  let player=emptyPlayer();
  for(const e of checked.entries){
    const played=completeLevel(checked,player,e,{result:'win',usedTools:false});
    assert.equal(played.newAnimal,true);assert.ok(played.player.unlocked[e.animalId]);player=played.player;
  }
  assert.equal(Object.keys(player.unlocked).length,100);
  write('public/expert100/release.json',pack);
  write(base+'management.json',rows);
  write(base+'not-met.json',rows.filter(r=>r.misses.length).map(({number,name,score,misses})=>({number,name,score,misses})));
  console.log('100 levels, pictures, proofs, parallel event replays and album mappings verified.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await release();
