import {DEFAULT_CONFIG,assertConfig,rewardText,type EconomyConfig} from '../../packages/economy/config.mjs';
import {
  dayKey,energyView,milestoneView,newEconomy,reduceEconomy,type EconomyResult,type ChallengeRecord,type AdReceipt,
} from '../../packages/economy/model.mjs';
import {emptyLibrary,emptyPlayer,type Library} from '../../packages/operations/model.mjs';
import {runtimeFor,runtimeOutcome,planRescue,type RuntimeState,type CaptureEvent} from '../../packages/runtime-rescue/index.mjs';
import {GameSession,SAVE_KEY,parseSave,accepted,rejected,type ActionResult,type GameEntry,type SaveStorage,type PlayerStats,type Tool} from './session';
import {trialHistory} from './trial-report';
import {SaveJournal,type OperationsSave} from './operations-save';
import {challengeFingerprint,contentJournal,importContentSave} from './content-save';
import type {EconomyPresentation} from './view-model';

type Settled=OperationsSave['settlements'][string];
interface CatalogAnimal {animalId:string;categoryId:string;category:string;name:string;displayNumber:number;caption:string}
interface Options {content210?:boolean;legacyFingerprints?:Record<string,string>;catalogAnimals?:readonly CatalogAnimal[];reviewAnimals?:readonly (GameEntry&{name:string;caption:string;displayNumber:number})[];onRescueSettlement?:(s:Settled,ad:AdReceipt)=>void;onAdRecovery?:(phase:'closed'|'rewarded',ad:AdReceipt,challenge:Settled|undefined)=>void;config?:EconomyConfig;now?:()=>number;makeId?:()=>string}
const defaultId=()=> 'wx-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+(++serial).toString(36);
let serial=0;
const message=(e:unknown)=>e instanceof Error?e.message:String(e);
type Action=Record<string,unknown>;
function initial(config:EconomyConfig,now:number):OperationsSave {
  return {version:2,player:emptyPlayer(),economy:newEconomy(config,now),settlements:{},reviveAds:{},legacyCompleted:[],legacyCollected:[]};
}
function readLegacy(entries:readonly GameEntry[],storage:SaveStorage,preserve=false) {
  let unreadable=false;
  const read=(key:string)=>{try{return storage.get(key);}catch{unreadable=true;return undefined;}};
  const primary=read(SAVE_KEY),backup=read(SAVE_KEY+'.previous');
  if(unreadable&&preserve)throw Error('旧存档读取失败');
  for(const raw of [primary,backup])if(raw){
    let save;
    try{save=parseSave(raw,entries);}catch{continue;}
    if(preserve&&!save.active&&JSON.parse(raw).active)throw Error('旧棋盘需要原版继续');
    return {save,recovered:raw!==primary};
  }
  if(primary||backup||unreadable)throw Error('旧存档及备份无法读取，原数据已保留。');
}

/** Gameplay still uses the existing platform-neutral pick/tool implementation.
 * The web reducer commits its runtime, inventory, settlement and collection together. */
export class OperationsSession<T extends GameEntry=GameEntry> extends GameSession<T> {
  readonly config:EconomyConfig;

  private readonly now:()=>number;
  private readonly makeId:()=>string;
  private readonly library:Library;
  private readonly review:boolean;
  private readonly content210:boolean;
  private readonly legacyFingerprints:Record<string,string>;
  private unlocked=new Set<string>();
  private readonly journal:SaveJournal;
  private readonly onRescueSettlement:Options['onRescueSettlement'];
  private data:OperationsSave;
  private blocked=false;
  private playerStats:PlayerStats;
  private viewCache?:{revision:number;second:number;view:EconomyPresentation};
  constructor(entries:readonly T[],storage:SaveStorage,options:Options={}){
    super(entries,storage,false);
    this.config=assertConfig(structuredClone(options.config??{...DEFAULT_CONFIG,simulatedAds:false}));

    this.now=options.now??Date.now;this.makeId=options.makeId??defaultId;
    this.content210=options.content210===true;
    this.legacyFingerprints=options.legacyFingerprints??{};
    this.journal=this.content210?contentJournal(storage):new SaveJournal(storage);
    this.onRescueSettlement=options.onRescueSettlement;
    this.library=emptyLibrary();
    this.review=!!options.reviewAnimals;
    if(options.reviewAnimals){
      this.library.categories=[{categoryId:'zoo',name:'动物园动物',sortOrder:5}];
      this.library.animals=options.reviewAnimals.map(a=>({animalId:a.animalId,categoryId:'zoo',name:a.name,displayNumber:a.displayNumber,sortOrder:a.displayNumber,description:a.caption,enabled:true,image:null,silhouette:{mode:'alpha',assetId:null}}));
    }
    if(options.catalogAnimals && !this.review){
      const known=new Set(this.library.animals.map(a=>a.animalId));
      for(const a of options.catalogAnimals){
        if(known.has(a.animalId))continue;
        if(!this.library.categories.some(c=>c.categoryId===a.categoryId)){
          this.library.categories.push({categoryId:a.categoryId,name:a.category,sortOrder:this.library.categories.length+1});
        }
        this.library.animals.push({animalId:a.animalId,categoryId:a.categoryId,name:a.name,displayNumber:a.displayNumber,
          sortOrder:a.displayNumber,description:a.caption,enabled:true,image:null,silhouette:{mode:'alpha',assetId:null}});
        known.add(a.animalId);
      }
    }
    this.library.entries=entries.map((entry,i)=>({...entry,name:entry.level.name,sortOrder:i+1,enabled:true,archived:false,proof:null,analysisSummary:null}));
    this.data=initial(this.config,this.now());
    this.playerStats={completed:[],collected:[],inventory:this.economy.inventory};
    try{
      if(this.content210){
        const {save,recovered}=importContentSave(storage,this.journal,this.entries,this.legacyFingerprints,()=>{
          this.migrate(storage);
          return this.data;
        });
        this.data=save;
        if(recovered)this.notice='已从上一份有效运营存档恢复进度。';
      }else{
        const saved=this.journal.read();
        if(saved)this.data=saved;
        else this.migrate(storage);
      }
      const interrupted=Object.values(this.economy.ads).filter(ad=>ad.state==='loading'||ad.state==='playing');
      const recovered=this.apply([...interrupted.map(ad=>({type:'ad-state',id:ad.id,state:'closed'})),{type:'read'}]);
      if(options.onAdRecovery){
        const report=(phase:'closed'|'rewarded',id:string)=>{
          const ad=this.economy.ads[id];
          if(!ad)return;
          const challenge=ad.challengeId ? this.economy.sessions[ad.challengeId]??this.data.settlements[ad.challengeId] : undefined;
          try{options.onAdRecovery?.(phase,ad,challenge);}catch{/* Reporting cannot prevent save recovery. */}
        };
        for(const ad of interrupted)report('closed',ad.id);
        for(const id of recovered.recoveredRewards??[])report('rewarded',id);
      }
      // Older builds could persist a terminal board before the final animation frame.
      const pending=this.challenge;
      if(pending && pending.status!=='rescue-pending' && runtimeOutcome(runtimeFor(pending.level),pending.runtime)==='lose'){
        this.apply([{type:'fail',sessionId:pending.id,expectedRevision:pending.revision}]);
      }
      if(this.journal.recovered)this.notice='已从上一份有效运营存档恢复进度。';
    }catch(e){
      this.blocked=true;
      this.notice=this.content210?'进度暂不可用，已保留存档。请重启重试，勿清除数据。':message(e);
    }
    this.syncStats();
  }
  private migrate(storage:SaveStorage){
    const legacy=readLegacy(this.entries,storage,this.content210);
    if(!legacy)return;
    const {stats,active}=legacy.save,now=this.now(),when=new Date(now).toISOString();
    this.data.economy=newEconomy(this.config,now,stats.inventory);
    const byAnimal=new Map(this.entries.map(e=>[e.animalId,e]));
    const byLevel=new Map(this.entries.map(e=>[e.levelId,e]));
    for(const id of stats.completed){
      const e=byLevel.get(id);
      if(e)this.data.player.completed[id]={animalId:e.animalId,version:e.version,firstAt:when};
      else this.data.legacyCompleted.push(id);
    }
    for(const id of stats.collected){
      const e=byAnimal.get(id);
      if(e)this.data.player.unlocked[id]={levelId:e.levelId,firstAt:when};
      else this.data.legacyCollected.push(id);
    }
    if(active){
      const id=this.makeId();
      const update=reduceEconomy(this.economy,{type:'begin',id,levelId:active.levelId},this.context());
      const challenge=update.state.sessions[id];
      challenge.runtime=active.state;challenge.history=active.history;
      challenge.started=active.state.serial>0||active.history.length>0||active.state.extraMode!==0;
      this.data.economy=update.state;
    }
    if(legacy.recovered)this.notice='已从旧版备份恢复进度。';
  }
  get recoveryRequired(){return this.blocked;}
  override isUnlocked(id:string){
    if(this.review)return this.entries.some(e=>e.levelId===id);
    return this.content210?!this.blocked&&this.unlocked.has(id):super.isUnlocked(id);
  }
  private context(player=this.data.player,challenge?:ChallengeRecord){
    let library=this.library;
    // The old V2 active board is verified at load. Pin just this settlement,
    // never the next challenge, and retain the normal access checks.
    if((this.review||this.content210) && challenge){
      const current=library.entries.find(e=>e.levelId===challenge.levelId);
      if(current && current.enabled && !current.archived && current.animalId===challenge.animalId &&
          challenge.level.id===current.levelId && challenge.version<current.version){
        const pinned={...current,version:challenge.version,level:challenge.level};
        library={...library,entries:library.entries.map(e=>e===current?pinned:e)};
      }
    }
    return {playtest:this.review?{anyLevel:true}:undefined,library,config:this.config,player,now:this.now()};
  }
  private syncStats(){
    const next=this.data.player;
    const completed=[...Object.keys(next.completed),...this.data.legacyCompleted],collected=[...Object.keys(next.unlocked),...this.data.legacyCollected];
    const before=this.playerStats;
    if(this.content210&&(!this.unlocked.size||before.completed.length!==completed.length||
      completed.some((id,i)=>id!==before.completed[i]))){
      // Match the reducer's levelAccess, including non-contiguous historical replays.
      this.unlocked.clear();
      let prefix=true;
      for(const entry of this.entries){
        const done=Object.prototype.hasOwnProperty.call(next.completed,entry.levelId);
        if(done||prefix)this.unlocked.add(entry.levelId);
        prefix=prefix&&done;
      }
    }
    this.playerStats={inventory:this.economy.inventory,
      completed:completed.length===before.completed.length&&completed.every((v,i)=>v===before.completed[i])?before.completed:completed,
      collected:collected.length===before.collected.length&&collected.every((v,i)=>v===before.collected[i])?before.collected:collected};
  }
  get hasFormalProgress(){return (this.content210&&this.blocked)||this.resumable||this.stats.completed.length>0||this.stats.collected.length>0||Object.keys(this.data.settlements).length>0;}
  testHistory(since:number){return trialHistory(this.data,since);}
  get economy(){return this.data.economy;}
  get challenge():ChallengeRecord|null {const id=this.economy.activeSessionId;return id?this.economy.sessions[id]:null;}
  get rescuePending(){return this.challenge?.status==='rescue-pending';}
  override get stats(){return this.playerStats;}
  override get resumable(){return !!this.challenge;}
  override get resumeLevelId(){return this.challenge?.levelId;}
  protected override get spentExtra():boolean {
    const id=this.challenge?.id;
    return !!id&&this.economy.ledger.some(row=>row.sessionId===id&&row.kind==='tool-use'&&row.tool==='extra');
  }
  toolForTurn(tool:Tool,turn:{id:string;revision:number},freeSlots:number):ActionResult {
    const active=this.challenge;
    if(!active||active.id!==turn.id||active.revision!==turn.revision||
      (active.status!=='playing'&&active.status!=='revived'))return rejected('道具已存入库存');
    return this.tool(tool,freeSlots);
  }
  protected override get history(){return this.challenge?.history;}
  getEnergy(){return energyView({clock:this.economy.clock,energy:this.economy.energy},this.config,this.now());}
  getMilestones(categoryId?:string){
    return milestoneView(this.economy,this.config,this.library,this.data.player).filter(m=>!categoryId||m.categoryId===categoryId);
  }
  presentation():EconomyPresentation{
    const now=this.now(),second=Math.floor(now/1000),revision=this.economy.revision;
    if(this.viewCache?.second===second&&this.viewCache.revision===revision)return this.viewCache.view;
    const day=dayKey(now),c=this.config.energy,v=this.challenge;
    let available=false,reason='';
    if(v?.status==='rescue-pending')try{planRescue(runtimeFor(v.level),v.runtime);available=v.revives<v.reviveLimit;}catch(e){reason=message(e);}
    const view:EconomyPresentation={
      energy:{...this.getEnergy(),adAmount:c.adAmount,adDailyLimit:c.adDailyLimit,adUsed:this.economy.adDays[day]??0},
      milestones:this.getMilestones().map(m=>({...m,reward:rewardText(m.reward)})),
      simulatedAds:this.config.simulatedAds,rescue:{available,reason,limit:v?.reviveLimit??this.config.reviveLimit,used:v?.revives??0,chargeable:!!v?.chargeable,chargeOnExit:!!(v?.chargeable&&v.started)}
    };
    this.viewCache={second,revision,view};return view;
  }
  private apply(actions:Action[]):EconomyResult{
    if(this.blocked)throw Error(this.notice);
    let next={...this.data},result:EconomyResult={};
    for(const action of actions){
      const id=next.economy.activeSessionId;
      const pinned=id && id===action.sessionId?next.economy.sessions[id]:undefined;
      const update=reduceEconomy(next.economy,action,this.context(next.player,pinned));
      next={...next,economy:update.state,player:update.player};result=update.result;
      if(result.warning)throw Error(result.warning);
      if(action.sessionId && ['won','lost','exited'].includes(result.status??'')){
        const id=String(action.sessionId),v=next.economy.sessions[id];
        // The ledger and compact receipt retain lifetime settlement identity. Final boards
        // cannot resume and would otherwise exhaust WeChat storage after a few dozen games.
        const {runtime,level,history,...summary}=v;
        next.settlements={...next.settlements,[id]:summary};delete next.economy.sessions[id];
        next.reviveAds={...next.reviveAds};
        for(const [key,ad] of Object.entries(next.economy.ads))if(ad.sessionId===id){
          next.reviveAds[key]=ad;delete next.economy.ads[key];
        }
      }
    }
    const confirmedAd=!!result.recoveredRewards?.length||actions.some(a=>a.type==='ad-claim'||a.type==='ad-state'&&a.state==='completed');
    const verify=confirmedAd || next.settlements!==this.data.settlements || result.session?.status==='rescue-pending';
    try{this.journal.write(next,verify);}catch(error){
      const id=actions.find(a=>a.sessionId)?.sessionId;
      console.error('运营存档写入失败',id,actions.map(a=>a.type),message(error));
      if(!verify)throw Error('进度保存失败，请检查微信存储空间后重试。');
      // Retry the identical snapshot, never reapply the debit or reward.
      try{this.journal.write(next,true);}catch{throw Error('结算保存失败，请检查微信存储空间后重试。');}
    }
    if(confirmedAd || next.settlements!==this.data.settlements){
      try{this.journal.mirrorSettlement(next);}catch(error){
        // The primary was verified above. Never replay a successful financial action.
        console.error('结算主档已保存，备用存档同步失败',message(error));
      }
    }
    this.data=next;this.syncStats();
    if(result.status && this.onRescueSettlement){
      const id=String(actions[actions.length-1].sessionId),summary=next.settlements[id];
      const ad=summary?.revives && Object.values(next.reviveAds).find(a=>a.sessionId===id&&a.claimed);
      if(ad)try{this.onRescueSettlement(summary,ad);}catch{/* Analytics never owns settlement. */}
    }
    return result;
  }
  private perform(fn:()=>ActionResult):ActionResult{try{return fn();}catch(e){return rejected(message(e));}}
  private openBoard(){
    const v=this.challenge,entry=this.entries.find(e=>e.levelId===v?.levelId);
    if(!v||!entry)return rejected('没有进行中的挑战。');
    if(this.content210&&this.blocked)return rejected(this.notice);
    const stage={...entry,level:v.level,version:v.version};
    if(this.content210&&v.version<entry.version)stage.fingerprint=challengeFingerprint(entry,v.version,this.legacyFingerprints);
    this.show(stage,v.runtime,runtimeFor(v.level));return accepted();
  }
  override resume(){return this.openBoard();}
  protected override openNew(entry:T){
    return this.perform(()=>{
      if(this.challenge)return rejected('请先继续或结束当前挑战。');
      const id=this.makeId();
      if(this.data.settlements[id])return rejected('挑战编号重复，请重试。');
      this.apply([{type:'begin',id,levelId:entry.levelId}]);return this.openBoard();
    });
  }
  override retry(){
    if(!this.entry)return rejected('请先选择关卡。');
    const entry=this.entry,v=this.challenge;
    if(v){
      const ended=this.exitChallenge();if(!ended.ok)return ended;
    }
    return this.openNew(entry);
  }
  exitChallenge(){
    return this.perform(()=>{
      const v=this.challenge;
      if(v)this.apply([{type:'finish',sessionId:v.id,expectedRevision:v.revision,status:v.status==='rescue-pending'?'lost':'exited'}]);
      return super.home();
    });
  }
  abandonRescue(challengeId=this.challenge?.id){
    return this.perform(()=>{
      if(challengeId && this.data.settlements[challengeId]?.status==='lost')return accepted();
      const v=this.challenge;
      if(!v||v.id!==challengeId||v.status!=='rescue-pending')return rejected('没有待救援的挑战。');
      this.apply([{type:'finish',sessionId:v.id,expectedRevision:v.revision,status:'lost'}]);
      this.outcome='lose';this.firstCatch=false;return accepted();
    });
  }
  protected override finish(state:RuntimeState,history:RuntimeState[],tool?:Tool,events:CaptureEvent[]=[]){
    return this.perform(()=>{
      const v=this.challenge;
      if(!v||!this.rules)return rejected('本局已结束。');
      const outcome=runtimeOutcome(this.rules,state);
      const actions:Action[]=[{type:'checkpoint',sessionId:v.id,expectedRevision:v.revision,
        started:true,resolveFailure:outcome==='lose',tool,operationId:tool?v.id+'-'+v.revision:undefined,runtime:state,history}];
      if(outcome==='win')actions.push({type:'finish',status:'won',sessionId:v.id,expectedRevision:v.revision+1});
      const result=this.apply(actions);
      this.runtime=this.challenge?.runtime??state;this.outcome=outcome;this.grabMode=false;this.firstCatch=result.newAnimal===true;
      return accepted(events);
    });
  }
  claimMilestone(id:string){return this.perform(()=>{const r=this.apply([{type:'milestone',id}]);return accepted([],rewardText(r.reward!));});}
  readonly adStore={dispatch:async(action:Action)=>{
    if(!['ad-begin','ad-state','ad-claim'].includes(String(action.type)))throw Error('未知广告操作。');
    const old=this.data.reviveAds[String(action.id)];
    if(old){
      if(action.type==='ad-claim'&&old.claimed)return {state:this.economy,player:this.data.player,result:{alreadyClaimed:true},config:this.config};
      throw Error('广告流水已结束。');
    }
    const result=this.apply([action]);
    if(result.session && this.entry?.levelId===result.session.levelId)this.openBoard();
    return {state:this.economy,player:this.data.player,result,config:this.config};
  }};
}
