import fs from 'node:fs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
const base='D:/AnimalCatcher/',prev=base+'v120-stage4.1-review/',work=base+'v120-stage4.2-work/',out=base+'v120-stage4.2-review/'
const a=JSON.parse(fs.readFileSync(prev+'art/manifest.json','utf8')).animals
const csv=fs.readFileSync(base+'animal-catcher-210-v1.2.0-final/gallery/to-create-76.csv','utf8').trim().split(/\r?\n/).slice(1).map(l=>l.split(','))
const rows=csv.map(([n,cat,pos,name,aid,lid])=>{
 const x=a[n-1];assert.deepEqual([x.displayOrder,x.categoryName,x.categoryOrder,x.name,x.animalId,x.levelId,x.status],[+n,cat,+pos,name,aid,lid,'to_create']);return x
})
assert.equal(rows.length,76)
fs.writeFileSync(work+'rows.json',JSON.stringify(rows))
for(const path of ['art/animals','art/islands','art/pixels','art/ui'])fs.cpSync(prev+path,out+path,{recursive:true,force:false})
fs.mkdirSync(work+'masters',{recursive:true})
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
const p=await b.newPage({viewport:{width:960,height:1400},offline:true})
await p.goto(pathToFileURL(prev+'index.html').href)
for(const [file,list,width] of [['pixels',rows,120],['reference',[1,7,51,91,102,118,123,125,126,127,128,130,149,151,152,170,175,21].map(n=>a[n-1]),160]]){
 await p.setContent('<style>*{box-sizing:border-box}body{margin:0;font:14px system-ui;background:#fff9ef}main{display:flex;flex-wrap:wrap}section{width:'+width+'px;text-align:center;border:1px solid #ccc}img{display:block;margin:4px auto;width:90%;height:'+(width-20)+'px;object-fit:contain}</style><main>'+list.map(x=>'<section><img src="'+(file==='pixels'?x.pixel.file:x.hd.file)+'" style="image-rendering:'+(file==='pixels'?'pixelated':'auto')+'">'+x.displayOrder+' '+x.name+'</section>').join('')+'</main>')
 await p.locator('main').screenshot({path:work+file+'.png'})
}
await b.close()
