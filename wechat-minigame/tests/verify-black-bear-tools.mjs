import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {indexQueueBonds,assertQueueLineage} from '../../packages/runtime-rescue/queue-bonds.mjs';

const stage=JSON.parse(await readFile(new URL('../../public/expert100-v2/release.json',import.meta.url))).payload.entries.find(x=>x.sortOrder===5);
const bundle=await build({entryPoints:[fileURLToPath(new URL('../src/operations-session.ts',import.meta.url))],platform:'node',bundle:true,format:'esm',write:false});
const {OperationsSession}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const source=indexQueueBonds(stage.level.queue),results=[];
for(let seed=1;seed<=64;seed++){
  let x=seed;
  const random=()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};
  const disk=new Map(),session=new OperationsSession([stage],disk);
  assert.ok(session.start(stage.levelId).ok);
  const row={seed,nets:0,selectedWithGrab:0,undo:0,queuedBallsRemovedByNet:0,staticReferencesRetired:0};
  const check=state=>{
    const positions=indexQueueBonds(state.queue);
    assertQueueLineage(state,stage.level);
    for(const [id,p] of positions){
      const old=source.get(id);
      assert.equal(p.column,old.column);
      if(p.ball.bond!==undefined)assert.equal(p.ball.bond,old.ball.bond);
    }
    assert.equal(state.bondsActivated,0);
    return positions;
  };
  for(let n=0;n<3;n++){
    const before=check(session.runtime);
    const systemRandom=Math.random;
    let result;
    try{Math.random=random;result=session.tool('net');}finally{Math.random=systemRandom;}
    if(!result.ok)break;
    row.nets++;
    const after=check(session.runtime);
    row.queuedBallsRemovedByNet+=before.size-after.size;
    for(const [id,p] of after){
      const mate=before.get(id).ball.bond;
      if(mate!==undefined && p.ball.bond===undefined){assert.equal(after.has(mate),false);row.staticReferencesRetired++;}
    }
  }
  assert.equal(row.nets,3);
  const restored=new OperationsSession([stage],disk);
  assert.ok(restored.resume().ok);
  assert.deepEqual(restored.runtime,session.runtime);check(restored.runtime);
  assert.ok(restored.tool('grab').ok);
  for(let col=0;col<4&&!row.selectedWithGrab;col++){
    const ball=restored.runtime.queue[col][1];
    if(ball && ball.bond===undefined){
      const previous=structuredClone(restored.runtime);
      const move=restored.pick(col,1);
      if(!move.ok)continue;
      check(restored.runtime);row.selectedWithGrab++;
      assert.ok(restored.tool('undo').ok);row.undo++;
      assert.deepEqual(restored.runtime,previous);
    }
  }
  assert.equal(row.undo,1);results.push(row);
}
const totals=Object.fromEntries(Object.keys(results[0]).filter(k=>k!=='seed').map(k=>[k,results.reduce((s,r)=>s+r[k],0)]));
const report={levelId:stage.levelId,purpose:'Independent fixed-seed tool scenarios; not the planner\'s action history',totals,results};
await writeFile(new URL('../../docs/v0262.1/black-bear-tools.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(totals));

