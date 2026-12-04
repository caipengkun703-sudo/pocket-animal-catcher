import type {OperationsSave} from './operations-save';
import type {SaveStorage} from './session';

const key='animal-catcher.wx.trial-time.v1';
interface TimeStats {since:number;launches:number;foregroundMs:number}
export function trialClock(storage:SaveStorage,wall=Date.now,clock=()=>typeof performance==='undefined'?Date.now():performance.now()){
  let totals:TimeStats={since:wall(),launches:0,foregroundMs:0};
  let available=true;
  try{
    const raw=storage.get(key);
    if(raw){
      const parsed=JSON.parse(raw);
      if(![parsed.since,parsed.launches,parsed.foregroundMs].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error();
      totals=parsed;
    }
  }catch{available=false;} // Preserve a damaged analytics record and leave gameplay available.
  totals.launches++;
  let started:number|null=null;
  function snapshot(){
    if(started!==null){
      const now=clock();totals.foregroundMs+=Math.max(0,Math.round(now-started));started=now;
    }
    let saved=false;
    if(available)try{storage.set(key,JSON.stringify(totals));saved=true;}catch{/* Retry next checkpoint. */}
    return {...totals,saved};
  }
  snapshot();
  return {snapshot,setRunning(running:boolean){
    if(running===(started!==null))return;
    if(!running)snapshot();
    started=running?clock():null;
  }};
}

export function trialHistory(data:OperationsSave,since:number){
  const {economy}=data;
  const attempts=[...Object.values(data.settlements),...Object.values(economy.sessions)]
    .sort((a,b)=>a.createdAt-b.createdAt);
  const previous=new Map<string,string>(),first=new Map<string,string>(),rows=[];
  for(const s of attempts){
    const prior=previous.get(s.levelId);
    previous.set(s.levelId,s.status);
    if(s.createdAt<since)continue;
    if(!first.has(s.levelId))first.set(s.levelId,s.status);
    rows.push({challengeId:s.id,levelId:s.levelId,version:s.version,enteredAt:s.createdAt,
      endedAt:s.settledAt??null,result:s.status,revives:s.revives,
      retry:prior==='lost'||prior==='exited',replay:prior==='won',energyCharged:s.energyCharged??0});
  }
  const tools=economy.ledger.filter(row=>row.kind==='tool-use'&&row.at>=since)
    .map(row=>({challengeId:row.sessionId,tool:row.tool,at:row.at}));
  const collections=Object.entries(data.player.unlocked).map(([animalId,record])=>({animalId,at:record.firstAt,levelId:record.levelId}))
    .filter(r=>Date.parse(r.at)>=since);
  return {attempts:rows,firstObservedResults:Object.fromEntries(first),toolUses:tools,newCollections:collections,
    collectionTotal:Object.keys(data.player.unlocked).length,
    totals:{entries:rows.length,wins:rows.filter(r=>r.result==='won').length,losses:rows.filter(r=>r.result==='lost').length,
      exits:rows.filter(r=>r.result==='exited').length,retries:rows.filter(r=>r.retry).length,
      rescues:rows.reduce((sum,r)=>sum+r.revives,0)}};
}