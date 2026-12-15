import {chromium} from 'playwright-core'
import {fileURLToPath} from 'node:url'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const dir=new URL(process.argv.includes('--smoke')?'smoke/':'./',import.meta.url)
const path=p=>fileURLToPath(new URL(p,dir))
mkdirSync(path('checks'),{recursive:true})
const html=readFileSync(path('index.html'),'utf8')
const {library}=JSON.parse(html.match(/id="pack">([\s\S]*?)<\/script>/)[1])
const fresh=library.filter(r=>r.order>175)
const browser=await chromium.launch({channel:'chrome',headless:true})
const report={browser:browser.version(),method:'file://, offline',html:createHash('sha256').update(html).digest('hex'),screens:[],levels:library.length,fresh:fresh.length}
try{
 for(const [width,height] of [[1366,845],[390,844],[320,568],[360,640],[768,1024],[430,932]]){
   const page=await browser.newPage({offline:true,viewport:{width,height}})
   const errors=[]
   page.on('pageerror',e=>errors.push(String(e)))
   page.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))errors.push(r.url())})
   await page.goto(new URL('index.html',dir).href)
   await page.waitForSelector('#picks .tile')
   const snap=async n=>page.screenshot({path:path('checks/'+n+'-'+width+'.png'),fullPage:true})
   await snap('home')
   if(width===1366){
     const display=await page.evaluate(async()=>{
       const found=[]
       const query=document.querySelector('#search')
       for(let i=1;i<=175;i++){
         query.value=String(i)
         document.querySelector('#go').click()
         await document.querySelector('#focus img').decode()
         found.push(document.querySelector('#focus b').textContent)
       }
       document.querySelector('#list').click()
       return found
     })
     assert.deepEqual(display,library.slice(0,175).map(r=>'第 '+r.order+' 关 · '+r.name))
     report.frozenSearchAndDecode=display.length
   }
   const screen=await page.evaluate(async()=>{
     let overflow=0,missing=0
     const rows=[]
     const click=t=>document.querySelector(t).click()
     const measure=()=>{overflow=Math.max(overflow,document.documentElement.scrollWidth-innerWidth)}
     for(const b of [...document.querySelectorAll('[data-cat]:not(:disabled)')]){
       click('[data-cat="'+b.dataset.cat+'"]')
       measure()
       for(const card of [...document.querySelectorAll('.tile')]){
         click('[data-id="'+card.dataset.id+'"]')
         await document.querySelector('.subject').decode()
         rows.push([document.querySelector('#animal').textContent,document.querySelector('#start').href.split('?')[1]])
         measure()
       }
     }
     click('#line')
     document.querySelector('#graph').focus()
     measure()
     const text=document.querySelector('#readout').textContent
     return {overflow,missing,rows,text}
   })
   await snap('chart')
   assert.equal(screen.overflow,0)
   assert.deepEqual(screen.rows,fresh.map(s=>[s.name,'id='+s.id]))
   await page.locator('#scope').click()
   await page.locator('#search').fill('赤狐')
   await page.keyboard.press('Enter')
   assert((await page.locator('#focus').innerText()).includes('赤狐'))
   assert.equal(await page.locator('#run').count(),0)
   await page.locator('#jump').click()
   await page.locator('#search').fill('第179关')
   await page.locator('#go').click()
   if(fresh.some(r=>r.order===179))assert.equal(await page.locator('#animal').textContent(),'龙猫')
   if(width===390||width===1366){
     await page.locator('#start').click()
     await page.waitForSelector('#title')
     if(width<700)await page.locator('#journal-button').click()
     await page.locator('#memo').fill('操作正常')
     await page.locator('#save').click()
     if(width<700)await page.locator('#close').click()
     await page.locator('#chart').click()
     await page.waitForSelector('#export')
     const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()])
     const data=JSON.parse(readFileSync(await download.path(),'utf8'))
     assert.equal(data.entries.find(r=>r.review)?.review.memo,'操作正常')
     assert.equal(data.entries.length,fresh.length)
   }
   assert.deepEqual(errors,[])
   report.screens.push({width,height,overflow:screen.overflow,selected:screen.rows.length,chart:screen.text,notesExport:width===390||width===1366})
   await page.close()
   console.log(width,'passed')
 }
 writeFileSync(path('checks/browser-home.json'),JSON.stringify(report,null,2)+'\n')
}finally{await browser.close()}
