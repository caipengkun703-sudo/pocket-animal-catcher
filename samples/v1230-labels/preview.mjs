import {build} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {badgeForEntry} from '../../game/level-badges.mjs'
import {rc2Textures} from '../../wechat-minigame/rc2-assets.mjs'
const root=new URL('./',import.meta.url)
const read=f=>readFileSync(new URL(f,root),'utf8')
const rows=JSON.parse(read('../v1230/review/dashboard.json'))
const cats={domestic:'家养动物',forest:'森林动物',grassland:'草原动物',ocean:'海洋动物',zoo:'动物园动物'}
const backgrounds=await rc2Textures(),images={},summary=new Map()
for(const key of Object.keys(cats)){
 const path='assets/rc2/'+(key==='domestic'?'island':'scenes/'+key)+'.webp'
 images[path]='data:image/webp;base64,'+backgrounds.get(path+'.bin').toString('base64')
}
const csv=[['展示关号','动物','分类','关卡ID','原重制V2','选用V2','当前档位','采用换位','最终关卡指纹']]
const cards=rows.map(r=>{
 const m=r.option||r
 const card={levelId:r.levelId,level:{order:r.internalOrder},sortOrder:r.order,categoryId:r.category,category:cats[r.category],name:r.name,animalId:r.animalId,fingerprint:m.fingerprint,unlocked:true,completed:false}
 const badge=badgeForEntry(card)
 assert(badge)
 summary.set(badge.rank,{...badge,count:(summary.get(badge.rank)?.count||0)+1})
 csv.push([r.order,r.name,card.category,r.levelId,r.V2,m.V2,badge.label,r.option?'是':'否',m.fingerprint])
 return card
})
const badges=[...summary.values()].sort((a,b)=>a.rank-b.rank)
assert.deepEqual(badges.map(b=>b.count),[20,31,49,25])
const rowsCsv=csv.map(row=>row.join(',')).join('\n')+'\n'
writeFileSync(new URL('125关难度标签.csv',root),'\ufeff'+rowsCsv)
const js=(await build({entryPoints:[fileURLToPath(new URL('select.mjs',root))],define:{__CARDS__:JSON.stringify(cards),__SCENES__:JSON.stringify(images)},bundle:true,write:false,minify:true,format:'iife',platform:'browser',target:'es2020'})).outputFiles[0].text
const legend=badges.map((b,i)=>'<div class="line"><b style="background:'+b.fill+';color:'+b.ink+';border-color:'+b.edge+'">'+b.label+'</b><span>'+['≤ 20','> 20 至 30','> 30 至 40','> 40'][i]+' 分</span><strong>'+b.count+' 关</strong></div>').join('')
const html=read('select.html').replace('<!-- LEGEND -->',()=>legend).replace('/* SCRIPT */',()=>js.replaceAll('</script','<\\/script'))
writeFileSync(new URL('index.html',root),html)
console.log('Built offline chapter preview',Buffer.byteLength(html),'bytes')
