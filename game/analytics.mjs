import {createAnalyticsService} from '../packages/analytics/service.mjs';

const instances=new Map();
export function analyticsFor(scope){
  if(!instances.has(scope))instances.set(scope,createAnalyticsService(scope));
  return instances.get(scope);
}
export function installAnalyticsLifecycle(service,session,win=window,doc=document){
  let exited=false;
  const current=()=>{const s=session?.();return s&&!['won','lost','exited'].includes(s.status)?s:null;};
  service.record('game_launch',{},null,service.pageId);
  function visibility(){
    if(doc.hidden){service.record('game_background',{},current());service.saveJournal();}
    else service.record('game_foreground',{},current());
  }
  function hide(event){
    if(!event.persisted&&!exited){
      exited=true;service.record('game_exit',{},current(),service.pageId);
    }
    service.saveJournal();
  }
  const error=event=>service.record('client_error',{kind:event.target===win?'script':'resource'},current());
  const rejection=()=>service.record('client_error',{kind:'promise'},current());
  win.addEventListener('error',error,true);win.addEventListener('unhandledrejection',rejection);
  doc.addEventListener('visibilitychange',visibility);
  win.addEventListener('pagehide',hide);
  return ()=>{win.removeEventListener('error',error,true);win.removeEventListener('unhandledrejection',rejection);doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('pagehide',hide);};
}
