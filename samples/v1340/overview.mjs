// Render static reports and exercise local navigation with networking disabled.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {join,dirname} from 'node:path'
const root=process.argv[2],here=dirname(fileURLToPath(import.meta.url))
const text=f=>readFileSync(join(root,f),'utf8'),j=f=>JSON.parse(text(f))
const levels=j('index.json').levels,animals=j('animals.json').byAnimalId
const cards=levels.map(r=>{
 const row=Object.fromEntries('displayOrder name animalId levelId id categoryName categoryOrder width height pixels balls doublePicks steps label V2 rank'.split(' ').map(k=>[k,r[k]]))
 const link=k=>({file:k.file})
 return {...row,art:Object.fromEntries(Object.entries(r.art).map(([k,f])=>[k,link(f)])),data:link(r.data),proof:link(r.proof),stats:link(r.stats),status:animals[r.animalId].galleryStatus}
})
const groups=j('categories.json').categories.map(g=>g.name)
const html=readFileSync(join(here,'index.template.html'),'utf8').replace('@@DATA@@',JSON.stringify(cards)).replace('@@CATS@@',JSON.stringify(groups)).replace('@@FOX@@',levels[1].art.large.file).replace('@@CHIN@@',levels[178].art.large.file)
writeFileSync(join(root,'index.html'),html)
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'})
const page=await browser.newPage({offline:true,viewport:{width:1560,height:900}})
const errors=[]
page.setDefaultTimeout(3200)
page.setDefaultNavigationTimeout(5500)
page.on('pageerror',e=>errors.push(e.message))
const inks=['#277044','#216394','#b85612','#af2154']
let chart='<style>body{font:20px "Microsoft YaHei";margin:0;background:#f4f6ee;color:#184841}main{padding:40px}h1{margin:8px 0 14px}span{background:white;font-size:18px;border-radius:10px;padding:7px 15px;margin-right:14px;font-weight:bold}section{margin-top:18px;background:white;border-radius:16px;padding:13px 18px 8px}svg{display:block;width:100%}footer{margin-top:24px;font-size:17px;color:#425f59}</style><main><b>口袋动物捕捉　 /　 V1.2.0　 STAGE 3.4</b><h1>210 关 · V2 冻结难度曲线</h1><div>'
chart+=['轻松 ≤ 20','普通 ≤ 30','困难 ≤ 40','挑战 > 40'].map((v,i)=>'<span style="color:'+inks[i]+'">'+v+'　'+levels.filter(t=>t.rank===i+1).length+' 关</span>').join('')+'</div>'
for(let j=0;j<7;j++){
 const sub=levels.slice(30*j,30*j+30)
 const x=i=>60+i*46.5,y=n=>190-n*2.75
 let graph=[0,20,30,40,60].map(k=>'<path d="M35 '+y(k)+'H1440" stroke="#cad8d0" stroke-dasharray="4 4"/><text font-size="14" fill="#4b6661" x="6" y="'+(y(k)+4)+'">'+k+'</text>').join('')
 graph+='<polyline fill="none" stroke-width="2.5" stroke-linejoin="round" stroke="#94b4ac" points="'+sub.map((r,i)=>x(i)+','+y(r.V2)).join(' ')+'"/>'
 graph+=sub.map((r,i)=>'<g font-size="16" text-anchor="middle" font-family="Arial"><circle fill="'+inks[r.rank-1]+'" stroke="white" stroke-width="1.6" r="6" cx="'+x(i)+'" cy="'+y(r.V2)+'"/><text font-weight="bold" fill="'+inks[r.rank-1]+'" x="'+x(i)+'" y="'+(y(r.V2)-11)+'">'+r.V2+'</text><text x="'+x(i)+'" y="214" fill="#3e5554">'+r.displayOrder+'</text></g>').join('')
 chart+='<section><b>第 '+sub[0].displayOrder+' — '+sub.at(-1).displayOrder+' 关</b><svg viewBox="0 0 1446 226">'+graph+'</svg></section>'
}
await page.setContent(chart+'<footer>横轴按全局关号排列，纵轴为 Stage3.3 已验收的 V2 评分。各行按 30 关连续分段，分类索引另见总表。</footer></main>')
assert.equal(await page.locator('circle').count(),210)
await page.locator('main').screenshot({path:join(root,'reports/curve.png')})
const checks=[]
for(const w of [360,1280]){
 await page.setViewportSize({width:w,height:900})
 console.log('size',w);await page.goto(pathToFileURL(join(root,'index.html')).href)
 const count=async n=>assert.equal(await page.locator('#list button').count(),n)
 await count(30)
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
 assert.equal(overflow,0)
 if(w===1280)await page.screenshot({path:join(root,'reports/overview.png')})
 for(let i=1;i<=7;i++){await page.locator('#groups button').nth(i).click();await count(30);assert.equal(await page.locator('#list .id').last().textContent(),'#'+(175+i*5))}
 await page.locator('#reset').click()
 for(const [i,key] of ['approved','pending_review','to_create'].entries()){
  await page.selectOption('#state',key);await count(Math.min([130,4,76][i],30))
  assert((await page.locator('#notice').innerText()).includes(String([130,4,76][i])))
 }
 await page.locator('#reset').click()
 for(let k=0;k<4;k++){
  await page.locator('#bands button').nth(k).click()
  assert((await page.locator('#notice').innerText()).includes(String([32,48,83,47][k])))
 }
 await page.locator('#reset').click()
 for(const q of ['182','蜉蝣','sample-S01','expansion-insect-030']){
  console.log('find',q);await page.fill('#query',q);await count(1);await page.locator('#list button').first().click()
  assert(await page.locator('#details').isVisible())
  await page.locator('.shot img').evaluate(i=>i.decode())
  for(const link of await page.locator('#info a').evaluateAll(aa=>aa.map(a=>a.href)))assert(existsSync(fileURLToPath(link)))
  await page.locator('#close').click()
 }
 await page.locator('#reset').click()
 for(let k=0;k<6;k++)await page.locator('#more').click()
 await count(210)
 await page.locator('summary').click()
 await page.evaluate(()=>Promise.race([Promise.all([...document.images].map(i=>i.decode())),new Promise((_,no)=>setTimeout(()=>no(Error('image timeout')),5000))]))
 console.log('decoded',w)
 const links=await page.locator('nav a').evaluateAll(aa=>aa.map(a=>a.href))
 for(const l of links)if(!l.endsWith('SHA256SUMS.txt'))assert(existsSync(fileURLToPath(l)),l)
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
 checks.push({width:w,overflow,categories:7,grades:4,galleryFilters:3,indexKeys:4,displayed:210})
}
assert.deepEqual(errors,[])
writeFileSync(join(root,'reports/navigation.json'),JSON.stringify({chrome:browser.version(),offline:true,checks,errors},null,2)+'\n')
console.log(checks)
await browser.close()
