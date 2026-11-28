/** Serialise local checkpoints without weakening cross-tab revision checks. */
export function createSessionCommands(getSession,send){
  let tail=Promise.resolve();
  return (type,fields={})=>{
    const sessionId=getSession()?.id;
    const run=tail.then(()=>{
      const current=getSession();
      if(!current||current.id!==sessionId)throw Error('挑战会话已切换，旧操作已取消');
      return send({...fields,type,sessionId,expectedRevision:current.revision});
    });
    tail=run.catch(()=>{});return run;
  };
}

/** The revision belongs to the board actually loaded by this page, not to an
 * unrelated inventory/read response. Only a committed board command or an
 * explicit restoration may advance it. */
export function createRuntimeSession(initial=null){
  let loaded=initial?structuredClone(initial):null;
  const load=session=>{loaded=session?structuredClone(session):null;return loaded;};
  const stale=state=>!!loaded&&(!state.sessions[loaded.id]||state.sessions[loaded.id].revision!==loaded.revision);
  const ensureCurrent=state=>{if(stale(state))throw Error('挑战已在其他页面更新，请刷新页面后继续未结束的挑战，以恢复最新进度');};
  return {
    get session(){return loaded;},load,stale,ensureCurrent,
    committed(action,state){
      if(!loaded||action.sessionId!==loaded.id||action.expectedRevision!==loaded.revision)throw Error('挑战会话已切换，旧操作已取消');
      return load(state.sessions[loaded.id]);
    },
    revived(expected,receipt,state){
      if(!loaded||loaded.id!==expected.id||loaded.revision!==expected.revision||
        !receipt||receipt.id!==expected.id||receipt.revision!==expected.revision+1||receipt.status!=='revived'||
        state.activeSessionId!==receipt.id||state.sessions[receipt.id]?.revision!==receipt.revision)
        throw Error('复活结果已过期，请刷新页面后继续未结束的挑战，以恢复最新进度');
      return load(state.sessions[receipt.id]);
    }
  };
}

export function rewardRecoveryMessage(result={}){
  const messages=[];
  if(result.recoveredRewards?.length)messages.push(`已恢复 ${result.recoveredRewards.length} 笔完整观看广告的奖励。`);
  if(result.unavailableRewards?.length)messages.push(`有 ${result.unavailableRewards.length} 笔广告奖励无法恢复：${[...new Set(result.unavailableRewards.map(r=>r.message))].join('；')}。`);
  return messages.join(' ');
}
