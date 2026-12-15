// Build the offline selection experiment against the frozen playable trial. Keep its data and runtime intact.
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {difficultyBadge,badgeForScore} from '../../../game/level-badges.mjs'
import {fingerprint} from '../../../packages/analysis/index.mjs'
const root=new URL('../',import.meta.url), frozen=new URL('../v1230/',root)
const read=(url)=>readFileSync(url,'utf8')
const file=f=>read(new URL(f,import.meta.url)), source=f=>read(new URL('trial/'+f,frozen))
const old=read(new URL('play.html',frozen))
const [_,pack]=old.match(/<script type="application\/json" id="pack">([\s\S]*?)<\/script>/)
const {samples}=JSON.parse(pack)
const stats=JSON.parse(read(new URL('review/dashboard.json',frozen)))
assert.equal(samples.length,125)
for(const [i,row] of samples.entries()){
  for(const candidate of ['old','new']){
    const test=row[candidate]
    if(!test) continue
    const expected=candidate==='new'?stats[i].option:stats[i]
    assert.equal(test.level.id,stats[i].levelId)
    assert.equal(test.proof.fingerprint,expected.fingerprint)
    assert.equal(test.stats.V2,expected.V2)
    assert.equal(await fingerprint(test.level),test.proof.fingerprint)
    assert.deepEqual(difficultyBadge(test.level.id,candidate==='new'?'proposal':'current'),badgeForScore(test.stats.V2))
  }
}
// Inject only into the frozen selector. A missing or ambiguous hook stops the build.
function once(src,anchor,add){
 const parts=src.split(anchor)
 assert.equal(parts.length,2,anchor)
 return parts.join(add)
}
let src=once(source('play.mjs'),'function fillMenu(){',file('badges.mjs')+'\nfunction fillMenu(){')
src=once(src,"if(show)jump.add(new Option('第 '+s.order+' 关'+(s.new?' ★':'')+(blind?'':' · '+s.name),String(i)))","if(show)jump.add(new Option(optionTitle(s),String(i)))")
src=once(src,'jump.value=String(selected)','jump.value=String(selected); decorateSelection(jump,samples[selected]);')
src=once(src,"b.setAttribute('aria-current',String(i===selected));","decorateTile(b,samples[i]);b.setAttribute('aria-current',String(i===selected));")
// The approved queue is the default for all 125 entries. The original queue remains opt-in on the eight pairs.
for (const [from,to] of [
 ["query.get('v')==='compare'?'new':'old'","query.get('v')==='original'?'original':'candidate'"],
 ["mode==='new'?'建议配置':'当前配置'","mode==='original'?'原队列':'重制候选'"],
 ['pocket-animal.stage2.3.queue-review.1','pocket-animal.stage2.3.label-review.1'],
 ['stage23-review.json','stage23-label-review.json'],
 ["if(!pair.new)mode='old'","if(!pair.new)mode='candidate'"],
 ["const alternate=$('[data-mode=new]')","const alternate=$('[data-mode=original]')"],
 ["pair.new?'建议配置':'无建议版'","pair.new?'原队列':'无对照版'"],
 ['sample=pair[mode];',"sample=mode==='original'?pair.old:pair.new??pair.old;"],
 ['pair.new?[pair.old,pair.new]','pair.new?[pair.new,pair.old]'],
 ['<th>当前</th>','<th>重制候选</th>'],
 ['<th>建议</th>','<th>原队列</th>'],
 ['当前版复核历史逐局记录，建议版为本轮独立试算。','复用 Stage2.3 已验证记录，含 8 个换位候选。'],
 ['本关无换位建议。','本关保留原队列。'],
 ["'保留当前','建议采用换位'","'保留候选','建议改回原队列'"],
 ["'待验','保留当前','需要复测'","'待验','保留候选','需要复测'"],
 ['逐步状态、绑定触发和剩余像素见交付目录','重制候选的逐步状态及绑定记录见交付目录。原队列请查看上方路径。'],
 ["${mode==='old'?'remaster-125-v2-candidate/proofs':'proposals/data'}/","remaster-125-v2-candidate/proofs/"]
]) src=once(src,from,to)
const js=(await build({stdin:{contents:src,resolveDir:fileURLToPath(new URL('trial/',frozen)),sourcefile:'selection.mjs'},format:'iife',platform:'browser',write:false,bundle:true,target:'es2022',minify:true})).outputFiles[0].text
const page=source('template.html')
 .replace('回到曲线','返回关卡选择')
 .replace('data-mode="old">当前配置','data-mode="candidate">重制候选')
 .replace('data-mode="new">建议配置','data-mode="original">原队列')
 .replace('队列复核','难度标签')
 .replace('难度曲线 ↗','关卡选择')
 .replace('/* STYLE */',()=>source('play.css').replace('[data-mode=new]','[data-mode=original]')+'\n'+file('badges.css'))
 .replace('/* DATA */',()=>pack)
 .replace('/* BUNDLE */',()=>js.replaceAll('</script','<\\/script'))
assert(page.includes('关卡选择'))
writeFileSync(new URL('play.html',root),page)
console.log('Built labeled offline trial:',samples.length,'levels,',samples.filter(x=>x.new).length,'paired alternatives,',Buffer.byteLength(page),'bytes')
