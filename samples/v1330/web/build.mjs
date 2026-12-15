// Compile the standalone review page locally, sharing the verified trial renderer and data gate.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve,dirname} from 'node:path'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
import {build} from 'esbuild'
import {playerPlugins} from '../../v1300/wx/build.mjs'
import {collect} from './data.mjs'
const here=dirname(fileURLToPath(import.meta.url))
const file=f=>resolve(here,f)
const read=f=>readFileSync(file(f),'utf8').replace(/\r/g,'')
const old=f=>read('../../v1230/trial/'+f)
const hash=s=>createHash('sha256').update(s).digest('hex')
const asset=(path,type)=>'data:'+type+';base64,'+readFileSync(file('../../../wechat-minigame/'+path)).toString('base64')
const art=Object.fromEntries(['logo','sky','book','open-album'].map(k=>[k,asset('art/rc2/textures/'+k+'.webp','image/webp')]))
const sound=Object.fromEntries(['click','open','land','hit-1','hit-2','hit-3','suck-1','suck-2','suck-3','close','full','bond','fail','win']
  .map(k=>[k,asset('music/'+(k==='win'?'pixel-magic/victory_pixel_magic_runtime':'leveled-cues/'+k)+'.mp3','audio/mpeg')]))
const mix=JSON.parse(read('../../../wechat-minigame/music/mix-profile.json'))
const smoke=process.argv.includes('--smoke')
const {samples,library}=await collect(smoke)
const pack=JSON.stringify({samples,art,sound,mix}).replaceAll('<','\\u003c')
const p=old('play.mjs')
assert.equal(hash(p),'6baf30fe448821b8a237bbae5c81a1d7525b470177d5604c859ccd93696dfd3c')
function section(from,to){
  const i=from?p.indexOf(from):0,j=to?p.indexOf(to):p.length
  assert(i>=0&&j>i)
  return p.slice(i,j)
}
// Only replace selection, feedback and return navigation. All picks and animation come from the prior trial.
const contents=section(null,'const query=').replace("tab='art'","tab='review'")
  +read('../../v1300/web/journal.mjs')
    .replace(/const category=.*/, 'const category=pair.categoryName')
    .replace('stage3.manual.v1.', 'stage33.review.v1.')
    .replace("if(tab==='record')", "if(tab==='proof')return proofTable(panel);if(tab==='record')")
  +'\n'+read('proof.mjs')+'\n'
  +section('const columns=','  if(!pair.new)').replace('selected=i;pair=samples[i];','selected=i;pair=samples[i];sample=pair;')
  +section('  const {level,id}=sample;','  for(const b of document.querySelectorAll(\'[data-mode]\'))b.setAttribute')
  +section('  const t=performance.now();\n  entry=','$(\'#next\').onclick').replace('version:sample.stats.version','version:1')
  +section('function tell(text)','const percent=x=>').replace("selected===Number(jump.options[jump.options.length-1].value)?'回到首关':'下一关'","'返回选关'").replace("blind?pair.id:pair.name","pair.name")
  +section('function showBook(open)','const requested=')
  +"start(initial);new ResizeObserver(resize).observe(field);"
const src=await build({plugins:playerPlugins(),stdin:{contents,resolveDir:here,sourcefile:'trial.mjs'},format:'iife',bundle:true,write:false,platform:'browser',target:'es2022',minify:true})
const code=src.outputFiles[0].text
assert(!/(removeStorage|clearStorage|requestPayment|reportEvent|wx\.login|setUserCloudStorage|getFriendCloudStorage|createRewardedVideoAd|adunit-|shareAppMessage|wx\.request|fetch\(|leaderboard|proofSha256|fullPath)/.test(code))
const template=old('template.html')
const page=template.replace('Stage2.3 · 难度复核','Stage3.3 · 独立试玩')
  .replace(/    <div class="catalog-title">[\s\S]*?<footer>/,'    <div id="art-card"><div id="world"></div><img id="sprite" alt=""><b id="species"></b><div id="spec"></div><div id="swatches"></div></div>\n    <footer>')
  .replace(/    <nav id="mode"[\s\S]*?<\/nav>/,'    <nav id="mode" aria-label="关卡信息"><span id="tier"></span><a id="chart" href="index.html">返回选关</a></nav>')
  .replace('id="next">下一关','id="next">返回选关')
  .replace(/<nav id="tabs"[\s\S]*?<\/nav>/,'<nav id="tabs" aria-label="试玩手册"><button data-tab="review">验收</button><button data-tab="record">记录</button><button data-tab="difficulty">难度</button><button data-tab="proof">证明</button></nav>')
  .replace('/* STYLE */',()=>old('play.css')+'\n'+read('../../v1300/web/journal.css')+'\n#sprite{object-fit:contain}#panel table{font-variant-numeric:tabular-nums}#panel .pair{background:#faebc8;color:#a13d17}')
  .replace('/* DATA */',()=>pack)
  .replace('/* BUNDLE */',()=>code.replaceAll('</script','<\\/script'))
const dir=smoke?'smoke/':''
mkdirSync(file(dir),{recursive:true})
writeFileSync(file(dir+'play.html'),page)
console.log('Offline trial',samples.length,'levels',Buffer.byteLength(page),'bytes',hash(page))


const home=await build({entryPoints:[file('shelf.mjs')],bundle:true,platform:'browser',format:'iife',target:'es2022',write:false,minify:true})
const shelf=read('shelf.html')
 .replace('/* STYLE */',()=>read('shelf.css'))
 .replace('/* DATA */',()=>JSON.stringify({library,logo:art.logo,sky:art.sky}).replaceAll('<','\\u003c'))
 .replace('/* BUNDLE */',()=>home.outputFiles[0].text.replaceAll('</script','<\\/script'))
writeFileSync(file(dir+'index.html'),shelf)
console.log('Offline collection',library.length,'levels',Buffer.byteLength(shelf),'bytes',hash(shelf))
