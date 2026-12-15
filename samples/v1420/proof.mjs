import {chromium} from 'playwright-core'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
const w='D:/AnimalCatcher/v120-stage4.2-work/',p=await b.newPage({viewport:{width:960,height:1200},offline:true})
const a=JSON.parse(fs.readFileSync(w+'render.json'))
await p.goto(pathToFileURL('D:/AnimalCatcher/v120-stage4.2-review/data.js').href)
const sel=process.argv.slice(2).map(Number)
const sheets=sel.length?[a.filter(x=>sel.includes(x.n))]:[a.filter(x=>x.n<151),a.filter(x=>x.n>=151&&x.n<176),a.filter(x=>x.n>=176&&x.n<196),a.filter(x=>x.n>=196)]
for(const [i,list] of sheets.entries()){
 if(!list.length)continue
 await p.setContent('<style>body{margin:0;background:#e1f2e8}main{display:grid;grid-template-columns:repeat(4,1fr)}section{border:1px solid white;text-align:center;font:13px system-ui}img{width:133px;height:128px;object-fit:contain}img+img{width:94px;image-rendering:pixelated}</style><main>'+list.map(x=>'<section><img src="art/animals/'+x.id+'-hd.png"><img src="art/pixels/'+x.id+'.png"><br>'+x.n+' '+x.name+'</section>').join('')+'</main>')
 await p.evaluate(async()=>await Promise.all([...document.images].map(i=>i.decode())))
 await p.locator('main').screenshot({path:w+(sel.length?'view':('qa'+i))+'.png'})
}
await b.close()
