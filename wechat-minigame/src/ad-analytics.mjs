import {createAnalyticsService} from '../../packages/analytics/service.mjs';
export function wechatAdContext(host,development,units){
  let environment=development?'simulated':'unknown';
  if(!development){
    try{
      const version=host.getAccountInfoSync?.()?.miniProgram?.envVersion;
      if(['develop','trial','release'].includes(version))environment=version;
    }catch{/* Clients without account metadata keep unknown provenance. */}
  }
  return scene=>development||!units[scene]?{environment}:{environment,adUnitId:units[scene]};
}

export function videoAnalytics(storage,development,uuid,version='0.27.0',context=()=>({})){
  const key='animal-catcher.wx.reward-video.events.v1';
  const rows=()=>JSON.parse(storage.get(key)??'[]');
  const store={rows,append(row){
    const data=rows();
    if(data.some(e=>e.eventId===row.eventId))return;
    let id=storage.get(key+'.anonymous');
    if(!id){id=uuid();storage.set(key+'.anonymous',id);}
    data.push({...row,playerId:id});storage.set(key,JSON.stringify(data.slice(-400)));
  },clear(){storage.set(key,'[]');}};
  const service=createAnalyticsService(development?'internal':'official',{uuid,version,eventStore:store,factory:null,storage:null});
  return {record(phase,scene,requestId,session,provider=development?'simulated':'platform',details){
    const id=requestId??uuid();
    service.record('reward_video',{phase,scene,requestId:id,provider,...context(scene),...details},session,phase+'-'+id);
  },event:service.record,exportData:service.exportData};
}