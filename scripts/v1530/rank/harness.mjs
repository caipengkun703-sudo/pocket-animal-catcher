// Offline-only host. Every client has an independent VM, operation queue and timer set.
// A shared in-memory table applies writes in caller-controlled order, not atomically by max.
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import {setImmediate} from 'node:timers/promises'

export const K1='animal_collection_count_v1', K2='animal_collection_count_v2'
export const scope='scope.WxFriendInteraction'
export const pref='animal-catcher.wechat.friend-ranking.v1'
// Pinned history for tests through R1 only. R2 passes its own source explicitly.
export const source=new URL('../../../tests/fixtures/ranking-r1/index.js',import.meta.url)
export const current=readFileSync(source,'utf8')
export const tick=()=>setImmediate()
export const pairs=(fields,keys)=>Array.from(keys).filter(key=>fields.has(key)).map(key=>({key,value:String(fields.get(key))}))

export function table(one,two) {
  const fields=new Map()
  if(one!==undefined)fields.set(K1,one)
  if(two!==undefined)fields.set(K2,two)
  const events=[], pending=[]
  const trace=(device,op,info)=>events.push({device,op,...info})
  function release(name,ok=true){
    const index=pending.findIndex(job=>job.name===name)
    assert.notEqual(index,-1,'No pending write on '+name)
    pending.splice(index,1)[0].finish(ok)
  }
  const state={fields,events,trace,release,pending,defer:false}
  return state
}

export function device(shared,name,{code=current,file=source,peers=[],hooks={}}={}) {
  const trace=(op,info)=>shared.trace(name,op,info)
  const timers=new Map(), texts=[]
  let handler,id=0
  const ctx=new Proxy({
    clearRect(){texts.length=0},
    fillText(text){texts.push(text)},
    measureText(text){return {width:text.length*7}}
  },{get:(obj,key)=>obj[key]??(()=>{})})
  const canvas={width:350,height:480,getContext:()=>ctx}
  const wx={
    getSharedCanvas:()=>canvas,onMessage(fn){handler=fn},
    getUserCloudStorage(o){
      const snapshot=pairs(shared.fields,o.keyList)
      trace('read',{keys:Array.from(o.keyList),snapshot})
      if(hooks.read)return hooks.read(o,snapshot)
      o.success({KVDataList:snapshot})
    },
    setUserCloudStorage(o){
      const [{key,value}]=o.KVDataList
      const batch=Array.from(o.KVDataList,row=>({key:row.key,value:row.value}))
      trace('submit',{key,value,batch})
      if(hooks.write)return hooks.write(o,batch)
      const finish=ok=>{
        trace(ok?'apply':'fail',{key,value})
        if(!ok)return o.fail({errMsg:'network timeout'})
        for(const row of o.KVDataList)shared.fields.set(row.key,Number(row.value))
        o.success({})
      }
      if(shared.defer)shared.pending.push({name,finish})
      else finish(true)
    },
    getFriendCloudStorage(o){
      trace('list',{keys:Array.from(o.keyList)})
      const data=[['self',shared.fields],...peers].map(([openid,values])=>
        ({openid,nickname:openid,KVDataList:pairs(values,o.keyList)}))
      if(hooks.list)return hooks.list(o,data)
      o.success({data})
    },
    getUserInfo(o){trace('identity');o.success({data:[{openId:'self'}]})},
  }
  runInNewContext(code,{wx,require:createRequire(file),__RANK_RELEASE__:true,
    setTimeout(fn,ms){timers.set(++id,{fn,ms});return id},
    clearTimeout(i){timers.delete(i)}
  })
  const expire=async(ms=Infinity)=>{
    for(const [i,t] of [...timers])if(t.ms<=ms&&timers.delete(i))t.fn()
    await tick()
  }
  const postMessage=msg=>{trace('message',{...msg});handler(msg)}
  const send=(n,type='sync',total=210)=>postMessage({
    channel:'friend-ranking-v1',type,localCount:n,dpr:1,width:350,height:480,
    ...(total===125?{}:{catalogTotal:total})
  })
  const writes=()=>shared.events.filter(e=>e.op==='submit'&&e.device===name).map(e=>[e.key,Number(e.value)])
  return {ctx,canvas,texts,writes,send,expire,timers,postMessage}
}

// Both clients read the prior score before either write lands. No real API is called.
export async function race({highFirst=true,before=126,high=210,low=175,lowClient,highClient,late=false}={}) {
  const key=high>125?K2:K1
  const state=key===K2?table(125,before):table(before)
  const a=device(state,'A',highClient), b=device(state,'B',lowClient)
  state.defer=true
  a.send(high,'sync',highClient?.total);b.send(low,'sync',lowClient?.total)
  await tick()
  assert.equal(state.pending.length,2)
  const order=highFirst?['A','B']:['B','A']
  state.release(order[0])
  await tick()
  if(late)await a.expire()
  state.release(order[1])
  state.defer=false
  await tick()
  const beforeCheck=state.fields.get(key)
  await a.expire()
  await b.expire()
  const afterCheck=state.fields.get(key)
  a.send(high,'show',highClient?.total)
  await tick()
  await a.expire()
  return {order,high,low,before,beforeCheck,afterCheck,afterRefresh:state.fields.get(key),fields:Object.fromEntries(state.fields),events:state.events}
}
