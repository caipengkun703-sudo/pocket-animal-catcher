import {chromium} from 'playwright-core'
import {readFileSync as read, writeFileSync as write} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const base=resolve(process.argv[2]||'D:/AnimalCatcher')
const dir=join(base,'v120-stage4.1-review'),root=join(dir,'previews')
const check=JSON.parse(read(join(dir,'reports/preview-check.json')))
const samples=JSON.parse(read(join(dir,'art/manifest.json'))).animals.filter(a=>a.status==='pending_review')
const heading='<header><div><small>口袋动物捕捉　/　V1.2.0 STAGE 4.1</small><h1>手机卡片与详情</h1>浏览器模拟 390 × 844　·　四组样例待验收</div><a href="../index.html">打开图鉴　›</a></header>'
const show=(image,caption)=>'<a href="'+image+'.png"><img src="'+image+'.png" alt="'+caption+'"><span>'+caption+'</span></a>'
const each=({displayOrder:n,name})=>'<article><h2>'+n+' · '+name+'</h2><div class="pair">'+show('card-'+n+'-hd','已解锁')+show('card-'+n+'-shadow','未解锁')+'</div>'+show('detail-'+n,'原画详情')+'<a class="view" href="locked-'+n+'.png">查看剪影详情　›</a></article>'
const more=(title,entries)=>'<h2>'+title+'</h2><section>'+entries.map(item=>show(...item)).join('')+'</section>'
const block='<div id="samples">'+heading+'<section>'+samples.map(each).join('')+'</section></div>'
const extra=more('七类图鉴与预览设置',[['390-prehistoric','史前动物'],['390-insect','昆虫王国'],['390-forest','森林动物'],['390-panel','预览设置'],['390-zoo-end','动物园末行'],['390-insect-end','昆虫王国末行']])+
 more('浮岛与动物位置',[['island-prehistoric','史前世界'],['island-128','迅猛龙'],['island-149','猛犸象'],['island-insect','昆虫王国'],['island-152','蜜蜂'],['island-175','光明女神蝶']])+
 more('手机竖屏适配',check.logs.slice(0,6).map(a=>[a.width+'-prehistoric',a.width+' × '+a.height]))+
 more('横屏与桌面适配',[['667-landscape','667 × 375'],['844-landscape','844 × 390'],['desktop','1280 × 900']])+
 more('对照总览',[['style-comparison','新旧画风'],['two-islands','分类场景']])
const page='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>图鉴手机预览 · 口袋动物捕捉</title><style>'+
 '*{box-sizing:border-box}body{margin:0;background:#eef8f4;color:#215568;font:15px/1.5 system-ui,"Microsoft YaHei",sans-serif}main{max-width:1150px;margin:auto;padding:14px}#samples{background:#dff2f7;border-radius:26px;padding:22px}section{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}header{display:flex;align-items:center;justify-content:space-between;margin-bottom:20px}header a{background:#347e62;color:white;padding:10px 14px;border-radius:12px;white-space:nowrap}small{font-weight:700}h1,h2{margin:4px 0}main>h2{margin:30px 0 15px}article,section>a{border-radius:16px;background:#fffef7;text-align:center;padding:12px}article h2{font-size:18px}img{display:block;width:100%;border-radius:8px}a{display:block;text-decoration:none;color:#275e57;font-size:14px;font-weight:600}span{display:block;margin-top:7px}a.view{font-size:13px;margin:10px 0 0;color:#4b6873}.pair{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0}.pair a{font-size:12px}main>section:nth-last-child(-n+2){grid-template-columns:repeat(2,minmax(0,1fr))}@media(max-width:740px){section{grid-template-columns:1fr 1fr;gap:7px}#samples{padding:7px}main{padding:6px}header{font-size:12px;flex-wrap:wrap;gap:8px}.pair{gap:4px}article,section>a{padding:6px}article h2{font-size:14px}}'+
 '</style><body><main>'+block+extra+'</main></body></html>'
write(join(root,'index.html'),page)
const b=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'})
try {
 const p=await b.newPage({viewport:{width:1200,height:1080},offline:true})
 await p.goto(pathToFileURL(join(root,'index.html')).href)
 await p.evaluate(async()=>Promise.all(Array.from(document.images,im=>im.decode())))
 assert.deepEqual(new Set(await p.locator('a[href$=".png"]').evaluateAll(links=>links.map(a=>'previews/'+a.getAttribute('href')))),new Set(check.shots.map(x=>x.file)))
 for (const s of check.shots) assert.equal(createHash('sha256').update(read(join(dir,s.file))).digest('hex'),s.sha256)
 await p.locator('#samples').screenshot({path:join(root,'sample-cards.png')})
 await p.setViewportSize({width:320,height:600})
 assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
 console.log('Verified '+check.shots.length+' preview images')
}finally{await b.close()}
