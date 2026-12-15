import {chromium} from 'playwright-core'
import {fileURLToPath} from 'node:url'
import {writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const host=await chromium.launch({channel:'chrome',headless:true})
const path=new URL('index.html',import.meta.url).href
mkdirSync('views',{recursive:true})
const result={chrome:host.version(),screen:[],requests:[],errors:[]}
const smoke=process.argv.includes('--partial')
try{
for(let [width,height] of [[1366,850],[390,844],[360,640],[768,1024],[1024,768]]){
 const c=await host.newContext({viewport:{width,height},offline:true}),p=await c.newPage()
 p.on('pageerror',e=>result.errors.push(String(e)));p.on('request',r=>{if(r.url().startsWith('http'))result.requests.push(r.url())})
 await p.goto(path);await p.waitForSelector('.tile')
 assert(await p.evaluate(()=>Array.from(document.images).every(x=>x.naturalWidth)))
 const n=async()=>p.locator('.tile').count()
 if(!smoke)assert.equal(await n(),25)
 if(width===1366||width===390)await p.screenshot({path:'views/home-'+width+'.png'})
 await p.locator('#worlds button').nth(1).click()
 if(!smoke)assert.equal(await n(),25)
 if(width===1366)await p.screenshot({path:'views/insect.png'})
 await p.locator('#chart').click()
 if(width===1366)await p.locator('#plots').screenshot({path:'views/curve.png'})
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)
 await p.locator('[data-pick="S04"]').click()
 assert.equal(await p.locator('h1').innerText(),'兰花螳螂')
 await p.locator('#find').fill('128');assert.equal(await n(),1);await p.locator('#find').press('Enter')
 assert.equal(await p.locator('h1').innerText(),'迅猛龙')
 if(smoke){await c.close();continue}
 await p.locator('#find').fill('');await p.locator('#kind').selectOption('new');assert.equal(await n(),22)
 await p.locator('#worlds button').nth(1).click();assert.equal(await n(),23)
 await p.locator('#kind').selectOption('all')
 let count=0
 for(let i=1;i<=4;i++){await p.locator('#filters button').nth(i).click();count+=await n()}
 assert.equal(count,25)
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)
 await p.locator('#find').fill('175');await p.locator('.tile').click()
 await p.locator('#edit').click();await p.locator('#states button').nth(2).click();await p.locator('#tags button').nth(2).click()
 await p.locator('#memo').fill('仅在临时会话验证备注');await p.locator('#save').click()
 await p.locator('a.play').click();await p.waitForSelector('#chart')
 assert.equal(await p.locator('#title').innerText(),'光明女神蝶')
 await p.locator('#chart').click();await p.waitForSelector('#edit');await p.locator('#edit').click()
 assert.equal(await p.locator('#memo').inputValue(),'仅在临时会话验证备注')
 await p.keyboard.press('Escape')
 const download=p.waitForEvent('download');await p.locator('#export').click()
 const dl=await download;assert.equal(dl.suggestedFilename(),'stage3-review-notes.json')
 result.screen.push({width,height,categoryFilter:true,chartPick:true,search:true,playReturn:true,notesRoundTrip:true,export:true})
 await c.close()
}
assert.deepEqual(result.errors,[]);assert.deepEqual(result.requests,[])
if(!smoke)writeFileSync('views/verification.json',JSON.stringify(result,null,2)+'\n')
console.log('Gallery OK',result.screen.length)
}finally{await host.close()}
