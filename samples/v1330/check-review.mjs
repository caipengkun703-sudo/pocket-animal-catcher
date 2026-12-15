import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {existsSync,writeFileSync} from 'node:fs'
const dist=process.env.STAGE33_REVIEW||'D:/AnimalCatcher/v120-stage3.3-review'
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'})
const p=await browser.newPage({offline:true})
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
const results=[]
for(const width of [360,1280]){
 await p.setViewportSize({width,height:860})
 await p.goto(pathToFileURL(dist+'/index.html').href)
 await p.waitForSelector('#rows tr',{timeout:3000})
 const links=await p.locator('a').evaluateAll(aa=>aa.map(a=>a.href))
 for(const l of links)if(!l.endsWith('SHA256SUMS.txt')||existsSync(dist+'/SHA256SUMS.txt'))assert(existsSync(fileURLToPath(l)),l)
 assert.equal(await p.locator('#rows tr').count(),35)
 const over=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
 assert.equal(over,0)
 for(let i=1;i<=8;i++){
  await p.locator('#choose button').nth(i).click()
  assert.equal(await p.locator('#rows tr').count(),i===8?6:5)
 }
 if(width===1280){await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:dist+'/reports/overview.png',fullPage:true})}
 await p.locator('#first a').first().click()
 await p.getByText('水黾',{exact:true}).first().waitFor({timeout:3000})
 assert.match(p.url(),/order=210/)
 results.push({width,verifiedLinks:links.length,overflow:over,selected:'水黾'})
}
assert.deepEqual(errors,[])
console.log(results)
await browser.close()
