// Condensed sheet for a first look. Offline browser layout only.
import { chromium } from 'playwright-core'
import { readFileSync as read } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const root='D:/AnimalCatcher/v120-stage4.2-review/'
const rows=JSON.parse(read(root+'art/manifest.json')).animals
const picks=[176,181,187,191,197,132,174].map(i=>rows[i-1])
assert(picks.every(a=>a.status==='pending_review'))
assert.equal(new Set(picks.map(x=>x.category)).size,7)
const b=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'})
try{
 const p=await b.newPage({viewport:{width:1490,height:540},offline:true})
 await p.goto(pathToFileURL(root+'data.js').href)
 const cards=picks.map(a=>'<article><small>'+a.categoryName+'</small><img class="painting" src="'+a.hd.file+'"><h2><span>'+a.displayOrder+'</span> '+a.name+'</h2><footer><img src="'+a.shadow.file+'"><img class="pixel" src="'+a.pixel.file+'"></footer></article>')
 await p.setContent('<style>*{box-sizing:border-box}body{margin:0;font:16px system-ui,"Microsoft YaHei";color:#244b56}main{padding:28px;background:#fffdf6}header{display:flex;align-items:center;justify-content:space-between;margin:2px 0 26px}strong{font-size:32px}b{color:#824111;font-size:19px;background:#ffeac2;border-radius:28px;padding:10px 20px}section{display:grid;gap:10px;grid-template-columns:repeat(7,1fr)}article{text-align:center;padding:13px 6px;background:linear-gradient(#e1f3ed,#edf4ec);border-radius:20px}article:nth-child(even){background:linear-gradient(#fff0d5,#fff7e8)}small{display:inline-block;padding:3px 10px;font-size:17px;font-weight:700}img{object-fit:contain}.painting{display:block;width:100%;height:180px;margin:9px auto}h2{font-size:21px;margin:10px 0}span{font-size:17px;color:#466d72}footer{border-radius:12px;margin:8px 5px 0;display:flex;justify-content:space-around;background:#ffffffb0}footer img{width:74px;height:76px;padding:5px}.pixel{image-rendering:pixelated}p{margin:18px 0 0;font-size:16px;color:#56767a}</style><main><header><strong>口袋动物捕捉　·　七类新增图鉴选览</strong><b>76 组待人工验收</b></header><section>'+cards.join('')+'</section><p>V1.2.0　 /　STAGE 4.2　　　每类选取一组，原画下方依次为同轮廓剪影与冻结关卡像素画。</p></main>')
 await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()))})
 await p.locator('main').screenshot({path:root+'previews/selection.png'})
}finally{await b.close()}
