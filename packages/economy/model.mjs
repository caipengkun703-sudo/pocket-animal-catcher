import {TOOLS,DEFAULT_CONFIG,assertConfig,copy,ensure,integer} from './config.mjs';
import {levelAccess,completeLevel} from '../operations/model.mjs';
import {assertLevel} from '../visible-bonds/protocol.mjs';
import {indexQueueBonds,assertQueueLineage} from '../runtime-rescue/queue-bonds.mjs';
import {runtimeFor,initialRuntime,assertRuntime,settleRuntime,runtimeOutcome,planRescue,applyRescue} from '../runtime-rescue/index.mjs';

export const FINAL = ['won','lost','exited'];
export const SCENES = ['energy','revive',...TOOLS];
const keyValid=k=>typeof k==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(k)&&!['__proto__','constructor','prototype'].includes(k);
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const timestamp=v=>integer(v,0,253402300799999);
const validDay=value=>{if(!integer(value,19000101,99991231))return false;const year=Math.floor(value/10000),month=Math.floor(value/100)%100,day=value%100;const date=new Date(Date.UTC(year,month-1,day));return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day;};
export function dayKey(now){const d=new Date(now);return d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate();}
export function newEconomy(config=DEFAULT_CONFIG,now=Date.now(),legacy=null){
  assertConfig(config);ensure(timestamp(now),'时间无效');
  let migrated=null;
  if(legacy!==null){ensure(record(legacy)&&integer(legacy.undo)&&integer(legacy.extra)&&['grab','net'].every(k=>legacy[k]===undefined||integer(legacy[k])),'旧版正式道具库存损坏，请先备份并修复');migrated={undo:legacy.undo,extra:legacy.extra,grab:legacy.grab??1,net:legacy.net??1};}
  const s={format:'animal-catcher-economy',version:1,revision:0,clock:now,energy:{value:config.energy.initial,anchor:now},inventory:copy(migrated??config.initialTools),signIn:{count:0,lastDay:0},milestones:{},badges:[],ads:{},adDays:{},sessions:{},activeSessionId:null,ledger:[],migration:{from:migrated?'v0236-official-tools':'new-player',at:now}};
  s.ledger.push({id:'initial',kind:migrated?'migration':'initial-tools',at:now,tools:copy(s.inventory)});return s;
}
export function assertEconomy(s){
  ensure(record(s)&&s.format==='animal-catcher-economy'&&s.version===1&&integer(s.revision)&&timestamp(s.clock),'运营存档版本或时间无效');
  ensure(integer(s.energy?.value,0,100)&&timestamp(s.energy?.anchor)&&s.energy.anchor<=s.clock&&record(s.inventory)&&TOOLS.every(k=>integer(s.inventory[k])),'体力/库存存档无效');
  ensure(integer(s.signIn?.count)&&(s.signIn.lastDay===0||validDay(s.signIn.lastDay))&&Array.isArray(s.ledger)&&Array.isArray(s.badges),'签到或流水无效');
  ensure(record(s.migration)&&['new-player','v0236-official-tools'].includes(s.migration.from)&&timestamp(s.migration.at)&&s.migration.at<=s.clock,'库存迁移记录无效');
  for(const k of ['milestones','ads','adDays','sessions'])ensure(record(s[k]),'运营存档字段无效');
  ensure(s.badges.every(keyValid)&&new Set(s.badges).size===s.badges.length,'收藏徽章记录无效');
  const ledgerIds=new Set(),kinds=['initial-tools','migration','tool-use','ad-energy','ad-tool','milestone','sign-in','settlement','revive'];
  for(const row of s.ledger){ensure(record(row)&&typeof row.id==='string'&&row.id.length>0&&row.id.length<=220&&!ledgerIds.has(row.id)&&kinds.includes(row.kind)&&timestamp(row.at)&&row.at<=s.clock,'奖励或消耗流水无效/重复');ledgerIds.add(row.id);if(row.energy!==undefined)ensure(integer(row.energy,-100,100),'体力流水无效');if(row.tools!==undefined)ensure(record(row.tools)&&Object.keys(row.tools).every(k=>TOOLS.includes(k)&&integer(row.tools[k])),'道具奖励流水无效');if(row.kind==='tool-use')ensure(TOOLS.includes(row.tool)&&row.amount===-1&&keyValid(row.sessionId),'道具消耗流水无效');}
  ensure(ledgerIds.has('initial'),'初始发放/迁移记录缺失');
  for(const [id,v] of Object.entries(s.sessions)){
    ensure(keyValid(id)&&record(v)&&v.id===id&&keyValid(v.levelId)&&keyValid(v.animalId)&&integer(v.version,1)&&['playing','rescue-pending','revived',...FINAL].includes(v.status)&&integer(v.revision)&&integer(v.revives,0,1)&&integer(v.reviveLimit,0,1)&&v.revives<=v.reviveLimit&&['started','chargeable','usedTools'].every(k=>typeof v[k]==='boolean')&&timestamp(v.createdAt)&&v.createdAt<=s.clock,'挑战记录无效');
    assertLevel(v.level);ensure(v.level.id===v.levelId,'挑战关卡身份不一致');assertRuntime(v.runtime);const originalPositions=indexQueueBonds(v.level.queue);assertQueueLineage(v.runtime,v.level,originalPositions);ensure(v.runtime.grid.length===v.level.board.cells.length,'挑战棋盘尺寸不一致');
    ensure(Array.isArray(v.history)&&v.history.length<=20,'撤销快照无效');for(const item of v.history){assertRuntime(item);assertQueueLineage(item,v.level,originalPositions);ensure(item.grid.length===v.runtime.grid.length,'撤销棋盘尺寸不一致');}
    if(FINAL.includes(v.status))ensure(timestamp(v.settledAt)&&v.settledAt<=s.clock&&integer(v.energyCharged,0,1)&&ledgerIds.has('settle-'+id),'最终结算记录不完整');
  }
  const pending=Object.values(s.sessions).filter(v=>!FINAL.includes(v.status));
  ensure(s.activeSessionId===null?pending.length===0:keyValid(s.activeSessionId)&&pending.length===1&&pending[0].id===s.activeSessionId,'活动挑战无效');
  for(const [id,v] of Object.entries(s.milestones))ensure(keyValid(id)&&record(v)&&timestamp(v.at)&&v.at<=s.clock&&integer(v.count)&&ledgerIds.has('milestone-'+id),'图鉴奖励记录无效');
  const adCounts={};
  for(const [id,v] of Object.entries(s.ads)){
    ensure(keyValid(id)&&record(v)&&v.id===id&&SCENES.includes(v.scene)&&['loading','playing','completed','closed','load-failed','play-failed'].includes(v.state)&&timestamp(v.at)&&v.at<=s.clock&&validDay(v.day)&&typeof v.claimed==='boolean','广告奖励记录无效');
    if(v.adUnitId!==undefined)ensure(v.provider==='platform'&&typeof v.adUnitId==='string'&&/^adunit-[a-zA-Z0-9_-]{1,80}$/.test(v.adUnitId),'广告位配置无效');
    if(v.environment!==undefined)ensure(['develop','trial','release','simulated','unknown'].includes(v.environment),'广告运行环境无效');
    ensure(v.scene==='revive'?keyValid(v.sessionId)&&integer(v.sessionRevision)&&!!s.sessions[v.sessionId]:v.sessionId===null&&v.sessionRevision===null,'广告关联会话无效');
    if(v.claimed){ensure(v.state==='completed'&&timestamp(v.claimedAt)&&v.claimedAt<=s.clock&&ledgerIds.has(id),'广告奖励记录与流水不一致');if(v.scene==='energy')adCounts[v.day]=(adCounts[v.day]??0)+1;}
  }
  for(const [date,count] of Object.entries(s.adDays))ensure(validDay(Number(date))&&String(Number(date))===date&&integer(count)&&count===(adCounts[date]??0),'每日广告额度记录无效');
  ensure(Object.keys(adCounts).every(date=>s.adDays[date]===adCounts[date]),'广告额度流水缺失');
  return s;
}
export function recover(s,c,wallNow){
  ensure(timestamp(wallNow),'时间无效');
  const now=Math.max(s.clock,wallNow),e=c.energy;s.clock=now;
  s.energy.value=Math.min(e.maximum,s.energy.value);
  if(s.energy.value>=e.maximum)s.energy.anchor=now;
  else {const step=e.intervalMinutes*60000,n=Math.floor(Math.max(0,now-s.energy.anchor)/step);if(n){s.energy.value=Math.min(e.maximum,s.energy.value+n);s.energy.anchor=s.energy.value===e.maximum?now:s.energy.anchor+n*step;}}
  return now;
}
export function energyView(state,config,now=Date.now()){
  const s=copy(state);recover(s,config,now);return {...s.energy,maximum:config.energy.maximum,enabled:config.energy.enabled,remainingMs:s.energy.value>=config.energy.maximum?0:Math.max(0,config.energy.intervalMinutes*60000-(s.clock-s.energy.anchor))};
}
function reward(s,c,r,id,kind,now,badge){
  ensure(TOOLS.every(t=>integer(s.inventory[t]+(r.tools?.[t]??0))),'道具库存超出上限');
  const before=s.energy.value;s.energy.value=Math.min(c.energy.maximum,s.energy.value+(r.energy??0));if(s.energy.value===c.energy.maximum)s.energy.anchor=now;
  for(const t of TOOLS)s.inventory[t]+=r.tools?.[t]??0;
  if(r.badge&&badge&&!s.badges.includes(badge))s.badges.push(badge);
  s.ledger.push({id,kind,at:now,energy:s.energy.value-before,tools:copy(r.tools??{}),badge:r.badge?badge:null});
}
export function milestoneView(s,c,library,player){return library.categories.flatMap(category=>{
  const ids=new Set(library.animals.filter(a=>a.categoryId===category.categoryId&&player.unlocked[a.animalId]).map(a=>a.animalId));
  return c.milestones.map(m=>{const id=category.categoryId+'-'+m.count;return {id,categoryId:category.categoryId,name:category.name,count:m.count,collected:ids.size,reward:copy(m.reward),status:s.milestones[id]?'claimed':ids.size>=m.count?'available':'locked'};});
});}
export function reduceEconomy(source,action,{config=DEFAULT_CONFIG,library,player,now=Date.now(),legacy=null,playtest=null}){
  assertConfig(config);const s=source?copy(assertEconomy(source)):newEconomy(config,now,legacy);const effective=recover(s,config,now),day=dayKey(now);let p=copy(player),result={};
  const session=()=>{const v=s.sessions[action.sessionId];ensure(v,'挑战会话不存在');return v;};
  const active=()=>{const v=session();ensure(s.activeSessionId===v.id&&!FINAL.includes(v.status),'挑战已结束或不是当前会话');if(action.expectedRevision!==undefined)ensure(v.revision===action.expectedRevision,'挑战已在其他页面更新，请恢复最新进度');return v;};
  const finalize=(v,status)=>{
    if(FINAL.includes(v.status))return {alreadySettled:true,status:v.status};
    // Capture completion is already committed before its visual effects finish.
    // Leaving during those effects cannot turn a proven win into a paid failure.
    if(runtimeOutcome(runtimeFor(v.level),v.runtime)==='win')status='won';
    let record={recorded:false,newAnimal:false};
    if(status==='won'){ensure(runtimeOutcome(runtimeFor(v.level),v.runtime)==='win','尚未通过共享引擎通关');try{record=completeLevel(library,p,v,{result:'win',usedTools:v.usedTools,now:new Date(effective).toISOString()},!!playtest&&v.testFreeChoice===true);p=record.player;}catch(e){record={...record,warning:e.message};}}
    const charge=v.chargeable&&(status==='lost'||status==='exited'&&v.started);
    const energyBefore=s.energy.value;
    if(charge){if(s.energy.value>=config.energy.maximum)s.energy.anchor=effective;s.energy.value=Math.max(0,s.energy.value-1);}
    v.history=[]; // A settled session cannot be undone or resumed. Keep its result, board and receipts.
    v.status=status;v.settledAt=effective;v.energyCharged=charge?1:0;v.revision++;s.activeSessionId=null;
    s.ledger.push({id:'settle-'+v.id,kind:'settlement',at:effective,sessionId:v.id,status,energy:charge?-1:0,energyBefore,energyAfter:s.energy.value,policy:v.energyPolicy??(v.chargeable?'chargeable':'protected')});
    return {...record,status,energyCharged:v.energyCharged};
  };
  const failConfirmed=v=>{
    if(v.status==='rescue-pending')return {session:copy(v)};
    if(v.revives>=v.reviveLimit)return finalize(v,'lost');
    v.status='rescue-pending';v.revision++;return {session:copy(v)};
  };
  const claimAd=ad=>{
    ensure(ad,'广告流水不存在');if(ad.claimed)return {alreadyClaimed:true};
    ensure(ad.state==='completed','只有完整观看才能领取奖励');
    ensure(config.simulatedAds||ad.provider==='platform','测试广告已关闭');let claimResult={};
    if(ad.scene==='energy'){
      ensure(day===ad.day&&day>=Math.max(0,...Object.keys(s.adDays).map(Number)),'广告跨日或日期回退，请重试');ensure((s.adDays[day]??0)<config.energy.adDailyLimit,'今日体力广告额度已用完');
      reward(s,config,{energy:config.energy.adAmount},ad.id,'ad-energy',effective);s.adDays[day]=(s.adDays[day]??0)+1;
    }else if(ad.scene==='revive'){
      const v=s.sessions[ad.sessionId];ensure(v&&s.activeSessionId===v.id&&v.status==='rescue-pending'&&v.revision===ad.sessionRevision&&v.revives<v.reviveLimit,'复活广告已过期');
      const rules=runtimeFor(v.level);v.runtime=applyRescue(rules,v.runtime,planRescue(rules,v.runtime));v.revives++;v.status='revived';v.revision++;s.ledger.push({id:ad.id,kind:'revive',at:effective,sessionId:v.id});claimResult={session:copy(v)};
    }else reward(s,config,{tools:{[ad.scene]:1}},ad.id,'ad-tool',effective);
    ad.claimed=true;ad.claimedAt=effective;delete ad.rewardError;return claimResult;
  };
  switch(action.type){
    case 'read': {
      result={recoveredRewards:[],unavailableRewards:[]};
      for(const ad of Object.values(s.ads))if(ad.state==='completed'&&!ad.claimed){
        if(!ad.rewardError)try{claimAd(ad);result.recoveredRewards.push(ad.id);}catch(e){ad.rewardError=e.message;}
        if(ad.rewardError)result.unavailableRewards.push({id:ad.id,message:ad.rewardError});
      }
      break;
    }
    case 'begin': {
      if(s.activeSessionId){result={session:copy(s.sessions[s.activeSessionId]),resumed:true};break;}
      ensure(keyValid(action.id)&&!s.sessions[action.id],'挑战ID无效或重复');
      const entries=levelAccess(library,p),index=entries.findIndex(e=>e.levelId===action.levelId),e=entries[index];ensure(e&&(e.accessible||playtest?.anyLevel),'关卡未开放');
      const chargeable=config.energy.enabled&&index>=config.energy.protectedLevels&&!p.completed[e.levelId];ensure(!chargeable||s.energy.value>0,'体力不足，免费关卡仍可挑战');
      const v={id:action.id,levelId:e.levelId,animalId:e.animalId,version:e.version,level:copy(e.level),revision:0,status:'playing',started:false,chargeable,energyPolicy:!config.energy.enabled?'disabled':index<config.energy.protectedLevels?'intro':p.completed[e.levelId]?'replay':'chargeable',revives:0,reviveLimit:config.reviveLimit,usedTools:false,createdAt:effective,runtime:initialRuntime(e.level),history:[]};
      if(playtest?.anyLevel)v.testFreeChoice=true;
      s.sessions[v.id]=v;s.activeSessionId=v.id;result={session:copy(v)};break;
    }
    case 'checkpoint': {
      const v=active();ensure(['playing','revived'].includes(v.status),'请先处理失败救援');
      assertRuntime(action.runtime);ensure(action.runtime.grid.length===v.level.board.cells.length,'棋盘尺寸不一致');
      const runtime=settleRuntime(runtimeFor(v.level),action.runtime).state;assertRuntime(runtime);
      if(action.tool==='extra')ensure(!s.ledger.some(row=>row.kind==='tool-use'&&row.sessionId===v.id&&row.tool==='extra'),'每局只能增加一次槽位');
      if(action.tool){ensure(TOOLS.includes(action.tool)&&s.inventory[action.tool]>0,'道具库存不足');ensure(keyValid(action.operationId),'道具操作ID无效');ensure(!s.ledger.some(x=>x.id===action.operationId),'道具操作已执行');s.inventory[action.tool]--;v.usedTools=true;s.ledger.push({id:action.operationId,kind:'tool-use',tool:action.tool,amount:-1,at:effective,sessionId:v.id});}
      v.runtime=runtime;v.history=copy(action.history??v.history).slice(-20);v.started=v.started||!!action.started;v.revision++;
      result=action.resolveFailure && runtimeOutcome(runtimeFor(v.level),runtime)==='lose'
        ?failConfirmed(v):{session:copy(v)};
      break;
    }
    case 'fail': {
      const recorded=session();
      if(FINAL.includes(recorded.status)){result={alreadySettled:true,status:recorded.status};break;}
      const v=active();ensure(runtimeOutcome(runtimeFor(v.level),v.runtime)==='lose','引擎尚未确认失败');
      result=failConfirmed(v);break;
    }
    case 'finish': {
      const v=session();if(FINAL.includes(v.status)){result={alreadySettled:true,status:v.status};break;}
      active();ensure(['won','lost','exited'].includes(action.status),'终局状态无效');
      if(action.status==='lost')ensure(v.status==='rescue-pending'||runtimeOutcome(runtimeFor(v.level),v.runtime)==='lose','不能把进行中的挑战标记失败');
      result=finalize(v,action.status);break;
    }
    case 'sign-in': throw Error('此奖励已停用');
    case 'milestone': {
      const m=milestoneView(s,config,library,p).find(m=>m.id===action.id);ensure(m?.status==='available','收集数量不足或奖励已领取');
      reward(s,config,m.reward,'milestone-'+m.id,'milestone',effective,m.categoryId+'-collector');s.milestones[m.id]={at:effective,count:m.collected};result={reward:m.reward};break;
    }
    case 'ad-begin': {
      ensure(action.provider==='platform'||config.simulatedAds,'测试广告已关闭');ensure(SCENES.includes(action.scene)&&keyValid(action.id)&&!s.ads[action.id],'广告场景或流水ID无效');
      if(action.scene==='energy'){ensure(s.energy.value<config.energy.maximum,'体力已满');ensure(day>=Math.max(0,...Object.keys(s.adDays).map(Number)),'本地日期回退，广告额度暂停');ensure((s.adDays[day]??0)<config.energy.adDailyLimit,'今日广告补充体力次数已用完');}
      let v;if(action.scene==='revive'){v=active();ensure(v.status==='rescue-pending'&&v.revives<v.reviveLimit,'本局无法再次复活');planRescue(runtimeFor(v.level),v.runtime);}
      const receipt={id:action.id,scene:action.scene,challengeId:action.sessionId??null,provider:action.provider==='platform'?'platform':'simulated',state:'loading',at:effective,day,sessionId:v?.id??null,sessionRevision:v?.revision??null,claimed:false};
      if(action.adUnitId!==undefined)receipt.adUnitId=action.adUnitId;
      if(action.environment!==undefined)receipt.environment=action.environment;
      s.ads[action.id]=receipt;result={receipt:copy(receipt)};break;
    }
    case 'ad-state': {
      const ad=s.ads[action.id];ensure(ad,'广告流水不存在');
      if(ad.state===action.state){result={receipt:copy(ad),duplicate:true};break;}
      ensure(!ad.claimed,'广告奖励已发放');
      ensure(ad.state==='loading'&&['playing','load-failed','play-failed','closed'].includes(action.state)||ad.state==='playing'&&['completed','closed','play-failed'].includes(action.state),'广告状态转换非法');
      ad.state=action.state;if(action.state!=='playing')ad.finishedAt=effective;result={receipt:copy(ad)};break;
    }
    case 'ad-claim': {
      result=claimAd(s.ads[action.id]);break;
    }
    default:throw Error('未知运营操作');
  }
  s.revision++;assertEconomy(s);return {state:s,player:p,result};
}
