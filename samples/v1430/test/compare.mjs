import {out,fs,audit,errors,launch,open,ready,go,json,assert} from './common.mjs'
const browser=await launch()
try{
 const p=await open(browser,'quality.html',1080,750)
 const length=await p.locator('option').count()
 assert.equal(length,217+2)
 const media=JSON.parse(fs.readFileSync(out+'/reports/runtime.json')).images
 const worst=media.filter(x=>x.kind==='hd').sort((a,b)=>b.edgeRms-a.edgeRms)[0]
 const test=audit.animals.find(a=>a.id===worst.id)
 await p.selectOption('#item',test.animalId)
 await p.click('#tone')
 await ready(p)
 await p.screenshot({path:out+'/screens/edge.png'})
 await p.selectOption('#kind','shadow')
 await ready(p)
 await p.selectOption('#item','prehistoric')
 await ready(p)
 await p.close()
 const s=await open(browser,'screens.html',990,800)
 const hrefs=await s.evaluate(()=>[...document.querySelectorAll('a[href^="screens/"]')].map(a=>a.getAttribute('href')))
 assert.equal(new Set(hrefs).size,38)
 assert.ok(hrefs.every(f=>fs.existsSync(out+'/'+f)))
 await s.close()
 const t=await open(browser,'index.html',390,844)
 const results=[]
 for(const g of audit.scenes){
   await go(t,g.id)
   const report=await t.evaluate(async()=>{
     const results=[]
     for(const card of document.querySelectorAll('.card')){
       card.click()
       const img=document.querySelector('.portrait img')
       await img.decode()
       results.push([card.dataset.id,document.querySelector('#title').textContent,img.getAttribute('src'),img.naturalWidth,img.naturalHeight])
       document.querySelector('.close').click()
     }
     return results
   })
   results.push(...report)
 }
 assert.equal(new Set(results.map(r=>r[0])).size,210)
 for(const [id,name,file,w,h] of results){
   const r=audit.animals.find(a=>a.animalId===id)
   assert.equal(name,r.name)
   assert.equal(file,'runtime/'+r.category+'/'+r.id+'-hd.webp')
   assert.deepEqual([w,h],[512,512])
 }
 assert.deepEqual(errors,[])
 json('detail-check',{passed:true,offline:true,version:browser.version(),edgeReview:worst.id,screenLinks:hrefs.length,details:results})
 console.log(results.length,worst.id)
}finally{await browser.close()}
