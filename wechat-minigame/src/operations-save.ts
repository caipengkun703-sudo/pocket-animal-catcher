import {assertEconomy,type Economy,type ChallengeRecord,type AdReceipt} from '../../packages/economy/model.mjs';
import {assertPlayer,type Player} from '../../packages/operations/model.mjs';
import {checkSnapshot,type SaveStorage} from './session';

export const OPERATIONS_KEY='animal-catcher.wechat.player.v2';
type Summary=Omit<ChallengeRecord,'runtime'|'history'|'level'>;
export interface OperationsSave {
  // This field exists only in the separate V1.2.0 journal. Older saves stay byte-for-byte intact.
  source210?:string;
  version:2;player:Player;economy:Economy;settlements:Record<string,Summary>;reviveAds:Record<string,AdReceipt>;
  legacyCompleted:string[];legacyCollected:string[];
}

function ids(value:unknown):value is string[]{
  return Array.isArray(value)&&value.every(id=>typeof id==='string'&&id.length>0)&&new Set(value).size===value.length;
}
function validate(s:OperationsSave) {
  if(s?.version!==2 || !s.settlements || !s.reviveAds || !ids(s.legacyCollected) || !ids(s.legacyCompleted))
    throw Error('运营存档格式无效');
  assertEconomy(s.economy);assertPlayer(s.player);
  for (const row of Object.values(s.player.completed))
    if (!s.player.unlocked[row.animalId]) throw Error('通关和收藏记录不一致');
  const ledger=new Map(s.economy.ledger.map(row=>[row.id,row]));
  for(const [id,summary] of Object.entries(s.settlements)){
    const row=ledger.get('settle-'+id);
    if(summary.id!==id || typeof summary.levelId!=='string' || typeof summary.animalId!=='string' ||
      !Number.isInteger(summary.version) || summary.version<1 || !['won','exited','lost'].includes(summary.status) ||
      ![0,1].includes(summary.revives) || ![0,1].includes(summary.energyCharged??-1) ||
      row?.sessionId!==id || row?.status!==summary.status || row?.at!==summary.settledAt || row?.energy!==-(summary.energyCharged??0)) throw Error('历史挑战结算无效');
  }
  for(const [id,ad] of Object.entries(s.reviveAds)){
    if(ad.id!==id || ad.scene!=='revive' || !ad.sessionId || !s.settlements[ad.sessionId] ||
       ad.claimed && (ad.state!=='completed' || ledger.get(id)?.kind!=='revive')) throw Error('历史复活流水无效');
  }
  for(const row of s.economy.ledger){
    if(row.kind==='settlement'&&(!row.sessionId||!s.settlements[row.sessionId]))throw Error('历史结算缺少会话记录');
    if(row.kind==='revive'&&!s.economy.ads[row.id]&&!s.reviveAds[row.id])throw Error('复活缺少广告流水');
  }
  const active=s.economy.activeSessionId && s.economy.sessions[s.economy.activeSessionId];
  if(active) for(const r of [active.runtime,...active.history]) checkSnapshot(r,active.level);
  return s;
}

// Rotate three chunk banks. Only the last, small pointer write publishes a new generation.
// Most saves fit one key. Larger saves stay below WeChat's per-key storage quota.
const CHUNK=160_000, MAX_CHUNKS=80;
interface Pointer {type:'wx-chunks';bank:number;count:number;length:number}
function pointer(raw:string):Pointer|null{
  if(!raw.startsWith('{"type":"wx-chunks"'))return null;
  const p=JSON.parse(raw);
  if(!Number.isInteger(p.bank)||p.bank<0||p.bank>2||!Number.isSafeInteger(p.count)||p.count<1||p.count>MAX_CHUNKS||
     !Number.isSafeInteger(p.length)||Math.ceil(p.length/CHUNK)!==p.count)throw Error('分块存档目录无效');
  return p;
}
export class SaveJournal {
  private good?:string;
  private previous?:string;
  recovered=false;
  constructor(private storage:SaveStorage,private readonly strictRead=false){}
  read():OperationsSave|undefined {
    let unreadable=false;
    const readSlot=(key:string)=>{
      try{return this.storage.get(key);}catch(error){if(this.strictRead)throw error;unreadable=true;return undefined;}
    };
    // A wrong-typed key or a failed host read must not mask the other valid generation.
    const primary=readSlot(OPERATIONS_KEY),backup=readSlot(OPERATIONS_KEY+'.previous');
    this.previous=backup;
    for(const raw of [primary,backup]){
      if(!raw)continue;
      let readError=false;
      try{
        const p=pointer(raw);
        let data=raw;
        if(p){const chunks=[];for(let i=0;i<p.count;i++){
          let chunk;
          try{chunk=this.storage.get(OPERATIONS_KEY+'.'+p.bank+'.'+i);}catch(error){readError=true;throw error;}
          if(chunk===undefined)throw Error('存档分块缺失');chunks.push(chunk);
        }data=chunks.join('');if(data.length!==p.length)throw Error('存档分块不完整');}
        const save=validate(JSON.parse(data));this.good=raw;this.recovered=raw!==primary;
        return save;
      }catch(error){if(readError&&this.strictRead)throw error;/* Try the other complete generation without overwriting it. */}
    }
    if(primary||backup||unreadable)throw Error('运营存档及备份无法读取，已保留原数据，请先恢复备份。');
  }
  write(save:OperationsSave,verify=false){
    const data=JSON.stringify(save);
    if(data.length>CHUNK*MAX_CHUNKS)throw Error('分块存档超过可恢复容量。');
    const header=(raw?:string)=>{try{return raw?pointer(raw):null;}catch{return null;}};
    const retired=header(this.previous),current=header(this.good);
    let raw=data,writingBank=-1,written=0;
    if(data.length>CHUNK){
      writingBank=[0,1,2].find(n=>n!==current?.bank&&n!==retired?.bank)!;

      try{
        for(let at=0;at<data.length;at+=CHUNK){
          this.storage.set(OPERATIONS_KEY+'.'+writingBank+'.'+written,data.slice(at,at+CHUNK));
          if(verify && this.storage.get(OPERATIONS_KEY+'.'+writingBank+'.'+written)!==data.slice(at,at+CHUNK))throw Error('结算分块回读不符');
          written++;
        }
      }catch(error){
        // The pointer is still unchanged; this bank cannot be either published generation.
        this.releaseBank(writingBank,written+1);
        throw error;
      }
      raw=JSON.stringify({type:'wx-chunks',bank:writingBank,count:written,length:data.length});
    }
    try{
      if(this.good){
        this.storage.set(OPERATIONS_KEY+'.previous',this.good);
        if(verify && this.storage.get(OPERATIONS_KEY+'.previous')!==this.good)throw Error('结算备份回读不符');
      }
      this.storage.set(OPERATIONS_KEY,raw);
      if(verify && this.storage.get(OPERATIONS_KEY)!==raw)throw Error('结算存档回读不符');
    }catch(error){
      // Some hosts can report failure after persisting a write. Only discard an unpublished bank.
      const head=this.storage.get(OPERATIONS_KEY);
      if(head!==raw || (verify && this.good && this.storage.get(OPERATIONS_KEY+'.previous')!==this.good)){
        if(head!==raw && writingBank>=0)this.releaseBank(writingBank,written);
        throw error;
      }
    }
    this.previous=this.good;this.good=raw;
    if(retired&&retired.bank!==current?.bank&&retired.bank!==writingBank)this.releaseBank(retired.bank,retired.count);
  }
  // The primary settlement has already committed. Preserve it in the recovery
  // generation too, with independent chunks for larger saves.
  mirrorSettlement(save:OperationsSave){
    if(!this.good)throw Error('缺少已提交的结算');
    if(pointer(this.good)){
      this.write(save,true);
      return;
    }
    const retired=this.previous && pointer(this.previous);
    this.storage.set(OPERATIONS_KEY+'.previous',this.good);
    if(this.storage.get(OPERATIONS_KEY+'.previous')!==this.good)throw Error('结算备份回读不符');
    this.previous=this.good;
    if(retired)this.releaseBank(retired.bank,retired.count);
  }
  private releaseBank(bank:number,count:number){
    if(!this.storage.remove)return;
    for(let i=0;i<count;i++){
      try{this.storage.remove(OPERATIONS_KEY+'.'+bank+'.'+i);}catch{/* Committed records remain valid if garbage collection is unavailable. */}
    }
  }
}
