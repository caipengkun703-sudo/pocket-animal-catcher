import {settleRuntime,activateRuntimeBonds} from '../packages/runtime-rescue/index.mjs';

// The UI has already inserted the chosen ball(s). Settle exactly this choice
// before accepting another one, even while older visual lanes are still flying.
export function confirmSelection(rules,snapshot,total){
 const {state,events}=settleRuntime(rules,snapshot);
 const binding=activateRuntimeBonds(rules,state,total);
 return {state,events,freshBondIds:binding.freshBondIds};
}
