// Standalone label trial. The signed-off sample folder is a read-only input.
import {build} from 'esbuild'
import {readFileSync,mkdirSync,writeFileSync,readdirSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs'
import {fingerprint,replayPath} from '../../../packages/analysis/index.mjs'
import {playerRulesPlugin} from '../../../scripts/v0250/web-rules.mjs'
import {difficultyBadge,badgeForEntry} from '../../../game/level-badges.mjs'

const here=dirname(fileURLToPath(import.meta.url)),base=resolve(here,'../../v1230'),out=resolve(here,'dist')
const read=f=>readFileSync(resolve(base,f),'utf8')
const json=f=>JSON.parse(read(f))
const hash=s=>createHash('sha256').update(s).digest('hex')
const folder='remaster-125-v2-candidate/',roster=json(folder+'manifest.json').levels
const changes=new Map(json('proposals/REPORT.json').records.map(x=>[x.id,x.new.fingerprint]))
assert.equal(roster.length,125);assert.equal(changes.size,8)
const samples=await Promise.all(roster.map(async({id,name,animalId,levelId,fingerprint:current},index)=>{
  assert.equal(id,'R'+String(index+1).padStart(3,'0'))
  const main=!changes.has(id)
  const variant=main?'current':'proposal'
  const level=assertLevel(json((main?folder+'levels/':'proposals/data/')+id+'.json'))
  const proof=json((main?folder+'proofs/':'proposals/data/')+id+'.proof.json')
  assert.equal(level.id,levelId)
  assert.equal(await fingerprint(level),main?current:changes.get(id))
  assert.equal(proof.fingerprint,main?current:changes.get(id))
  assert.equal(proof.capacity,5);assert.equal(proof.usesTools,false)
  const {frames}=replayPath(level,proof.path)
  assert.equal(frames.at(-1).status,'win');assert.equal(frames.at(-1).remainingPixels,0)
  assert(!level.referenceSolution)
  const badge=difficultyBadge(levelId,variant)
  assert(badge,levelId+' '+variant+' missing label')
  assert.deepEqual(badge,badgeForEntry({levelId,fingerprint:proof.fingerprint}))
  const {label,ink,fill,edge}=badge
  assert(label&&ink&&fill&&edge)
  return {id,name,animalId,level,badge:{label,ink,fill,edge},pixels:frames[0].remainingPixels}
}))
assert.deepEqual(samples.filter(p=>changes.has(p.id)).map(p=>p.id),['R010','R016','R034','R040','R052','R060','R084','R093'])
const legend=Array.from(new Map(samples.map(p=>[difficultyBadge(p.level.id,changes.has(p.id)?'proposal':'current').rank,p.badge])).entries()).sort(([a],[b])=>a-b).map(([,b])=>b)

// Replace the review-only selectors in memory. Input, capture and session code all come
// directly from the frozen build. Only the accepted 125 levels enter the playable package.
const frozen=read('wx/entry.mjs')
assert.equal(hash(frozen),'46764b101d6ca26fe2de8792d179342719b163edafeefdc0c5c57b17258168f1')
const original=frozen.replace(/\r\n/g,'\n')
const body=original
 .replace(/const proposals=list\.filter[\s\S]*?let W,H/, "let pageNo=0,jumpGroup=null;const visible=()=>list,labelVersion=()=>'候选';\nlet W,H")
 .replace("scope='v1230-trial/'+version+'/'+sample.id","scope='v1230-labels/'+sample.id")
 .replace('按编号选关 · 当前','按编号选关 · 候选')
 .replaceAll('pair[version]','pair')
 .replace(/ const bw=\(A-2\*gap\)\/3;[\s\S]*? visible\(\)\.slice/,' legendRow(c,__LEGEND__,C,y0+65,A);\n visible().slice')
 .replace(/ if\(subset\)button[\s\S]*? else button\(L\+nav/,' button(L+nav')
 .replace(/ txt\(subset\?.*?'125 关当前配置/," txt('125 关候选配置")
 .replace('button(x,y,w,sample.id.slice(1),()=>{',
  'const box=rect(x,y,w,rowH-gap);numbered(c,box,sample,sample===selected);area(box,()=>{')
 .replace('},sample===selected,rowH-gap);','});')
 .replace(/  txt\(id,cx,y\+h\*\.36,.*\n  const label=name;\n  txt\(label,cx,.*\n/,'  caption(c,sample,cx,y,w-side-13,h);\n')
assert(body.includes('numbered(c,box')&&body.includes('caption(c,sample')&&!body.includes('sample===selected,rowH-gap'))
assert(!/subset|switchMode|\bversion\b(?!:)|对照·/.test(body))
const strip=playerRulesPlugin()
const plugins=[{name:'player-rules',setup(api){
  api.onLoad({filter:/[\\/]core[\\/](legacy-kernel|index)\.js$/},({path})=>{
  const converted=strip.transform(readFileSync(path,'utf8'),path)
  if(converted)return {loader:'js',contents:converted.code}
  })
}}]
const stdin={contents:"import {numbered,caption,legendRow} from './labels.mjs';\n"+body,resolveDir:here,sourcefile:'labelled-trial.mjs'}
const {outputFiles}=await build({stdin,plugins,define:{__SAMPLES__:JSON.stringify(samples),__LEGEND__:JSON.stringify(legend)},platform:'browser',format:'iife',bundle:true,write:false,minify:true,target:'es2018'})
const js=outputFiles[0].text
assert(!/(getStorage|setStorage|removeStorage|clearStorage|requestPayment|reportEvent|wx\.login|wx\.authorize|setUserCloudStorage|getFriendCloudStorage|createRewardedVideoAd|adunit-|shareAppMessage|wx\.request|fetch\(|leaderboard|fullPath|proofSha256)/.test(js))
const config=json('wx/dist/project.config.json')
config.projectname='pocket-animal-catcher-1230-labels'
config.description='口袋动物捕捉 · 关卡难度标签独立预览'
mkdirSync(out,{recursive:true})
writeFileSync(resolve(out,'game.js'),js)
writeFileSync(resolve(out,'game.json'),read('wx/dist/game.json'))
writeFileSync(resolve(out,'project.config.json'),JSON.stringify(config,null,2))
assert.deepEqual(readdirSync(out).filter(f=>f!=='project.private.config.json').sort(),['game.js','game.json','project.config.json'])
console.log(samples.length,'candidates including',changes.size,'accepted swaps.',Buffer.byteLength(js),'bytes',hash(js))
