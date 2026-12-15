import { chromium } from 'playwright-core'
import { resolve,dirname,join } from 'node:path'
import { fileURLToPath,pathToFileURL } from 'node:url'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const src=dirname(fileURLToPath(import.meta.url))
const dir=resolve(process.env.ANIMAL_CATCHER_OUTPUT||'D:/AnimalCatcher','v120-stage4.1-art-review')
const {art}=JSON.parse(readFileSync(join(dir,'art/manifest.json'),'utf8'))
copyFileSync(join(src,'prompts.json'),join(dir,'art/prompts.json'))
const img=(item,alt)=>'<img alt="'+alt+'" src="art/'+item.file+'">'
const animal=a=>`<article>
<header><h2>${a.name}</h2><span>第 ${a.order} 关</span></header>
<a title="原尺寸图鉴" class="portrait" href="art/${a.render.file}">${img(a.render,a.name)}</a>
<div class="line">
<a href="art/${a.pixel.file}"><span class="pixel">${img(a.pixel,a.name+'像素画')}</span>关卡像素</a>
<a href="art/${a.previewMask.file}"><span>${img(a.previewMask,a.name+'剪影')}</span>解锁前</a>
</div></article>`
const island=(a,i)=>`<article class="isle"><header><h2>${a.name}</h2><span>${i?'151 — 175':'126 — 150'}</span></header>
<a href="art/${a.render.file}" title="原尺寸浮岛">${img(a.render,a.name)}</a></article>`
const html=`<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>图鉴与主题浮岛 · 口袋动物捕捉</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f7ef;color:#143e46;font:16px/1.5 "Microsoft YaHei",system-ui,sans-serif}
main{max-width:1440px;margin:auto;padding:28px 44px 20px}
header,nav,.brand,footer{display:flex;align-items:center;justify-content:space-between;gap:12px}nav{margin:0 0 23px}nav img{display:block;width:200px}nav a{font-weight:700;padding:11px 24px;background:#19685d;border-radius:24px;color:#fff}
.brand{gap:30px}h1,h2{margin:0}h1{font-size:28px}h2{font-size:23px}span,small,footer{font-size:15px;color:#50706e}small{display:block;letter-spacing:1.6px;font-weight:600}
a{color:#12695d;text-decoration:none}a:hover{text-decoration:underline}a:focus-visible{outline:3px solid #ec9011}
section{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px}article{padding:18px 22px 14px;border-radius:24px;background:#fff;box-shadow:0 2px 1px #254a3810}
article:nth-child(1){background:linear-gradient(#e4f8f6,#fff 70%)}article:nth-child(2){background:linear-gradient(#fdebd9,#fff 70%)}article:nth-child(3){background:linear-gradient(#fff2c3,#fff 70%)}article:nth-child(4){background:linear-gradient(#e8ebff,#fff 70%)}
article span{font-variant-numeric:tabular-nums}a img{display:block;max-width:100%;margin:auto}
.portrait{display:block;margin:12px 0}.portrait img{width:100%;aspect-ratio:1;object-fit:contain}
.line{display:flex;justify-content:space-evenly;padding-top:10px;gap:6px;border-top:1px solid #e2ede6}
.line a{display:flex;align-items:center;flex-direction:column;gap:4px;flex:1;color:#506768;font-size:14px}
.line span{height:74px;display:grid;place-items:center}.line img{max-height:74px}.pixel img{width:98px;max-height:71px;object-fit:contain;image-rendering:pixelated}
.isle{grid-column:span 2;background:linear-gradient(140deg,#d5f1ff,#e5f5eb);position:relative;padding-bottom:8px}
.isle:last-child{background:linear-gradient(140deg,#e1f5da,#fff3db)}.isle img{width:84%;margin:2px auto 0}
footer{margin-top:17px}footer a{font-size:15px}
@media(max-width:990px){main{padding:20px}section{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}nav img{display:none}h1{font-size:23px}.brand{gap:0}h2{font-size:20px}.isle img{width:85%}}
@media(max-width:620px){main{padding:12px}section{gap:9px}header{display:block}nav{margin:6px 0 16px}nav a{font-size:13px;padding:9px 12px}h1{font-size:19px}h2{font-size:17px}small,span,footer{font-size:12px}.line a{font-size:11px}.line span{height:40px}.line img{max-height:40px}.pixel img{max-width:54px;max-height:39px}article{border-radius:15px;padding:12px}.isle header{display:flex}.isle img{width:100%;margin:9px auto}.portrait{margin:5px 0}footer{display:block}footer a{display:block;margin-top:9px}}
@media print{nav a,footer a{display:none}}
</style></head>
<body><main>
<nav><div class="brand"><img src="ui/assets/rc2/logo.webp" alt="口袋动物捕捉"><div><small>V1.2.0　/　STAGE 4.1</small><h1>图鉴样例与主题浮岛</h1></div></div><a href="ui/index.html">打开交互原型　→</a></nav>
<section>${art.slice(0,4).map(animal).join('')}${art.slice(4).map(island).join('')}</section>
<footer><div>点图查看透明原图。四张图鉴均为 512 × 512，解锁前后使用同一轮廓。</div><a href="art/manifest.json">查看资源索引　↗</a></footer>
</main></body></html>`
const file=join(dir,'index.html')
writeFileSync(file,html)
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 for(const width of [1440,390,320]){
  const p=await browser.newPage({viewport:{width,height:1000},offline:true,deviceScaleFactor:1})
  await p.goto(pathToFileURL(file).href);await p.waitForFunction(()=>[...document.images].every(i=>i.complete&&i.naturalWidth>0))
  assert.equal(await p.locator('article').count(),6)
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  if(width===1440)await p.screenshot({path:join(dir,'art-review.png'),fullPage:true})
  await p.click('nav a')
  await p.waitForSelector('#targets [aria-label="赤狐"]')
  console.log(width,'art and prototype ready')
  await p.close()
 }
}finally{await browser.close()}
