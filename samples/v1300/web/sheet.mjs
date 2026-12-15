// Render the real catalog cards into two print sheets. Native PNGs remain embedded and unmodified.
import {chromium} from 'playwright-core'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 const p=await browser.newPage({viewport:{width:1350,height:1550},deviceScaleFactor:1.5,offline:true})
 await p.goto(new URL('index.html',import.meta.url).href)
 await p.addStyleTag({content:'.shell,aside,.tops,.gallery>section>.line{display:none!important}main{margin:0;padding:30px 38px}.gallery{display:block}.tile{padding:11px 17px}.grid{grid-template-columns:repeat(5,1fr);gap:16px}.tile img{height:136px}.tile b{font-size:19px}.tile .line,.tile .badge{font-size:15px}.tile.chosen{background:#fffef7;border-color:#cfdccc;outline:none}h1{margin-bottom:21px;font-size:32px}h1 small{color:#51746a;font-size:18px;font-weight:500;float:right;line-height:52px}'})
 for(const [idx,label] of ['史前动物','昆虫王国'].entries()){
  await p.evaluate(([i,t])=>{document.querySelectorAll('#worlds button')[i].click();document.querySelector('main>h1')?.remove();document.querySelector('main').insertAdjacentHTML('afterbegin','<h1>'+t+'　'+(i?'151—175':'126—150')+'<small>口袋动物捕捉　/　V1.2.0　·　关卡美术验收</small></h1>')},[idx,label])
  assert.equal(await p.locator('.tile').count(),25)
  await p.evaluate(()=>Promise.all([...document.querySelectorAll('.tile img')].map(img=>img.decode())))
  await p.locator('main').screenshot({path:'views/'+(idx?'insects':'prehistoric')+'-25.png'})
 }
}finally{await browser.close()}
