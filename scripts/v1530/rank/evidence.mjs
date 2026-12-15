// Optional reproduction using the actual V1.1.0 release open-domain files and
// accepted Stage5.2 source, both read-only. Nothing enters the WeChat client.
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {K1,K2,table,device,race,current,tick} from './harness.mjs'
import {client,samples} from './client.mjs'

const [out,oldProject,stage52]=process.argv.slice(2)
assert(out&&oldProject&&stage52,'Pass report directory, V1.1.0 upload directory and Stage5.2 source directory')
const sha=content=>createHash('sha256').update(content).digest('hex')
function verified(dir,name,hash){
  const file=resolve(dir,name)
  const code=readFileSync(file,'utf8')
  assert.equal(sha(code),hash,file)
  return {file,code}
}
const old=verified(oldProject,'ranking-open-data/index.js','6a60b086375d9f6c8dc3113a40bfb2a64cf70df1326c796e37cc86547bb57dd6')
verified(oldProject,'ranking-open-data/geometry.js','bb26ca5d474f2108ebf6d2295e34a9d3c3b383e6be86fb9cc538b755287f4160')
old.total=125
const prior=verified(stage52,'wechat-minigame/ranking-open-data/index.js','71762e2f6a2175acb967ccb2c72b8b8faeece3cb89ef0023da4d81b9ba9a29d4')
const result={
  at:new Date().toISOString(),node:process.version,
  scope:'Local VM, isolated callbacks, controllable timeouts, in-memory last-writer-wins table. No WeChat network or real account.',
  subjects:{v110:sha(old.code),stage52:sha(prior.code),stage53:sha(current)},cases:[]
}
for(const scenario of [
  {kind:'expanded',high:210,low:175,before:126},
  {kind:'legacy key via two expanded clients',high:125,low:100,before:1},
  {kind:'legacy high',high:125,low:100,before:1,oldHigh:true},
  {kind:'legacy low',high:125,low:100,before:1,oldLow:true},
]){
  for(const [label,config] of Object.entries({highFirst:{},lowFirst:{highFirst:false},lateLow:{late:true}})){
    const run=version=>race({...scenario,...config,highClient:scenario.oldHigh?old:version,lowClient:scenario.oldLow?old:version})
    const baseline=await run(prior),after=await run(undefined)
    const row={kind:scenario.kind,label,baseline,after}
    result.cases.push(row)
    assert.equal(after.beforeCheck,config.highFirst===false?scenario.high:scenario.low)
    assert.equal(after.afterRefresh,scenario.high)
    if(!scenario.oldHigh&&!config.late)assert.equal(after.afterCheck,scenario.high)
    if(scenario.high>125)assert.equal(after.fields[K1],125)
    const display=({beforeCheck,afterCheck,afterRefresh})=>[beforeCheck,afterCheck,afterRefresh].join('/')
    console.log(scenario.kind,label,display(baseline),'->',display(after))
  }
}

// The released old code cannot see the extended field. Updating its own legacy
// field must not overwrite the extended one in the single-key replacement model.
result.splitKeys=[]
for(const first of ['old','new']){
  const st=table(100,126)
  const oldDevice=device(st,'old',old), fresh=device(st,'new')
  st.defer=true
  oldDevice.send(125,'sync',125);fresh.send(210);await tick()
  assert.equal(st.pending.length,2)
  st.release(first);st.release(first==='old'?'new':'old');await tick()
  st.defer=false
  await fresh.expire()
  oldDevice.send(125,'show',125);fresh.send(126,'show');await tick()
  assert.deepEqual([...st.fields],[[K1,125],[K2,210]])
  assert(oldDevice.texts.includes('125 只')&&!oldDevice.texts.includes('210 只'))
  assert(fresh.texts.includes('210 只')&&fresh.texts.includes('已捕捉 126/210'))
  result.splitKeys.push({first,events:st.events,oldLabels:oldDevice.texts,newLabels:fresh.texts})
}
const account=client({participating:false,need:true,accepted:null})
account.rank.open();account.rank.participate();await tick()
account.rank.close()
for (const n of samples.slice(1)){
  account.observe(n);account.observe(n);await tick()
  await account.board.expire(1200)
}
assert.deepEqual(account.board.writes(),samples.map(n=>[n>125?K2:K1,n]))
result.boundaries={delegate:account.events,events:account.shared.events,writes:account.board.writes()}
result.remainingWindow=result.cases.filter(r=>r.after.afterCheck<r.after.high).map(r=>[r.kind,r.label])
console.log('All post-refresh checks',result.cases.length,'split keys',result.splitKeys.length)
console.log('Cases requiring another eligible high-score signal',result.remainingWindow)
writeFileSync(join(out,'rank-evidence.json'),JSON.stringify(result,null,2)+'\n')
