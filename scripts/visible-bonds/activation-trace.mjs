import assert from 'node:assert/strict';
import {replayPath} from '../../packages/analysis/index.mjs';
import {inspectPairs} from './rearrange.mjs';

export function activationTrace(level,path,canActivatePositions){
  const presets=new Set(inspectPairs(level.queue).map(({a,b})=>[a.id,b.id].sort((x,y)=>x-y).join('/')));
  const horizontalAfterActivation=new Set();
  const active=new Set(),observedStatic=new Set(),canceled=new Set(),dynamic=new Set(),activations=[];
  let prior=new Map();
  const {frames}=replayPath(level,path);
  for(const frame of frames){
    const positions=new Map();
    frame.state.q.forEach((col,column)=>col.forEach((b,row)=>positions.set(b.id,{...b,column,row})));
    const next=new Set();
    for(const a of positions.values()){
      assert.ok(a.pendingBond===undefined||a.bond===undefined);
      const target=a.bond??a.pendingBond;
      if(target===undefined)continue;
      const b=positions.get(target);
      assert.ok(b&&a.id!==b.id&&a.column!==b.column);
      assert.equal(a.pendingBond!==undefined?b.pendingBond:b.bond,a.id);
      if(a.id>b.id)continue;
      const k=a.id+'/'+b.id;
      if(a.pendingBond!==undefined){
        assert.equal(canActivatePositions(a,b),false);
        continue;
      }
      next.add(k);
      if(active.has(k)){
        if(a.row===b.row)horizontalAfterActivation.add(k);
        continue;
      }
      assert.ok(canActivatePositions(a,b),level.id+' unreachable activation at step '+frame.step);
      const isStatic=presets.has(k);
      if(isStatic)observedStatic.add(k);
      else{
        assert.equal(Math.min(a.row,b.row),0);assert.equal(Math.max(a.row,b.row),1);
        assert.equal(Math.abs(a.column-b.column),1);dynamic.add(k);
      }
      activations.push({step:frame.step,kind:isStatic?'static':'dynamic',ids:[a.id,b.id],positions:[[a.row,a.column],[b.row,b.column]]});
    }
    for(const [id,b] of prior){
      if(b.pendingBond===undefined||!positions.has(id)||positions.has(b.pendingBond))continue;
      assert.equal(positions.get(id).pendingBond,undefined);
      canceled.add([id,b.pendingBond].sort((a,b)=>a-b).join('/'));
    }
    for(const k of active){
      if(next.has(k))continue;
      const ids=k.split('/').map(Number);
      assert.ok(ids.every(id=>!positions.has(id)),'live pair separated at '+level.id+' step '+frame.step);
      assert.ok(ids.every(id=>frame.selected.some(b=>b.id===id)),'joint removal must match selection');
    }
    active.clear();next.forEach(k=>active.add(k));prior=positions;
  }
  assert.equal(frames.at(-1).status,'win');
  assert.equal(frames.at(-1).remainingPixels,0);
  assert.equal(observedStatic.size+canceled.size,presets.size);
  return {steps:frames.length-1,activations,pendingCanceled:[...canceled],horizontalAfterActivation:[...horizontalAfterActivation],staticActivated:observedStatic.size,dynamicActivated:dynamic.size};
}
