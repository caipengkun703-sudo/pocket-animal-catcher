// Local compiler only. Never runs a network, preview or upload command.
import {build} from 'esbuild'
import {readFileSync,writeFileSync,mkdirSync,readdirSync,existsSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs'
import {fingerprint,replayPath} from '../../../packages/analysis/index.mjs'
import {playerPlugins} from '../../v1300/wx/build.mjs'
import {badgeForScore} from '../../../game/level-badges.mjs'

const here=dirname(fileURLToPath(import.meta.url)),out=resolve(here,'dist')
const read=f=>readFileSync(resolve(here,f),'utf8').replace(/^\uFEFF/,'')
const json=f=>JSON.parse(read(f))
const hash=s=>createHash('sha256').update(s).digest('hex')
const targets=['N16','N17','N30','N34','N35','N04','N07']
const watch=['N26','N27','N44']
const names=['random','release-slots','remove-pixels','lookahead']
const directory=side=>side==='archive'?'../../v1300':('../'+side)
const data=(side,id,ext='')=>directory(side)+'/data/'+id+ext+'.json'
const exists=path=>existsSync(resolve(here,path))
export const readProof=s=>json(data(s.source,s.id,'.proof'))
const complete=(id,side)=>['','.proof','.stats'].every(suffix=>exists(data(side,id,suffix)))
function changes(a,b){
  const result=[]
  const key=s=>[s.c,s.n,s.bond??'',s.pendingBond??''].join('-')
  for(const [i,x] of a.queue.entries()){
    const y=b.queue[i]
    const rows=Array.from({length:Math.max(x.length,y.length)},(_,j)=>j).filter(j=>!x[j]||!y[j]||key(x[j])!==key(y[j]))
    const swap=rows.length===2&&rows.every(j=>x[j]&&y[j])&&key(x[rows[0]])===key(y[rows[1]])&&key(x[rows[1]])===key(y[rows[0]])
    if(rows.length)result.push({col:i+1,rows:rows.map(j=>j+1),swap})
  }
  return result
}
export async function readRows(smoke=false){
 const lookup=json('../../v1300/catalog.json')
 async function load(meta,source){
   const {id,name,animalId,levelId,category,order}=meta
   const input=ext=>json(data(source,id,ext))
   const level=assertLevel(input('')),fp=await fingerprint(level),proof=input('.proof'),stats=input('.stats')
   assert.equal(level.id,levelId);assert.equal(level.name,name)
   assert.equal(level.rules.slotCapacity,5);assert.equal(level.rules.queueColumns,4);assert.equal(level.rules.visibleRows,3)
   assert(!level.referenceSolution);assert.equal(proof.fingerprint,fp);assert.equal(stats.fingerprint,fp)
   assert.equal(proof.capacity,5);assert.equal(proof.usesTools,false);assert(!proof.ad&&!proof.rescue)
   const {frames}=replayPath(level,proof.path)
   assert.equal(frames.at(-1).status,'win');assert.equal(frames.at(-1).remainingPixels,0)
   assert.equal(frames[0].remainingPixels,meta.pixels)
   const {groups}=stats
   assert.equal(groups.length,2);assert.notEqual(groups[0].seed,groups[1].seed)
   const V2=(groups[0].scoreV2+groups[1].scoreV2)/2,badge=badgeForScore(V2)
   assert(badge)
   const policy=names.map(name=>{
     const results=groups.map(g=>g.policies.find(p=>p.strategy===name))
     for(const p of results)assert(p&&p.runs===1000&&Number.isInteger(p.wins)&&p.wins>=0&&p.wins<=p.runs)
     return results.reduce((n,p)=>n+p.wins,0)/2000
   })
   const original=source!=='proposal'
   if(original)assert.equal(fp,meta.fingerprint)
   const pressure=stats.pressure.averageOccupancy*100,high=stats.pressure.longestHighPressureRun
   const unique=stats.metrics.longestUnique
   const steps=proof.path.length,pairs=proof.bonds.selected.length,balls=level.queue.flat().length
   assert.equal(steps+pairs,balls)
   for(const v of [pressure,high,unique,steps,balls,pairs])assert(Number.isFinite(v))
   const variant=original?'original':'proposal',tag=original?'原版':'建议版'
   return {id,name,animalId,levelId,category,order,variant,tag,source,fp,level,V2,badge,policy,pixels:meta.pixels,steps,pairs,balls,high,unique,pressure:+pressure.toFixed(2)}
 }
 const rows=[]
 for(const id of [...targets,...watch]){
   const meta=lookup.find(s=>s.id===id)
   const observation=watch.includes(id)
   const current=!smoke&&!observation&&complete(id,'original')
   const original=await load(meta,current?'original':'archive')
   const proposal=!smoke&&!observation&&complete(id,'proposal')?await load(meta,'proposal'):null
   let diffs=[]
   if(proposal){
     assert.notEqual(original.fp,proposal.fp)
     assert.deepEqual(original.level.board,proposal.level.board)
     assert.deepEqual(original.level.palette,proposal.level.palette)
     diffs=changes(original.level,proposal.level)
   }
   const {name,category,order}=meta
   rows.push({id,name,category,order,observation,original,proposal,diffs})
 }
 assert.deepEqual(rows.map(s=>s.order),[144,145,159,163,164,132,135,155,156,174])
 return rows
}
function playSource(){
  const frozen=read('../../v1230/wx/entry.mjs').replace(/\r\n/g,'\n')
  assert.equal(hash(frozen),'7567b14b2dbebf3860fcfdae50c35140f5caf26d014845bdf02f4f202ba00498')
  // Keep the renderer, session, release rules, boundaries, slot checks, flights and input in one place.
  const original=frozen.slice(0,frozen.indexOf('const proposals=list.filter'))
    + 'let frame;\n' + frozen.slice(frozen.indexOf('let W,H,L'),frozen.indexOf('const perPage=10;'))
    + frozen.slice(frozen.indexOf('function geometry(){'))
  const body=original
    .replace('function menu(){clear();request()}','function menu(){clear();catalog.listPage(selected);request()}')
    .replace('clear();jumpGroup=null;selected=sample;', 'clear();selected=sample;')
    .replace("scope='v1230-trial/'+version+'/'+sample.id","scope='stage31-session/'+sample.id")
    .replace("selected.id+'  '+labelVersion()+'配置", "selected.order+'  '+selected.id+'  '+selected.tag+'")
    .replace("selected.id+' · '+labelVersion()+' · '+selected.name","selected.order+' · '+selected.tag+' · '+selected.name")
    .replace("button(x+18,y+height-62,bw,'选关',menu);","button(x+18,y+height-62,bw,'选关',()=>{clear();catalog.home()});")
    .replace("button(frame.x+7,top,64,'选关',menu,","button(frame.x+7,top,64,'对比',menu,")
    .replace('const bw=(w-48)/2;', "button(x+18,y+height-107,(w-48)/2,'验收备注',()=>catalog.comment(selected,true),false,32);button(C+6,y+height-107,(w-48)/2,'对比数据',menu,false,32);\n const bw=(w-48)/2;")
    .replace('if(!game)cards();else play();','if(!game||catalog.overlay)catalog.draw({T,B,L,R,A,C,dpr});else play();')
    .replace(/resize\(\);\s*$/, "const catalog=selectScreen({c,list,txt,thumbnail,area,start,refresh:()=>{hits=[];request()}});\nresize();")
  assert(!/labelVersion|jumpGroup|\bversion\b(?!:)|cards\(\)/.test(body))
  assert(body.includes('const catalog=selectScreen')&&body.includes('catalog.comment(selected,true)'))
  return "import {selectScreen} from './select.mjs';\n"+body
}
export async function compile(rows){
  const plugins=playerPlugins()
  const stdin={contents:playSource(),resolveDir:here,sourcefile:'standalone-stage31.mjs'}
  const legend=[20,30,40,41].map(badgeForScore)
  const {outputFiles}=await build({stdin,plugins,define:{__SAMPLES__:JSON.stringify(rows),__LEGEND__:JSON.stringify(legend)},platform:'browser',format:'iife',bundle:true,write:false,minify:true,target:'es2018'})
  const js=outputFiles[0].text
  const unsafe=js.match(/.{0,60}(removeStorage|clearStorage|requestPayment|reportEvent|wx\.login|wx\.authorize|setUserCloudStorage|getFriendCloudStorage|createRewardedVideoAd|adunit-|shareAppMessage|wx\.request|fetch\(|leaderboard|referenceSolution["']?\s*:|fullPath|proofSha256|verifiedPath).{0,60}/g)
  assert.equal(unsafe,null)
  return js
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const rows=await readRows(process.argv.includes('--smoke'))
  const js=await compile(rows)
  const config=json('../../v1230-labels/wx/dist/project.config.json')
  Object.assign(config,{projectname:'pocket-animal-stage31-compare',description:'口袋动物捕捉 · 关卡难度对照试玩'})
  mkdirSync(out,{recursive:true})
  writeFileSync(resolve(out,'game.js'),js)
  writeFileSync(resolve(out,'game.json'),read('../../v1230-labels/wx/dist/game.json'))
  writeFileSync(resolve(out,'project.config.json'),JSON.stringify(config,null,2)+'\n')
  assert.deepEqual(readdirSync(out).filter(f=>f!=='project.private.config.json').sort(),['game.js','game.json','project.config.json'])
  console.log('Local import only.',rows.length,'levels',rows.filter(r=>r.proposal).length,'proposals',Buffer.byteLength(js),'bytes',hash(js))
}
