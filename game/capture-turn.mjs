import {settleRuntime,activateRuntimeBonds} from '../packages/runtime-rescue/index.mjs';

// The UI has already inserted the chosen ball(s). Settle exactly this choice
// before accepting another one, even while older visual lanes are still flying.
export function confirmSelection(rules,snapshot,total){
 const {state,events}=settleRuntime(rules,snapshot);
 const binding=activateRuntimeBonds(rules,state,total);
 return {state,events,freshBondIds:binding.freshBondIds};
}


// Completed balls can still occupy a visual lane until their final flight ends.
export function playableSlots(slots,extraMode){
 const live=slots.map(ball=>ball&&ball.n>0?ball:null);
 if(live.length===6&&extraMode===2&&!live[5])live.pop();
 return live;
}
