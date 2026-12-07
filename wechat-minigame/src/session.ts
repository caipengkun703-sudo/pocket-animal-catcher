import {assertQueueLineage} from '../../packages/runtime-rescue/queue-bonds.mjs';
import type {NetPlan, Rules} from '../../packages/core/index.js';
import type {PolicyLevel as Level} from '../../packages/visible-bonds/index.mjs';
import {DEFAULT_CONFIG, TOOLS} from '../../packages/economy/config.mjs';
import {
  activateRuntimeBonds, assertRuntime, initialRuntime, runtimeFor, runtimeOutcome,
  settleRuntime, type CaptureEvent, type RuntimeState,
} from '../../packages/runtime-rescue/index.mjs';

export type Tool = 'undo' | 'extra' | 'grab' | 'net';
export type Outcome = 'play' | 'win' | 'lose';
export interface GameEntry {
  levelId:string; animalId:string; version:number; fingerprint?:string; level:Level;
}
export interface SaveStorage { get(key:string):string|undefined; set(key:string,value:string):void; remove?(key:string):void }
export interface PlayerStats { completed:string[]; collected:string[]; inventory:Record<Tool,number> }
export interface ActionResult { ok:boolean; message:string; events:CaptureEvent[]; net?:{pixels:number[];color:number} }
interface Challenge {
  levelId:string; version:number; fingerprint?:string; state:RuntimeState; history:RuntimeState[];
}
interface Save { version:1; stats:PlayerStats; active:Challenge|null }
export const SAVE_KEY = 'animal-catcher.wechat.player.v1';
const BACKUP = SAVE_KEY + '.previous';
export const accepted = (events:CaptureEvent[] = [], message=''):ActionResult => ({ok:true,events,message});
export const rejected = (message:string):ActionResult => ({ok:false,events:[],message});
const isIdList = (v:unknown):v is string[] => Array.isArray(v) && v.every(id=>typeof id==='string' && id.length>0) && new Set(v).size===v.length;
const emptySave = ():Save => ({
  version:1, stats:{completed:[],collected:[],inventory:{...DEFAULT_CONFIG.initialTools}}, active:null,
});

export function checkSnapshot(snapshot:RuntimeState,level:Level) {
  assertRuntime(snapshot);
  assertQueueLineage(snapshot,level);
  if ((snapshot.width??level.board.width)!==level.board.width || (snapshot.height??level.board.height)!==level.board.height || snapshot.grid.length!==level.board.cells.length ||
      snapshot.grid.some((color,i)=>color!==-1 && color!==level.board.cells[i])) throw Error('棋盘与关卡不匹配');
  const original = new Map(level.queue.flat().map(ball=>[ball.id,ball]));
  const live = [...snapshot.queue.flat(),...snapshot.slots,...snapshot.rescueSlots];
  for (const ball of live) {
    if (!ball) continue;
    const source=original.get(ball.id);
    if (!source || ball.c!==source.c || ball.n>source.n) throw Error('捕捉球与关卡不匹配');
  }
  if (!snapshot.completed.every(id=>original.has(id))) throw Error('完成记录与关卡不匹配');
}

export function parseSave(raw:string,entries:readonly GameEntry[]):Save {
  const save:Save = JSON.parse(raw), stats=save?.stats;
  if (save?.version!==1 || !stats || !isIdList(stats.completed) || !isIdList(stats.collected) ||
    !TOOLS.every(tool=>Number.isSafeInteger(stats.inventory?.[tool]) && stats.inventory[tool]>=0)) throw Error('存档格式无效');
  if (entries.some(e=>stats.completed.includes(e.levelId) && !stats.collected.includes(e.animalId))) throw Error('收藏与通关记录不一致');
  if (save.active!==null) {
    const active=save.active;
    if (!active || typeof active.levelId!=='string' || !Number.isInteger(active.version)) throw Error('挑战记录无效');
    const entry=entries.find(e=>e.levelId===active.levelId);
    if (!entry || entry.version!==active.version || entry.fingerprint!==active.fingerprint) {
      // A content revision can expire the unfinished board independently of permanent collections.
      save.active=null;
    } else {
      if (!Array.isArray(active.history) || active.history.length>20) throw Error('撤销记录无效');
      for (const snap of [active.state,...active.history]) checkSnapshot(snap,entry.level);
    }
  }
  return save;
}

/** Every completed turn is one synchronous save containing the board, consumed tool and rewards. */
export class GameSession<T extends GameEntry = GameEntry> {
  readonly entries:readonly T[];
  private readonly storage:SaveStorage;
  private save:Save = emptySave();
  private goodRaw:string|undefined;
  private storageBlocked=false;
  protected rules:Readonly<Rules>|null=null;
  private total=0;
  entry:T|null=null;
  runtime:RuntimeState|null=null;
  outcome:Outcome|null=null;
  firstCatch=false;
  grabMode=false;
  notice='';

  constructor(entries:readonly T[], storage:SaveStorage, loadLegacy=true) {
    this.entries=entries;
    this.storage=storage;
    if (!loadLegacy) return;
    try {
      const primary=storage.get(SAVE_KEY);
      if (primary) {
        try { this.save=parseSave(primary,entries); this.goodRaw=primary; return; }
        catch { storage.set(SAVE_KEY+'.unreadable',primary); }
      }
      const backup=storage.get(BACKUP);
      if (backup) {
        try {
          this.save=parseSave(backup,entries); this.goodRaw=backup;
          this.notice='已从上一份有效存档恢复进度。'; return;
        } catch { storage.set(BACKUP+'.unreadable',backup); }
      }
      if (primary || backup) this.notice='原存档无法读取，已单独保留。';
    } catch {
      this.storageBlocked=true;
      this.notice='本地存储不可用，请检查微信存储空间后重新打开。';
    }
  }

  get stats():PlayerStats { return this.save.stats; }
  protected get history():RuntimeState[]|undefined { return this.save.active?.history; }
  get resumable():boolean { return !!this.save.active; }
  get resumeLevelId():string|undefined { return this.save.active?.levelId; }
  isUnlocked(levelId:string):boolean {
    const index=this.entries.findIndex(e=>e.levelId===levelId);
    return index===0 || index>0 && (this.stats.completed.includes(levelId) || this.stats.completed.includes(this.entries[index-1].levelId));
  }

  private write(next:Save):boolean {
    if (this.storageBlocked) return false;
    try {
      const raw=JSON.stringify(next);
      if (this.goodRaw) this.storage.set(BACKUP,this.goodRaw);
      this.storage.set(SAVE_KEY,raw);
      this.save=next; this.goodRaw=raw; this.notice=''; return true;
    } catch {
      this.notice='进度保存失败，请检查微信存储空间后重试。'; return false;
    }
  }

  protected show(entry:T, state:RuntimeState, rules:Readonly<Rules>) {
    this.entry=entry; this.runtime=state; this.rules=rules;
    this.total=entry.level.board.cells.reduce((n,c)=>n+Number(c>=0),0);
    this.outcome=runtimeOutcome(rules,state); this.firstCatch=false; this.grabMode=false;
  }
  protected openNew(entry:T):ActionResult {
    const rules=runtimeFor(entry.level), state=initialRuntime(entry.level);
    const active={levelId:entry.levelId,version:entry.version,fingerprint:entry.fingerprint,state,history:[]};
    if (!this.write({...this.save,active})) return rejected(this.notice);
    this.show(entry,state,rules); return accepted();
  }
  start(levelId:string):ActionResult {
    const entry=this.entries.find(e=>e.levelId===levelId);
    if (!entry || !this.isUnlocked(levelId)) return rejected('请先完成上一关。');
    return this.resumeLevelId===levelId ? this.resume() : this.openNew(entry);
  }
  resume():ActionResult {
    const active=this.save.active,entry=this.entries.find(e=>e.levelId===active?.levelId);
    if (!active || !entry) return rejected('没有进行中的挑战。');
    this.show(entry,active.state,runtimeFor(entry.level)); return accepted();
  }
  retry():ActionResult { return this.entry ? this.openNew(this.entry) : rejected('请先选择关卡。'); }
  home():ActionResult {
    this.entry=null; this.runtime=null; this.rules=null; this.outcome=null; this.firstCatch=false; this.grabMode=false;
    return accepted();
  }

  protected finish(state:RuntimeState,history:RuntimeState[],tool?:Tool,events:CaptureEvent[]=[]):ActionResult {
    const entry=this.entry!, outcome=runtimeOutcome(this.rules!,state);
    const stats={...this.stats,inventory:{...this.stats.inventory}};
    if (tool) stats.inventory[tool]--;
    const won=outcome==='win', first=won && !stats.collected.includes(entry.animalId);
    if (first) stats.collected=[...stats.collected,entry.animalId];
    if (won && !stats.completed.includes(entry.levelId)) stats.completed=[...stats.completed,entry.levelId];
    const active=outcome==='play'?{levelId:entry.levelId,version:entry.version,fingerprint:entry.fingerprint,state,history}:null;
    if (!this.write({...this.save,stats,active})) return rejected(this.notice);
    this.runtime=state; this.outcome=outcome; this.firstCatch=first; this.grabMode=false;
    return accepted(events);
  }
  private turn(proposed:RuntimeState,tool?:Tool):ActionResult {
    const {state,events}=settleRuntime(this.rules!,proposed);
    activateRuntimeBonds(this.rules!,state,this.total);
    const history=[...this.history!,this.runtime!].slice(-20);
    return this.finish(state,history,tool,events);
  }
  canSelect(column:number,row:number):boolean {
    return this.outcome==='play' && !!this.runtime && !!this.rules?.selection(this.runtime.queue,this.runtime.slots,column,row,this.grabMode)?.length;
  }
  firstLegalColumn():number|null {
    const state=this.runtime,rules=this.rules;
    if(!state||!rules||this.outcome!=='play'||state.rescueSlots?.some(Boolean))return null;
    const column=state.queue.findIndex((_,index)=>Boolean(rules.selection(state.queue,state.slots,index)?.length));
    return column<0?null:column;
  }
  pick(column:number,row=0):ActionResult {
    if (this.outcome!=='play' || !this.runtime || !this.rules) return rejected('本局已结束。');
    const before=this.runtime;
    const choices=this.rules.selection(before.queue,before.slots,column,row,this.grabMode);
    if (!choices?.length) return rejected(row>0 && !this.grabMode?'请先选取每列最前面的球。':'当前无法选取这颗球。');
    const proposed:RuntimeState=structuredClone(before);
    for (const pick of choices) {
      const slot=proposed.slots.indexOf(null);
      if (slot<0) return rejected('捕捉槽位不足。');
      const [ball]=proposed.queue[pick.c].splice(pick.row,1);
      delete (ball as typeof ball & {pendingBond?:number}).pendingBond;
      proposed.slots[slot]={...ball,serial:++proposed.serial,ready:true,running:false,display:ball.n};
      if (slot===5 && proposed.extraMode===1) proposed.extraMode=2;
    }
    return this.turn(proposed,this.grabMode?'grab':undefined);
  }
  protected get spentExtra():boolean { return false; }
  private readonly netPlans = new WeakMap<RuntimeState, NetPlan|null>();
  private readonly netTargets = new WeakMap<RuntimeState, boolean>();

  private hasNetTarget(state:RuntimeState):boolean {
    const cached=this.netTargets.get(state);
    if(cached!==undefined)return cached;
    const colors=new Set([...state.slots,...state.rescueSlots,...state.queue.flat()].filter(b=>b&&b.n>0).map(b=>b!.c));
    const found=state.grid.some((color,index)=>colors.has(color)&&this.rules!.exposed(state.grid,index));
    this.netTargets.set(state,found);
    return found;
  }

  // Compute the existing net planner only on a real tap, and reuse its result
  // when the completed video returns to this exact immutable board.
  private netPlan(state:RuntimeState):NetPlan|null {
    if(this.netPlans.has(state))return this.netPlans.get(state)!;
    const colors=[...new Set(state.grid.filter((c,i)=>c>=0&&this.rules!.exposed(state.grid,i)))];
    const slots=state.rescueSlots.some(Boolean)?[...state.slots,...state.rescueSlots]:state.slots;
    const plan=this.rules!.findBalancedNetPlan(state.grid,state.queue,slots,colors);
    this.netPlans.set(state,plan);
    return plan;
  }

  toolUnavailable(tool:Tool,freeSlots?:number):string {
    const state=this.runtime, rules=this.rules;
    if(this.outcome!=='play'||!state||!rules||!this.history)return '请在挑战中使用道具。';
    switch(tool){
      case 'undo':return this.history.length?'':'还没有可撤回的捕捉操作。';
      case 'extra':return this.spentExtra?'每局只能增加一次槽位':state.extraMode!==0?'第六槽正在使用中。':'';
      case 'grab':{
        if(this.grabMode)return '';
        const free=freeSlots??state.slots.filter(s=>!s).length;
        const legal=free>0&&state.queue.some((column,c)=>column.slice(0,3).some((_,row)=>{
          const picks=rules.selection(state.queue,state.slots,c,row,true);
          return picks && picks.length<=free;
        }));
        return legal?'':'暂无可选捕捉球。';
      }
      case 'net':return this.hasNetTarget(state)?'':'当前没有可用的捕捉网方案。';
    }
  }

  canOfferToolAd(tool:Tool,freeSlots:number):boolean {
    return this.stats.inventory[tool]===0&&!this.toolUnavailable(tool,freeSlots)
      &&(tool!=='net'||!!this.netPlan(this.runtime!)?.pixels.length);
  }

  tool(tool:Tool,freeSlots?:number):ActionResult {
    if (this.outcome!=='play' || !this.runtime || !this.rules || !this.history) return rejected('请在挑战中使用道具。');
    if (!this.stats.inventory[tool]) return rejected('道具已用完。');
    const blocked=this.toolUnavailable(tool,freeSlots);
    if(blocked)return rejected(blocked);
    const history=this.history;
    if (tool==='undo') {
      return this.finish(history[history.length-1],history.slice(0,-1),'undo');
    }
    if (tool==='extra') {
      const state:RuntimeState={...this.runtime,extraMode:1,slots:[...this.runtime.slots,null]};
      return this.finish(state,history,'extra');
    }
    if (tool==='grab') {
      this.grabMode=!this.grabMode;
      return accepted([],this.grabMode?'选择三排中任意一颗可用球。':'已取消随手拿。');
    }
    const plan=this.netPlan(this.runtime);
    const state:RuntimeState=structuredClone(this.runtime);
    const occupied=state.rescueSlots.some(Boolean)?[...state.slots,...state.rescueSlots]:state.slots;
    if (!plan?.pixels.length) return rejected('当前没有可用的捕捉网方案。');
    for (const pixel of plan.pixels) state.grid[pixel]=-1;
    const retained=new Set(plan.slots.map(ball=>ball?.id));
    for (const b of occupied) if (b && !retained.has(b.id)) state.completed.push(b.id);
    state.queue=plan.queue;
    if (occupied!==state.slots) state.rescueSlots=[plan.slots[state.slots.length],plan.slots[state.slots.length+1]];
    state.slots=plan.slots.slice(0,state.slots.length);
    const result=this.turn(state,'net');
    if (result.ok) result.net={pixels:plan.pixels,color:plan.color};
    return result;
  }
}
