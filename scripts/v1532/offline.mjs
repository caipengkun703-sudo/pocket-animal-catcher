// Compile-time boundary for the local review only. Neither domain can issue
// a real score, request friend data, send a share, or touch a production save.
import {reviewBoundary} from '../v1520/integration.mjs'
import assert from 'node:assert/strict'

function localMain(platform,base) {
  'use strict'
  const host=Object.assign(Object.create(null),base)
  // This lab can only open a separate developer journal. A successful local
  // confirmation must never become a WeChat permission or a real preference.
  const key=k=>{
    const from='pocket.animals.launch.develop:'
    if(typeof k!=='string'||!k.startsWith(from)||k.length===from.length)throw Error('验收存档隔离')
    return 'pocket.animals.lab.r2:'+k.slice(from.length)
  }
  host.getStorageSync=k=>platform.getStorageSync(key(k))
  host.setStorageSync=(k,v)=>platform.setStorageSync(key(k),v)
  host.removeStorageSync=k=>platform.removeStorageSync(key(k))
  host.getDeviceInfo=()=>({platform:'devtools'})
  host.getAccountInfoSync=()=>({miniProgram:{envVersion:'develop'}})
  let joined=false
  host.getPrivacySetting=o=>o.success({needAuthorization:false})
  host.getSetting=o=>o.success({authSetting:joined?{'scope.WxFriendInteraction':true}:{}})
  host.authorize=o=>{
    const deny=()=>o.fail({errMsg:'deny'})
    if(o.scope!=='scope.WxFriendInteraction'||!platform.showModal)return deny()
    platform.showModal({
      title:'仅在本机体验',
      content:'本次只展示你在本机捕捉的数量，不读取微信好友，也不上传成绩。',
      confirmText:'本机查看',cancelText:'返回',
      success(res){if(!res.confirm)return deny();joined=true;o.success({})},fail:deny
    })
  }
  if(platform.getOpenDataContext)host.getOpenDataContext=()=>platform.getOpenDataContext()
  return Object.freeze(host)
}

function localDomain(platform) {
  'use strict'
  const records=new Map()
  const owned=keys=>keys.filter(k=>records.has(k)).map(key=>({key,value:records.get(key)}))
  const local='isolated-self'
  return Object.freeze({
    getSharedCanvas:()=>platform.getSharedCanvas(),
    onMessage:fn=>platform.onMessage(fn),
    getUserCloudStorage:o=>o.success({KVDataList:owned(o.keyList)}),
    setUserCloudStorage(o){
      if(!o.KVDataList.every(p=>/^acf12d_\d{3}$/.test(p.key)))return o.fail({errMsg:'invalid key'})
      for(const p of o.KVDataList)records.set(p.key,p.value)
      o.success({})
    },
    getFriendCloudStorage:o=>o.success({data:[{openid:local,nickname:'我',KVDataList:owned(o.keyList)}]}),
    getUserInfo:o=>o.success({data:[{openId:local}]})
  })
}

export function isolateLaunch(code,domain=false) {
  assert(!/(?:globalThis|GameGlobal|window)\s*(?:\.wx|\[\s*['"]wx)|adunit-[a-f\d]{16}|XMLHttpRequest|\bfetch\s*\(|\bWebSocket\b/.test(code))
  // Use the performance build's asset allowlist, without its old test storage.
  const base=reviewBoundary(true).replace(/  const from=[\s\S]*?(?=  if\(platform\.loadSubpackage\))/,'')
  assert(!base.includes('getStorageSync'))
  const env=domain?'('+localDomain+')(wx)':'('+localMain+')(wx,('+base+')(wx))'
  return ';(function(wx){\n'+code+'\n})('+env+');\n'
}
