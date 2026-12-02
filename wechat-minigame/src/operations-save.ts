import {assertEconomy,type Economy,type ChallengeRecord,type AdReceipt} from '../../packages/economy/model.mjs';
import {assertPlayer,type Player} from '../../packages/operations/model.mjs';
import {checkSnapshot,type SaveStorage} from './session';

export const OPERATIONS_KEY='animal-catcher.wechat.player.v2';
type Summary=Omit<ChallengeRecord,'runtime'|'history'|'level'>;
export interface OperationsSave {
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
const CHUNK=160_000;
interface Pointer {type:'wx-chunks';bank:number;count:number;length:number}
function pointer(raw:string):Pointer|null{
  if(!raw.startsWith('{"type":"wx-chunks"'))return null;
  const p=JSON.parse(raw);
  if(!Number.isInteger(p.bank)||p.bank<0||p.bank>2||!Number.isSafeInteger(p.count)||p.count<1||p.count>80||
     !Number.isSafeInteger(p.length)||Math.ceil(p.length/CHUNK)!==p.count)throw Error('分块存档目录无效');
  return p;
}
export class SaveJournal {
  private good?:string;
  private previous?:string;
  recovered=false;
  constructor(private storage:SaveStorage){}
  read():OperationsSave|undefined {
    const primary=this.storage.get(OPERATIONS_KEY),backup=this.storage.get(OPERATIONS_KEY+'.previous');
    this.previous=backup;
    for(const raw of [primary,backup]){
      if(!raw)continue;
      try{
        const p=pointer(raw);
        let data=raw;
        if(p){const chunks=[];for(let i=0;i<p.count;i++){
          const chunk=this.storage.get(OPERATIONS_KEY+'.'+p.bank+'.'+i);
          if(chunk===undefined)throw Error('存档分块缺失');chunks.push(chunk);
        }data=chunks.join('');if(data.length!==p.length)throw Error('存档分块不完整');}
        const save=validate(JSON.parse(data));this.good=raw;this.recovered=raw!==primary;
        return save;
      }catch{/* Try the other complete generation without overwriting it. */}
    }
    if(primary||backup)throw Error('运营存档及备份无法读取，已保留原数据，请先恢复备份。');
  }
  write(save:OperationsSave){
    const data=JSON.stringify(save);
    let raw=data;
    if(data.length>CHUNK){
      const occupied=[this.good,this.previous].flatMap(r=>{try{const p=r&&pointer(r);return p?[p.bank]:[];}catch{return [];}});
      const bank=[0,1,2].find(n=>!occupied.includes(n))!;
      let count=0;
      for(let at=0;at<data.length;at+=CHUNK) this.storage.set(OPERATIONS_KEY+'.'+bank+'.'+count++,data.slice(at,at+CHUNK));
      raw=JSON.stringify({type:'wx-chunks',bank,count,length:data.length});
    }
    if(this.good)this.storage.set(OPERATIONS_KEY+'.previous',this.good);
    this.storage.set(OPERATIONS_KEY,raw);this.previous=this.good;this.good=raw;
  }
}
