// Isolated service + open data context bridge. No WeChat globals or SDK loaded.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {scope,pref,table,device} from './harness.mjs'

const base=new URL('../../../',import.meta.url)
const catalog=JSON.parse(readFileSync(new URL('campaign/v120-stage51/index.json',base))).levels
const entry=fileURLToPath(new URL('wechat-minigame/src/',base))
const main=await build({
  stdin:{contents:`export {FriendRanking} from './friend-ranking'
    export {FriendRankingPage} from './friend-ranking-page'
    export {formalScore} from './ranking-probe'`,resolveDir:entry,loader:'ts'},
  bundle:true,treeShaking:true,platform:'node',write:false,format:'esm',define:{__RANK_RELEASE__:'true'}
})
const {FriendRanking,FriendRankingPage,formalScore}=await import('data:text/javascript;base64,'+Buffer.from(main.outputFiles[0].contents).toString('base64'))
export const samples=[1,100,125,126,175,210]

export function client({
  shared=table(),name='local',n=1,total=210,participating=true,desired=n,need=false,accepted=true,
  network='wifi',peers=[],hooks={},overrides={},page=false,
}={}){
  const board=device(shared,name,{peers,hooks})
  const events=[],messages=[],storage=new Map()
  if(participating)storage.set(pref,JSON.stringify({participating:true,desired,carry:'legacy-field'}))
  const model={n,need,accepted,network,time:1000}
  const score=()=>{
    const unlocked=catalog.slice(0,model.n).map(a=>a.animalId)
    return formalScore([...unlocked,...unlocked,'tutorial-00','foreign',null],catalog.slice(0,total).reverse())
  }
  const host={
    getNetworkType(o){events.push('network');o.success({networkType:model.network})},
    onNetworkStatusChange(fn){model.status=fn},offNetworkStatusChange(){delete model.status},
    getPrivacySetting(o){events.push('privacy');o.success({needAuthorization:model.need})},
    requirePrivacyAuthorize(o){events.push('privacy-confirm');model.need=false;o.success({})},
    getSetting(o){events.push('relationship');o.success({authSetting:{[scope]:model.accepted}})},
    authorize(o){events.push(o.scope);model.accepted=true;o.success({})},
    getOpenDataContext(){
      events.push('domain')
      return {canvas:board.canvas,postMessage(m){messages.push(m);board.postMessage(m)}}
    },
    showModal(){events.push('modal')},setClipboardData(){events.push('clipboard')},
    ...overrides
  }
  const store={get:k=>storage.get(k),set:(k,v)=>storage.set(k,v)}
  const integration=page
    ?new FriendRankingPage(host,store,score,total,()=>{},true)
    :new FriendRanking(host,store,score,()=>{},()=>model.time,false,total)
  if(!page)integration.resize(350,480,1)
  const frame=()=>{
    const labels=[]
    const ctx=new Proxy({fillText(t){labels.push(t)},measureText(t){return {width:t.length*7}},
      createLinearGradient(){return {addColorStop(){}}}},
      {get:(obj,key)=>obj[key]??(()=>{})})
    integration.draw(ctx,{width:390,height:844,top:47,bottom:34,left:0,right:0},2)
    return labels
  }
  return {rank:integration,model,board,events,messages,host,shared,frame,score,
    observe:n=>{model.n=n;integration.observe(score())},
    saved:()=>JSON.parse(storage.get(pref)||'null'),
    reconnect:online=>{model.network=online?'wifi':'none';model.status?.({isConnected:online})}}
}
