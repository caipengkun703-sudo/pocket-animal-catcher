import {recover} from '../economy/model.mjs';

export function economyObserver(service, economyName) {
  const adSessions=new Map();
  return function committed(action, before, update) {
    const {state,result,config}=update;
    const s=state.sessions[action.sessionId] ?? state.sessions[state.activeSessionId] ?? null;
    const emit=(type,params,session,key)=>service.record(type,params,session,key);
    if(before){
      // Use the same clock clamp and cap calculation as the successful transaction.
      const projected={clock:before.clock,energy:{...before.energy}};
      recover(projected,config,state.clock);
      const amount=projected.energy.value-before.energy.value;
      if(amount>0)emit('energy_recover',{reason:'natural',amount},null,
        'clock-'+economyName+'-'+before.revision+'-'+before.energy.anchor);
    }
    if(action.type==='begin'&&!result.resumed){
      const entered=result.session;
      const previous=Object.values(before?.sessions??{}).at(-1);
      emit('level_enter',{},entered,'begin');
      if(previous?.levelId===entered.levelId)emit('level_retry',{previousSessionId:previous.id},entered,'retry');
    }
    if(action.type==='fail'&&s&&before?.sessions[s.id]?.status!=='rescue-pending'){
      emit('level_fail',{rescueOffered:s.status==='rescue-pending',revives:s.revives},s,'attempt-'+s.revives);
    }
    if(!result.alreadySettled && (action.type==='finish'||action.type==='fail') && s){
      if(result.status==='won'){
        emit('level_win',{usedTools:s.usedTools,revives:s.revives},s,'won');
        if(result.newAnimal&&['official','internal'].includes(service.scope))
          emit('animal_unlock',{animalId:s.animalId},s,'first-'+s.animalId);
      }else if(result.status==='exited')emit('challenge_exit',{started:s.started},s,'exit');
    }
    if(action.type==='ad-begin'||action.type==='ad-state'){
      const receipt=result.receipt;
      if(!receipt||receipt.provider==='platform'||result.duplicate)return;
      if(action.type==='ad-begin'&&s&&!['won','lost','exited'].includes(s.status)){
        adSessions.set(receipt.id,{id:s.id,levelId:s.levelId,version:s.version});
      }
      const adContext=adSessions.get(receipt.id)??state.sessions[receipt.sessionId]??null;
      const ad={adId:receipt.id,scene:receipt.scene,simulated:true};
      const type={loading:'ad_start',completed:'ad_complete',closed:'ad_cancel','load-failed':'ad_fail','play-failed':'ad_fail'}[receipt.state];
      if(type)emit(type, type==='ad_fail'?{...ad,stage:receipt.state}:ad, adContext,receipt.id);
      if(['closed','load-failed','play-failed'].includes(receipt.state))adSessions.delete(receipt.id);
    }
    for(const entry of state.ledger.slice(before?.ledger.length??0)) {
      const context=state.sessions[entry.sessionId]??adSessions.get(entry.id)??null;
      if(entry.kind==='settlement')service.settled?.(context);
      if(entry.kind==='tool-use')emit('tool_use',{tool:entry.tool},context,entry.id);
      if(entry.kind==='revive')emit('revive',{revives:context.revives},context,entry.id);
      if(entry.kind==='settlement' && entry.energy<0)
        emit('energy_spend',{amount:-entry.energy,reason:entry.status},context,entry.id);
      if(entry.energy>0)
        emit('energy_recover',{amount:entry.energy,reason:entry.kind},context,entry.id);
      if(entry.kind==='revive'||entry.kind.startsWith('ad-'))adSessions.delete(entry.id);
    }
  };
}
