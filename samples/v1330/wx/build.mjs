// Local compiler only. Never runs a network, preview or upload command.
import {build} from 'esbuild'
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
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
export const dataFile=(id,suffix='')=>json('../data/'+id+suffix+'.json')
const frozen=json('archive.json')
export const archive=frozen.levels
if(process.env.STAGE32_REPORT){
  const bytes=readFileSync(process.env.STAGE32_REPORT)
  assert.equal(hash(bytes),frozen.sha256)
  const {levels}=JSON.parse(bytes.toString('utf8'))
  assert.deepEqual(archive,levels.map(x=>({order:x.displayOrder??x.order,name:x.name,category:x.category,V2:x.V2,label:x.label})))
}
assert.equal(archive.length,175)
for(const [i,s] of archive.entries()){
  assert.equal(s.order,i+1)
  assert.equal(s.label,badgeForScore(s.V2).label)
}
export async function readRows(smoke=false){
  const entries=json(smoke?'../partial.json':'../catalog.json'),orderFile=json('../order.json')
  assert(entries.length>0&&entries.length<=35)
  if(!smoke)assert.equal(entries.length,35)
  for(const field of ['order','id','levelId','animalId','name'])assert.equal(new Set(entries.map(e=>e[field])).size,entries.length,'duplicate '+field)
  for(const category of new Set(archive.map(r=>r.category))){
    assert.equal(archive.filter(r=>r.category===category).length,25)
    if(!smoke)assert.equal(entries.filter(r=>r.category===category).length,5)
  }
  return Promise.all(entries.slice().sort((a,b)=>a.order-b.order).map(async(row,i)=>{
    const {id,name,order,animalId,category,V2,levelId,pairs,pixels,steps,balls}=row
    if(!smoke)assert.equal(order,i+176)
    const expected=orderFile[order-176]
    for(const key of ['order','id','levelId','animalId','category','name'])assert.equal(row[key],expected[key])
    const level=assertLevel(dataFile(id)), proof=dataFile(id,'.proof'),stats=dataFile(id,'.stats')
    assert.equal(level.id,levelId)
    assert.equal(level.rules.slotCapacity,5);assert.equal(level.rules.queueColumns,4);assert.equal(level.rules.visibleRows,3)
    assert(!level.referenceSolution)
    const fp=await fingerprint(level)
    for(const file of [row,proof,stats])assert.equal(file.fingerprint,fp)
    assert.equal(level.name,name);assert.equal(level.order,order)
    assert.equal(proof.capacity,5);assert.equal(proof.usesTools,false)
    assert(!proof.ad&&!proof.rescue)
    assert.equal(stats.groups.length,2)
    assert.equal((stats.groups[0].scoreV2+stats.groups[1].scoreV2)/2,V2)
    const {frames}=replayPath(level,proof.path)
    assert.equal(frames.at(-1).status,'win');assert.equal(frames.at(-1).remainingPixels,0)
    assert.equal(frames[0].remainingPixels,pixels)
    assert.equal(proof.path.length,steps);assert.equal(proof.bonds.selected.length,pairs)
    assert.equal(steps+pairs,balls)
    assert(proof.path.every(n=>Number.isInteger(n)&&n>=0&&n<4))
    const badge=badgeForScore(V2)
    assert.deepEqual(row.badge,badge)
    return {id,order,name,animalId,category,level,V2,badge,pixels,fp,pairs,peak:proof.peak,balls,sequence:proof.path.map(n=>n+1).join('')}
  }))
}
function playSource(){
  const frozen=read('../../v1230/wx/entry.mjs').replace(/\r\n/g,'\n')
  assert.equal(hash(frozen),'7567b14b2dbebf3860fcfdae50c35140f5caf26d014845bdf02f4f202ba00498')
  // Keep the renderer, session, release rules, boundaries, slot checks, flights and input in one place.
  const original=frozen.slice(0,frozen.indexOf('const proposals=list.filter'))
    + 'let frame;\n' + frozen.slice(frozen.indexOf('let W,H,L'),frozen.indexOf('const perPage=10;'))
    + frozen.slice(frozen.indexOf('function geometry(){'))
  const body=original
    .replace('function menu(){clear();request()}','function menu(){clear();catalog.listPage();request()}')
    .replace('clear();jumpGroup=null;selected=sample;', 'clear();selected=sample;')
    .replace("scope='v1230-trial/'+version+'/'+sample.id","scope='stage33-session/'+sample.id")
    .replace("selected.id+'  '+labelVersion()+'配置", "selected.order+'  '+selected.id+'  '+selected.badge.label+'")
    .replace("selected.id+' · '+labelVersion()+' · '+selected.name","selected.order+' · '+selected.badge.label+' · '+selected.name")
    .replace('const bw=(w-48)/2;', "button(C-66,y+height-107,132,'验收备注',()=>catalog.comment(selected,true),false,32);\n const bw=(w-48)/2;")
    .replace('if(!game)cards();else play();','if(!game||catalog.overlay)catalog.draw({T,B,L,R,A,C,dpr});else play();')
    .replace(/resize\(\);\s*$/, "const catalog=selectScreen({c,list,txt,thumbnail,area,start,refresh:()=>{hits=[];request()}});\nresize();")
  assert(!/labelVersion|jumpGroup|\bversion\b(?!:)|cards\(\)/.test(body))
  assert(body.includes('const catalog=selectScreen')&&body.includes('catalog.comment(selected,true)'))
  return "import {selectScreen} from './select.mjs';\n"+body
}
export async function compile(rows){
  const plugins=playerPlugins()
  const stdin={contents:playSource(),resolveDir:here,sourcefile:'standalone-stage33.mjs'}
  const legend=[20,30,40,41].map(badgeForScore)
  const {outputFiles}=await build({stdin,plugins,define:{__ARCHIVE__:JSON.stringify(archive),__SAMPLES__:JSON.stringify(rows),__LEGEND__:JSON.stringify(legend)},platform:'browser',format:'iife',bundle:true,write:false,minify:true,target:'es2018'})
  const js=outputFiles[0].text
  const unsafe=js.match(/.{0,60}(removeStorage|clearStorage|requestPayment|reportEvent|wx\.login|wx\.authorize|setUserCloudStorage|getFriendCloudStorage|createRewardedVideoAd|adunit-|shareAppMessage|wx\.request|fetch\(|leaderboard|referenceSolution["']?\s*:|fullPath|proofSha256|verifiedPath).{0,60}/g)
  assert.equal(unsafe,null)
  return js
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const rows=await readRows()
  const js=await compile(rows)
  const config=json('../../v1300/wx/dist/project.config.json')
  Object.assign(config,{projectname:'pocket-animal-stage33-review',description:'口袋动物捕捉 · 七类新增关卡独立试玩'})
  mkdirSync(out,{recursive:true})
  writeFileSync(resolve(out,'game.js'),js)
  writeFileSync(resolve(out,'game.json'),read('../../v1300/wx/dist/game.json'))
  writeFileSync(resolve(out,'project.config.json'),JSON.stringify(config,null,2)+'\n')
  assert.deepEqual(readdirSync(out).filter(f=>f!=='project.private.config.json').sort(),['game.js','game.json','project.config.json'])
  console.log('Local import only.',rows.length,'boards',Buffer.byteLength(js),'bytes',hash(js))
}
