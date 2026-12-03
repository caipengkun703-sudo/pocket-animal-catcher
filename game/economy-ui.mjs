import {confirmDialog} from '../packages/ui/confirm-dialog.mjs';
import './economy.css';
import {economyObserver} from '../packages/analytics/economy-events.mjs';
import {createSessionCommands,createRuntimeSession,rewardRecoveryMessage} from './session-commands.mjs';
import {openEconomy} from '../packages/economy/store.mjs';
import {DEFAULT_CONFIG,TOOL_NAMES,copy,rewardText} from '../packages/economy/config.mjs';
import {FINAL,reduceEconomy,energyView,milestoneView} from '../packages/economy/model.mjs';
import {createAdService} from '../packages/economy/ad-service.mjs';
import {emptyLibrary,emptyPlayer} from '../packages/operations/model.mjs';
import {planRescue,runtimeFor} from '../packages/runtime-rescue/index.mjs';
import {assertLevel} from '../packages/visible-bonds/protocol.mjs';
const $=id=>document.getElementById(id);
const el=(tag,text='',cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls});
const button=(text,fn)=>{const b=el('button',text,'economy-button');b.type='button';b.onclick=fn;return b;};
function dialog(title){const d=el('dialog','','economy-dialog');d.append(el('h2',title));document.body.append(d);return d;}
function actions(...buttons){
  const row=el('div','','confirm-actions');
  row.append(...buttons);
  return row;
}
export function confirmChallenge({restart=false,chargeable=false}={}){
  return confirmDialog(restart?'重新开始会结束当前挑战。':'退出后将结束本次挑战。',{
    title:restart?'重新开始挑战？':'退出当前挑战？',
    extra:chargeable?'退出已开始的挑战将扣除 1 点体力。':'',
    cancelLabel:'继续挑战',acceptLabel:restart?'重新开始':'退出挑战'
  });
}
export async function createEconomyUI({campaign,levels,scope,legacyStorage,onResume,onRevive,onAbandon,onUpdate,analytics,adAdapter,scheduleRefresh,fullSaveAvailable=false}){
  let store,view,testLibrary,working=false;
  const onCommit=analytics?economyObserver(analytics,campaign?.databaseName??scope):undefined;
  if(scope==='official'){
    const legacy=()=>{const raw=legacyStorage.getItem('animal-catcher-operations:animalCatcherToolsV019');if(!raw)return null;try{return JSON.parse(raw);}catch{throw Error('旧版正式道具库存无法解析，请备份后修复');}};
    store=await openEconomy({onCommit,name:campaign?.databaseName,catalogKey:campaign?.catalogKey,onlineRelease:campaign?.remote?.pointer,bundledRelease:campaign?.bundled?.pointer,otherCatalogKey:campaign?.otherCatalogKey,legacy:campaign?.expert?null:legacy});
  }else{
    const library=emptyLibrary(),config=copy(DEFAULT_CONFIG);testLibrary=library;config.energy.enabled=false;let state=null,player=emptyPlayer();
    library.entries=levels.map((level,i)=>({levelId:level.id,version:1,animalId:library.animals[0].animalId,name:level.name,sortOrder:i,enabled:true,archived:false,level}));
    for(const entry of library.entries)player.completed[entry.levelId]={animalId:entry.animalId,version:1,firstAt:new Date().toISOString()};
    store={async dispatch(action){const before=state,r=reduceEconomy(state,action,{config,library,player});state=r.state;player=r.player;const update={...r,config};onCommit?.(action,before,update);return update;},read(){return this.dispatch({type:'read'});},close(){}};
  }
  view=await store.read();
  const runtimeSession=createRuntimeSession(view.state.sessions[view.state.activeSessionId]);
  const ad=createAdService(store,adAdapter);
  const adLabel=adAdapter?.kind==='simulated'?'测试广告':'广告';
  const message=el('p','','economy-message');
  message.setAttribute('role','status');
  $('frontStart').before(message);
  const chipIds=['homeEnergy','gameEnergy'];
  for(const id of chipIds){
    $(id).onclick=()=>{
      const e=energyView(view.state,view.config);
      if(!e.enabled||e.value>=e.maximum){
        const text=e.enabled?'体力已满':'体力系统已关闭';
        message.textContent=text;$('status').textContent=text;return;
      }
      void advert('energy');
    };
  }
  async function resumeLatest(){
    if(working)return;
    try{acceptView(await store.read());const current=view.state.sessions[view.state.activeSessionId];if(!current)throw Error('挑战已在其他页面结束，请选择关卡重新挑战');runtimeSession.load(current);await onResume(session());render();}catch(e){showError(e);}
  }
  const exitSaved=button('放弃未结束挑战',()=>action(async()=>{
    const current=view.state.sessions[view.state.activeSessionId];
    if(!current||!await confirmChallenge({chargeable:current.chargeable&&current.started}))return;
    await command('finish',{status:'exited'});
    document.getElementById('settingsPage')?.close();
  }));
  document.querySelector('#settingsPage .front-panel').append(exitSaved);
  const rewards=button('图鉴收集奖励',milestoneDialog);$('collectedText').after(rewards);
  const rescueDialog=dialog('挑战受阻 · 失败救援');rescueDialog.classList.add('challenge-confirm');rescueDialog.oncancel=e=>e.preventDefault();
  function session(){return runtimeSession.session;}
  function showError(e){message.textContent=e.message;if($('status'))$('status').textContent=e.message;}
  function acceptView(next){
    // A delayed read must not replace a newer completed transaction.
    if(next.state.revision>=view.state.revision)view=next;
    const recovery=rewardRecoveryMessage(next.result);if(recovery)message.textContent=recovery;
    render();return next;
  }
  function updateStartButton(){
    const start=$('frontStart'),active=Boolean(view.state.activeSessionId);
    exitSaved.hidden=!active;
    if(active){start.textContent='继续挑战';start.disabled=false;}
    else if(start.textContent==='继续挑战')start.textContent=levels.length?'开始捕捉':'新关卡准备中';
  }
  function render(){
    const e=energyView(view.state,view.config),sec=Math.ceil(e.remainingMs/1000);
    const recovery=sec?`${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')} 后恢复1点`:'体力已满';
    for(const id of chipIds){
      const chip=$(id);
      $(id+'Value').textContent=e.enabled?`${e.value}/${e.maximum}`:'不限';
      const timer=e.enabled&&sec?recovery.split(' ')[0]:'';
      if(timer)$(id+'Value').dataset.countdown=timer;
      else delete $(id+'Value').dataset.countdown;
      chip.disabled=!e.enabled;
      chip.title=e.enabled?`补充体力 · ${recovery}`:'体力系统已关闭';
      chip.setAttribute('aria-label',e.enabled?`补充体力，当前 ${e.value}/${e.maximum}，${recovery}`:'体力不限');
    }
    updateStartButton();campaign?.acceptPlayer(view.player);onUpdate?.(view);
    if(runtimeSession.stale(view.state))showError(Error('挑战已在其他页面更新，请刷新页面后继续未结束的挑战，以恢复最新进度'));
  }
  const command=createSessionCommands(session,async a=>{runtimeSession.ensureCurrent(view.state);const next=await store.dispatch(a);runtimeSession.committed(a,next.state);acceptView(next);return next;});
  async function send(a){return acceptView(await store.dispatch(a));}
  async function action(fn){if(working)return;working=true;message.textContent='';try{return await fn();}catch(e){showError(e);}finally{working=false;render();}}
  async function advert(scene){return action(async()=>{
    const expected=session()?copy(session()):null;
    if(scene==='revive')runtimeSession.ensureCurrent(view.state);
    const r=await ad.show(scene,expected);acceptView(await store.read());
    if(r.status==='rewarded'&&scene==='revive'){
      const restored=runtimeSession.revived(expected,r.update?.result?.session,view.state);
      rescueDialog.close();await onRevive(restored);
    }
    message.textContent=r.status==='rewarded'?'完整观看，奖励已发放。':r.message??(r.status==='closed'?'已取消广告。':'广告未完成，未发放奖励。');const boardMessage=document.getElementById('status');if(boardMessage)boardMessage.textContent=message.textContent;return r;
  });}
  function closeButton(d){return button('关闭',()=>{d.close();d.remove();});}
  function offerTool(tool){
    if(working||ad.busy||!Object.hasOwn(TOOL_NAMES,tool)||view.state.inventory[tool]>0)return;
    const d=dialog('获取'+TOOL_NAMES[tool]);d.classList.add('challenge-confirm');
    const notice=el('p',TOOL_NAMES[tool]+'已用完');notice.setAttribute('role','status');
    const claim=button(adLabel+'获取 +1',async()=>{
      if(claim.disabled||working)return;
      claim.disabled=true;
      const result=await advert(tool);
      if(result?.status==='rewarded'){d.close();d.remove();}
      else{notice.textContent=message.textContent;claim.disabled=false;}
    });
    d.addEventListener('close',()=>d.remove(),{once:true});
    d.append(notice,actions(claim,closeButton(d)));d.showModal();
  }
  function presentReward(d){
    // When every milestone is disabled, native autofocus would otherwise jump
    // to the sole enabled button at the very end of the scrollable list.
    const title=d.children[0];title.tabIndex=-1;title.autofocus=true;
    d.showModal();return d;
  }
  // A reward prompt can outlive a claim made in another tab. The transaction
  // decides eligibility; refresh the view after a rejection before re-opening it.
  async function claimReward(d,control,request,reopen){
    if(working||control.disabled)return;
    control.disabled=true;
    let warning='',current=true;
    await action(async()=>{
      try{await send(request);}
      catch(error){
        warning=error.message;
        try{acceptView(await store.read());}
        catch(readError){current=false;warning+='。请刷新后检查领取记录：'+readError.message;}
        showError(new Error(warning));
      }
    });
    if(!d.open)return;
    if(current){d.close();d.remove();d=reopen();}
    if(warning){
      const notice=el('p',warning,'economy-message');
      notice.setAttribute('role','status');notice.tabIndex=-1;d.children[0].after(notice);notice.focus?.();
    }
  }
  function milestoneDialog(){const d=dialog('图鉴分类收集奖励'),library=campaign?.library??emptyLibrary();for(const m of milestoneView(view.state,view.config,library,view.player)){const row=el('div','','economy-row');row.append(el('span',`${m.name} ${m.collected}/${m.count} · ${rewardText(m.reward)}`));const b=button(m.status==='claimed'?'已领取':m.status==='locked'?'未达成':'领取奖励',()=>claimReward(d,b,{type:'milestone',id:m.id},milestoneDialog));b.disabled=m.status!=='available';row.append(b);d.append(row);}d.append(closeButton(d));return presentReward(d);}
  function showRescue(){
    const s=session();if(!s)return;const blocked=adAdapter?.unavailable?.('revive')||(adAdapter?.kind==='simulated'&&!view.config.simulatedAds?'测试广告已关闭。':'');let reason=blocked||('观看'+adLabel+'可将两颗未完成球移至救援区。');let available=s.status==='rescue-pending'&&s.revives<s.reviveLimit&&!blocked&&!runtimeSession.stale(view.state);
    if(available)try{planRescue(runtimeFor(s.level),s.runtime);}catch(e){available=false;reason=e.message;}
    rescueDialog.replaceChildren(el('h2','挑战受阻 · 失败救援'),el('p',reason),el('p',`本局复活 ${s.revives}/${s.reviveLimit} · ${s.chargeable?'放弃后扣1体力':'本关免费，不扣体力'}`));
    const revive=button('观看'+adLabel+'复活',async()=>{if(working)return;revive.disabled=true;const r=await advert('revive');if(r?.status!=='rewarded')showRescue();});revive.disabled=!available;
    const abandon=button('放弃挑战',()=>action(async()=>{await command('finish',{status:'lost'});rescueDialog.close();onAbandon();}));rescueDialog.append(actions(revive,abandon));
    if(runtimeSession.stale(view.state))rescueDialog.append(button('恢复最新挑战',async()=>{rescueDialog.close();await resumeLatest();}));
    if(!rescueDialog.open)rescueDialog.showModal();
  }
  const stopRefresh=scheduleRefresh?scheduleRefresh(render):(()=>{const timer=setInterval(render,1000);render();return ()=>clearInterval(timer);})();message.textContent=rewardRecoveryMessage(view.result);
  const backup=button('备份运营存档和奖励记录',async()=>{await action(async()=>{acceptView(await store.read());const url=URL.createObjectURL(new Blob([JSON.stringify({format:'animal-catcher-economy-backup',version:1,state:view.state,player:view.player},null,2)],{type:'application/json'})),a=el('a');a.href=url;a.download='animal-catcher-economy-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});});if(!fullSaveAvailable)document.querySelector('#settingsPage .front-panel').append(backup);
  return {
    get view(){return view;},get session(){return session();},get busy(){return working||ad.busy;},
    async begin(index,testLevel){
      if(testLevel){
        if(scope==='official')throw Error('正式挑战不能覆盖已发布关卡');
        assertLevel(testLevel);
        if(testLevel.id!==levels[index]?.id)throw Error('测试关卡ID不一致');
        testLibrary.entries[index].level=copy(testLevel);
      }
      const r=await store.dispatch({type:'begin',id:'session-'+crypto.randomUUID(),levelId:levels[index].id});runtimeSession.load(r.result.session);acceptView(r);return session();
    },
    async checkpoint(runtime,history,tool,started=false){return command('checkpoint',{runtime,history,tool,started,resolveFailure:started,operationId:tool?'use-'+crypto.randomUUID():undefined});},
    async finish(status){const r=await command('finish',{status});return r.result;},
    async fail(){const r=await command('fail');if(session().status==='rescue-pending'){showRescue();return 'pending';}return r.result.status;},
    showRescue,advert,render,offerTool,resumeLatest,updateStartButton,
    async reload(){acceptView(await store.read());},
    close(){stopRefresh();ad.cancel();store.close();},
    error:showError,
    insufficient(){const d=dialog('体力不足');d.append(el('p','需要体力的正式关卡暂不可进入。免费关卡、已通关重玩和编辑器试玩不受限制。'),button(adLabel+'补充体力',async()=>{d.close();d.remove();await advert('energy');}),closeButton(d));d.showModal();}
  };
}
