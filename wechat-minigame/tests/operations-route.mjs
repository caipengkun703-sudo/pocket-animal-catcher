// Find real UI inputs on the released level with a confirmed mixed-zone capture burst.
import assert from 'node:assert/strict';
import {readReleaseEntries} from '../build.mjs';
import {initialRuntime,runtimeFor,runtimeOutcome,planRescue,applyRescue} from '../../packages/runtime-rescue/index.mjs';
import {confirmSelection} from '../../game/capture-turn.mjs';
function selected(rules,source,total,col) {
  const choices=rules.selection(source.queue,source.slots,col);
  if(!choices?.length)return null;
  const state=structuredClone(source);
  for(const {c,row} of choices){
    const ball=state.queue[c].splice(row,1)[0];
    state.slots[state.slots.indexOf(null)]={...ball,display:ball.n,ready:false,running:false,serial:++state.serial};
  }
  return confirmSelection(rules,state,total);
}
export async function rescueInputs(){
  const [entry]=await readReleaseEntries(),level=entry.level,rules=runtimeFor(level),total=level.board.cells.filter(c=>c>=0).length;
  const first=initialRuntime(level);
  for(const prefix of [[0,0,0,0,0],[0,0,0,0,2],[0,0,0,2,0],[1,1,1,1,1],[3,3,3,3,3]]){
    let state=first;
    for(const col of prefix){const next=selected(rules,state,total,col);if(!next){state=null;break;}state=next.state;}
    if(!state||runtimeOutcome(rules,state)!=='lose')continue;
    const plan=planRescue(rules,state),queue=[{state:applyRescue(rules,state,plan),path:[]}];
    for(let i=0;i<queue.length&&i<2000;i++){
      const item=queue[i];if(item.path.length>=7)continue;
      for(let c=0;c<4;c++){
        const step=selected(rules,item.state,total,c);if(!step)continue;
        const events=step.events,path=[...item.path,c];
        if(new Set(events.map(e=>e.zone)).size===2){
          assert.equal(new Set(events.map(e=>e.pixel)).size,events.length);
          return {levelId:entry.levelId,prefix,plan:{ids:plan.ids,from:plan.from},path,events};
        }
        if(runtimeOutcome(rules,step.state)==='play')queue.push({path,state:step.state});
      }
    }
  }
  throw Error('No mixed-zone capture input sequence found on the shipped board.');
}



// Find a post-rescue continuation for the touched first-level fixture, using only original runtime decisions.
export async function rescueWinInputs(route,limit=1500){
  const [entry]=await readReleaseEntries(),level=entry.level,rules=runtimeFor(level),total=level.board.cells.filter(c=>c>=0).length;
  let initial=initialRuntime(level);
  for(const c of route.prefix)initial=selected(rules,initial,total,c).state;
  initial=applyRescue(rules,initial,planRescue(rules,initial));
  for(const c of route.path)initial=selected(rules,initial,total,c).state;
  let nodes=0;const visited=new Set();
  function search(current){
    if(++nodes>limit)return null;
    const digest=JSON.stringify([current.grid,current.queue.map(c=>c.length),current.slots,current.rescueSlots]);
    if(visited.has(digest))return null;visited.add(digest);
    const children=[];
    for(let c=0;c<4;c++){
      const step=selected(rules,current,total,c);if(!step)continue;
      const state=step.state,outcome=runtimeOutcome(rules,state);if(outcome==='win')return [c];
      if(outcome==='play')children.push({c,state,rank:state.slots.filter(Boolean).length*100-step.events.length});
    }
    for(const {c,state} of children.sort((a,b)=>a.rank-b.rank)){
      const path=search(state);if(path)return [c,...path];
    }
    return null;
  }
  const path=search(initial);assert.ok(path,'No rescue continuation found within fixture search budget');
  return {path,nodes};
}
