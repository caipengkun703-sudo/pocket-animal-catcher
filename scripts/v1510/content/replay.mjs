import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {context,replayPath} from '../../../packages/analysis/index.mjs'
import {canActivateDiagonal} from '../../../packages/visible-bonds/index.mjs'
import {pixelStats} from '../../../packages/editor-model/index.js'
import {digest,readStage51Proof,readFrozenIndex} from './index.mjs'

// Import the real WeChat client session into Node. This runs the runtime's
// selection and settlement code without loading native I/O, ads or the app.
export async function gameSession(entries){
  const src=fileURLToPath(new URL('../../../wechat-minigame/src/session.ts',import.meta.url))
  const result=await build({entryPoints:[src],bundle:true,write:false,format:'esm',platform:'node'})
  const module=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))
  return new module.GameSession(entries,new Map())
}

const live=slots=>slots.filter(Boolean).sort((a,b)=>(a.serial??0)-(b.serial??0)).map(({id,c,n})=>({id,c,n}))

function compareTurn(session,frame){
  const state=session.runtime
  assert.deepEqual(state.grid,frame.state.a)
  assert.deepEqual(state.queue,frame.state.q)
  assert.deepEqual(live(state.slots),live(frame.state.ss))
  assert.equal(session.outcome,frame.status)
  assert.equal(state.slots.length,5)
  assert.equal(state.extraMode,0)
  assert.deepEqual(state.rescueSlots,[null,null])
}

// Check activation geometry only at first activation. A later horizontal
// alignment caused by normal queue advancement is intentional.
function checkBonds(level,frames,proof){
  const seen=new Set(),chosen=new Set()
  const activations=[],selected=[]
  const {rules}=context(level)
  for(const f of frames){
    const queue=f.state.q
    for(const [column,lane] of queue.entries()){
      for(const [row,b] of lane.entries()){
        if(!b.bond||b.bond<b.id||seen.has(b.id))continue
        const col=queue.findIndex(q=>q.some(c=>c.id===b.bond))
        assert(col>=0)
        const other=queue[col].findIndex(c=>c.id===b.bond)
        assert.equal(queue[col][other].bond,b.id)
        assert(canActivateDiagonal({column,row},{column:col,row:other}))
        seen.add(b.id)
        activations.push({step:f.step,ids:[b.id,b.bond],positions:[[column,row],[col,other]]})
      }
    }
    if(f.selected.length===2){
      const prev=frames[f.step-1].state
      const columns=rules.topPairColumns(prev,f.column,5)
      const freeBefore=5-prev.ss.length
      const ids=f.selected.map(b=>b.id),key=Math.min(...ids)
      assert(seen.has(key)&&!chosen.has(key)&&freeBefore>=2)
      assert.deepEqual(columns.map(c=>prev.q[c][0].id),ids)
      chosen.add(key)
      selected.push({step:f.step,columns,ids,freeBefore})
    }
  }
  assert.deepEqual({activations,selected},proof.bonds)
  return {activations:activations.length,doublePicks:selected.length}
}

export function checkLevel(stage,row,session){
  const proof=readStage51Proof(row),{level}=stage
  const {colors,total,balanced,balls}=pixelStats(level)
  assert(balanced&&colors.every(n=>n>0))
  assert.deepEqual([level.rules.slotCapacity,level.rules.queueColumns,level.rules.visibleRows],[5,4,3])
  assert.deepEqual([level.board.width,level.board.height,level.palette],[row.width,row.height,row.palette])
  const q=level.queue.flat()
  assert.equal(new Set(q.map(b=>b.id)).size,q.length)
  assert.deepEqual(colors,level.palette.map((_,c)=>q.reduce((s,b)=>s+(b.c===c?b.n:0),0)))
  assert.deepEqual([colors,total,balls],[row.colors,row.pixels,row.balls])
  const pairs=q.filter(b=>b.bond!=null&&b.id<b.bond).map(b=>[b.id,b.bond]).sort((a,b)=>a[0]-b[0])
  const bindings={policy:level.rules.bondPolicy??null,milestones:level.rules.bondMilestones,pairs}
  const hashes={fingerprint:digest(level),queueSha256:digest(level.queue),bindingsSha256:digest(bindings),boardSha256:digest(level.board)}
  for(const [k,v] of Object.entries(hashes))assert.equal(v,row[k])
  assert.deepEqual([proof.capacity,proof.ad,proof.rescue,proof.usesTools],[5,false,false,false])
  assert.equal(proof.fingerprint,hashes.fingerprint)
  const {frames}=replayPath(level,proof.path)
  assert.deepEqual(JSON.parse(JSON.stringify(frames)),proof.frames)
  const peak=Math.max(...frames.map(f=>f.pressure.allocationOccupancy))
  assert(peak<=5)
  const {activations,doublePicks}=checkBonds(level,frames,proof)
  const steps=proof.path.length
  assert.deepEqual([steps,peak,activations,doublePicks],[row.steps,row.peak,row.activations,row.doublePicks])
  assert.deepEqual([steps,peak,steps+doublePicks],[proof.steps,proof.peak,balls])
  assert.equal(frames.at(-1).remainingPixels,0)
  assert.equal(frames.at(-1).status,'win')

  assert(session.start(stage.levelId).ok)
  compareTurn(session,frames[0])
  const pixels=new Set()
  let parallelTurns=0
  for(const [i,column] of proof.path.entries()){
    const turn=session.pick(column)
    assert(turn.ok,row.id+' step '+(i+1))
    compareTurn(session,frames[i+1])
    if(new Set(turn.events.map(e=>e.ballId)).size>1)parallelTurns++
    for(const event of turn.events){
      assert.equal(event.zone,'normal')
      assert(!pixels.has(event.pixel))
      assert.equal(level.board.cells[event.pixel],event.color)
      pixels.add(event.pixel)
    }
  }
  assert.equal(pixels.size,total)
  assert(session.firstCatch&&session.outcome==='win')
  assert.equal(session.stats.collected.at(-1),stage.animalId)
  assert.equal(session.stats.completed.at(-1),stage.levelId)
  return {order:stage.sortOrder,levelId:stage.levelId,animalId:stage.animalId,name:stage.name,categoryId:stage.categoryId,categoryOrder:stage.categoryOrder,
    version:stage.version,V2:stage.V2,label:stage.label,...hashes,sourceSha256:row.data.sha256,proofSha256:row.proof.sha256,
    paletteCounts:colors,pixels:total,balls,activations,doublePicks,steps,frames:frames.length,peak,parallelTurns,
    remaining:frames.at(-1).remainingPixels,verdict:session.outcome}
}

export async function replayAll(entries){
  const frozen=readFrozenIndex()
  assert.equal(entries.length,210)
  const session=await gameSession(entries)
  const inventory={...session.stats.inventory}
  const rows=entries.map((entry,i)=>checkLevel(entry,frozen.levels[i],session))
  assert.deepEqual(session.stats.inventory,inventory)
  assert.equal(session.stats.completed.length,210)
  assert.equal(session.stats.collected.length,210)
  const sum=k=>rows.reduce((s,r)=>s+r[k],0)
  const summary=Object.fromEntries(['steps','frames','pixels','balls','activations','doublePicks','parallelTurns','remaining'].map(k=>[k,sum(k)]))
  summary.peak=Math.max(...rows.map(r=>r.peak))
  summary.wins=rows.filter(r=>r.verdict==='win').length
  return {rows,summary}
}
