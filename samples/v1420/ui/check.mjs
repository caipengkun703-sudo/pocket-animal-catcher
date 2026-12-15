import {chromium} from 'playwright-core'
import {readFileSync as read,writeFileSync as write,mkdirSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const partial=process.argv.includes('--partial')
const base=resolve(process.argv.slice(2).find(a=>!a.startsWith('--'))||'D:/AnimalCatcher')
const dir=join(base,'v120-stage4.2-review'),frozen=join(base,'animal-catcher-210-v1.2.0-final')
const source=JSON.parse(read(join(frozen,'index.json'),'utf8')).levels
const rows=read(join(frozen,'gallery/to-create-76.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(s=>s.split(','))
const pending=new Set(rows.map(row=>Number(row[0])))
assert.equal(pending.size,76)
const path=f=>join(dir,f),url=f=>pathToFileURL(path(f)).href,sha=f=>createHash('sha256').update(read(f)).digest('hex')
const skipped=new Set()
const db=JSON.parse(read(path('data.js'),'utf8').trim().replace(/^window\.GALLERY=/,'').replace(/;$/,'')).animals
assert.equal(db.length,210)
for(const [i,a] of db.entries()){
 const b=source[i]
 assert.deepEqual([a.id,a.animalId,a.n,a.levelId,a.pos,a.group,a.name,a.status],[b.id,b.animalId,b.displayOrder,b.levelId,b.categoryOrder,b.category,b.name,pending.has(b.displayOrder)?'pending_review':'approved'])
 assert.equal(a.pixel,'art/pixels/'+a.id+'.png')
 assert.equal(a.hd,'art/animals/'+a.id+'-hd.png')
 assert.equal(a.shadow,'art/animals/'+a.id+'-shadow.png')
 assert.equal(sha(path(a.pixel)),b.art.pixel.sha256)
 for(const src of [a.hd,a.shadow]){
   if(partial&&pending.has(a.n)&&!existsSync(path(src)))skipped.add(url(src))
   else{
     assert(existsSync(path(src)),src)
     const png=read(path(src))
     assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20),png[24],png[25]],[512,512,8,6],src)
   }
 }
}
if(partial) console.log('PARTIAL layout checks only. Unavailable art files skipped',skipped.size)
else assert.equal(skipped.size,0)
const chrome=process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser=await chromium.launch({executablePath:chrome,headless:true})
const logs=[],shots=[],leaks=[],errors=[],rotated=[]
const sizes=[[320,568,0,0],[360,640,24,16],[375,667,20,0],[390,844,47,34],[393,852,59,34],[430,932,59,34],[1280,900,0,0]]
const actors=[128,149,152,175]
const groups=['domestic','forest','grassland','ocean','zoo','prehistoric','insect']
const members=g=>source.filter(a=>a.category===g).sort((a,b)=>a.categoryOrder-b.categoryOrder)
const queue=groups.flatMap(g=>members(g).map(a=>a.displayOrder).filter(n=>pending.has(n)))
assert.equal(queue.length,76)
const samples=[129,153,176,181,190,195,199,210]
if(!partial){
 mkdirSync(path('previews'),{recursive:true})
 mkdirSync(path('reports'),{recursive:true})
}
let cards=0,detailCount=0,pixelViews=0,shortcuts=0,steps=0
async function ready(p){
 await p.evaluate(async skip=>{await document.fonts.ready;await Promise.all(Array.from(document.images,i=>skip.includes(i.src)?null:i.decode()))},[...skipped])
}
async function shot(p,name,selector){
 if(partial)return
 await ready(p)
 const file='previews/'+name+'.png', el=selector?p.locator(selector):p
 await el.screenshot({path:path(file),animations:'disabled'})
 shots.push({file,sha256:sha(path(file)),width:read(path(file)).readUInt32BE(16),height:read(path(file)).readUInt32BE(20)})
}
async function open(w,h,scale=2,mobile=true){
 const p=await browser.newPage({offline:true,viewport:{width:w,height:h},deviceScaleFactor:scale,isMobile:mobile,hasTouch:mobile})
 p.setDefaultTimeout(6500)
 p.on('pageerror',e=>errors.push(String(e)))
 p.on('request',req=>{if(!req.url().startsWith(url('').replace(/\/$/,'')+'/'))leaks.push(req.url())})
 p.on('requestfailed',req=>{if(!skipped.has(req.url())&&req.failure()?.errorText!=='net::ERR_ABORTED') errors.push(req.url())})
 await p.goto(url('index.html'))
 return p
}
async function navigate(p,g){
 await p.locator('[data-group="'+g+'"]').click()
 assert.equal(await p.locator('#tabs [aria-pressed=true]').getAttribute('data-group'),g)
 await ready(p)
}
async function panel(p){
 if(await p.locator('#more').isVisible())await p.locator('#more').click()
}
async function mode(p,key){
 await panel(p)
 await p.locator('[data-mode="'+key+'"]').click()
 await ready(p)
 const expected=key==='full'?210:key==='empty'?0:126
 assert.equal(await p.locator('#total').textContent(),expected+' / 210')
}
async function close(p){await p.locator('.close[data-close]').click()}
async function search(p,q){
 await panel(p)
 await p.locator('#query').fill(String(q))
 await p.locator('#search .btn').click()
 await ready(p)
}
async function mobile(w,h,top,bottom){
 const p=await open(w,h,w>810?1:2,w<=810)
 await p.addStyleTag({content:':root{--top:'+top+'px;--bottom:'+bottom+'px}'})
 await ready(p)
 assert.deepEqual(await p.evaluate(()=>window.GALLERY.animals),db)
 assert.equal(await p.locator('#total').textContent(),'210 / 210')
 if(w===1280)await shot(p,'desktop')
 else await shot(p,w+'-prehistoric')
 const event=w>810?'click':'tap'
 await p.locator('[data-dir="1"]')[event]()
 assert.equal(await p.locator('#group').textContent(),'昆虫王国')
 if(w===390)await shot(p,'390-insect')
 await p.locator('[data-dir="1"]')[event]()
 assert.equal(await p.locator('#group').textContent(),'家养动物')
 await p.locator('[data-dir="-1"]')[event]()
 assert.equal(await p.locator('#group').textContent(),'昆虫王国')
 const groupsTested=[]
 for(const g of groups){
    await navigate(p,g)
    const measured=await p.evaluate(([top,bottom])=>{
      const q=s=>document.querySelector(s),r=x=>x.getBoundingClientRect()
      const c=q('#cards'),els=[...c.children], t=q('#tabs [aria-pressed=true]'),tabs=r(q('#tabs'))
      const positions=els.map(x=>r(x))
      c.scrollTop=100000
      const tail=r(els.at(-1)).bottom<=r(c).bottom+1
      c.scrollTop=0
      const last=els.at(-1)
      const ok=els.every(x=>{
        const box=r(x),label=r(x.querySelector('.identity')),tag=x.querySelector('em'),pic=r(x.querySelector('img'))
        return box.left>=r(c).left-1&&box.right<=r(c).right+1&&label.left>=box.left&&label.right<=box.right&&
          (!tag||r(tag).bottom<=pic.top+0.5)&&label.top>=pic.bottom-1&&x.scrollWidth<=x.clientWidth+1
      })
      return {labels:ok,tail,rows:new Set(positions.map(x=>Math.round(x.y))).size,
        columns:new Set(positions.map(x=>Math.round(x.x))).size,visibleTab:r(t).left>=tabs.left-1&&r(t).right<=tabs.right+1,
        ids:els.map(x=>Number(x.dataset.no)),heading:q('#group').textContent,
        progress:q('#progress').textContent,marked:els.filter(e=>e.classList.contains('marked')).length,
        safe:r(q('header')).top>=top&&r(c).bottom<=innerHeight-bottom&&document.body.scrollWidth<=innerWidth&&
          r(last).width>76&&r(c).height>=r(last).height}
    },[top,bottom])
    const group=members(g)
    assert.deepEqual(measured.ids,group.map(x=>x.displayOrder))
    assert.equal(measured.heading,group[0].categoryName)
    assert.equal(measured.progress,'已捕捉 30 / 30')
    assert.equal(measured.marked,group.filter(a=>pending.has(a.displayOrder)).length)
    for(const k of ['labels','tail','safe','visibleTab']) assert(measured[k],[w,g,k,JSON.stringify(measured)].join(' '))
    assert.equal(measured.rows,10);assert.equal(measured.columns,3)
    groupsTested.push(measured)
    if(w===390){
      await p.locator('#cards').evaluate(e=>e.scrollTop=e.scrollHeight)
      await shot(p,'390-'+g+'-end')
    }
 }
 for(const g of groups){
   await panel(p)
   await p.locator('[data-first="'+g+'"]')[event]()
   await ready(p)
   const n=queue.find(item=>db[item-1].group===g)
   assert.equal(await p.locator('#title').textContent(),n+' · '+db[n-1].name)
   shortcuts++
   const inside=await p.evaluate(([t,b])=>{
     const el=document.querySelector('.sheet'),r=el.getBoundingClientRect()
     return r.top>=t&&r.bottom<=innerHeight-b&&el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1
   },[top,bottom])
   assert(inside,w+' sample '+n+' detail clipped')
   for(const key of ['shadow','pixel','hd']){
     await p.locator('[data-view="'+key+'"]')[event]()
     assert.equal(await p.locator('.portrait img').getAttribute('src'),db[n-1][key])
   }
   const total=async()=>parseInt(await p.locator('#total').textContent())
   const last=await total(), btn=p.locator('.card[data-no="'+n+'"]')
   await p.locator('[data-flip]')[event]()
   assert.equal(await total(),last-1)
   assert.equal(await btn.locator('img').getAttribute('src'),db[n-1].shadow)
   await btn[event]()
   await p.locator('[data-flip]')[event]()
   assert.equal(await total(),last)
 }
 for(const g of ['prehistoric','insect']){
   await panel(p)
   await p.locator('#panel [data-scene="'+g+'"]')[event]()
   for(const n of [0,...actors.filter(n=>db[n-1].group===g)]){
     await p.locator('[data-actor="'+n+'"]')[event]()
     await ready(p)
     assert.equal(await p.locator('.stage img').count(),n?2:1)
     if(n)assert.equal(await p.locator('.stage .actor').getAttribute('src'),db[n-1].hd)
     assert(await p.evaluate(()=>{const e=document.querySelector('.sheet');return e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1}),w+' floating island clipped')
     if(w===390&&[128,175].includes(n))await shot(p,'island-'+n)
   }
   await p.locator('[data-jump]')[event]()
   assert.equal(await p.locator('#group').textContent(),g==='insect'?'昆虫王国':'史前动物')
 }
 if(w===390){
   await panel(p);await shot(p,'390-panel');await p.locator('#shut').tap()
   for(const n of samples){
     await search(p,n)
     assert.equal(await p.locator('#title').textContent(),n+' · '+db[n-1].name)
     await shot(p,'detail-'+n)
     if(n===181)for(const v of ['shadow','pixel']){
       await p.locator('[data-view="'+v+'"]').tap()
       await shot(p,v+'-'+n)
     }
     await close(p)
   }
 }
 if(w===390||w===1280){
   await search(p,'210')
   await p.locator('[data-view="pixel"]')[event]()
   await p.locator('[data-step="1"]')[event]()
   assert.equal(await p.locator('#title').textContent(),'176 · 牦牛')
   assert.equal(await p.locator('[data-view][aria-pressed=true]').getAttribute('data-view'),'pixel')
   await p.locator('[data-step="-1"]')[event]()
   assert.equal(await p.locator('#title').textContent(),'210 · 水黾')
   await close(p)
   await search(p,'叶䗛')
   assert.equal(await p.locator('#title').textContent(),'169 · 叶䗛')
   await close(p)
   await search(p,'不存在')
   assert.equal(await p.locator('#matches').textContent(),'没有找到对应的关号或动物')
   await p.locator('#query').fill('豹')
   await p.locator('[data-find="181"]').click()
   assert.equal(await p.locator('#title').textContent(),'181 · 云豹')
   await close(p)
   await mode(p,'demo')
   if(w===390)await shot(p,'390-mixed')
   for(const m of ['empty','full']){
     await mode(p,m)
     for(const g of groups){
       await navigate(p,g)
       assert.equal(await p.locator('#progress').textContent(),'已捕捉 '+(m==='full'?30:0)+' / 30')
       if(w===390&&m==='empty'&&g==='insect')await shot(p,'390-locked')
       const res=await p.evaluate(async ([m,skip])=>{
         const q=s=>document.querySelector(s)
         const results=[]
         const decode=async image=>{if(!skip.includes(image.src)){await image.decode();if(!image.naturalWidth)throw Error('broken '+image.src)}}
         for(const b of document.querySelectorAll('.card')){
            const n=Number(b.dataset.no),a=window.GALLERY.animals[n-1],fresh=a.status==='pending_review'
            const expected=m==='full'?a.hd:a.shadow
            if(b.querySelector('img').getAttribute('src')!==expected||b.classList.contains('marked')!==fresh) throw Error('card '+n)
            if(fresh&&b.querySelector('em').textContent!=='待人工验收')throw Error('status '+n)
            b.click()
            const portrait=q('.portrait img')
            await decode(portrait)
            if(portrait.getAttribute('src')!==expected||q('#title').textContent!==n+' · '+a.name) throw Error('detail '+n)
            if(q('.note span').textContent!==(fresh?'待人工验收':'已验收'))throw Error('detail status '+n)
            if(m==='full'){
              q('[data-view="pixel"]').click()
              if(q('.portrait img').getAttribute('src')!==a.pixel||getComputedStyle(q('.portrait img')).imageRendering!=='pixelated')throw Error('pixel '+n)
              await decode(q('.portrait img'))
            }
            q('.close[data-close]').click()
            results.push(n)
         }
         return results
       },[m,[...skipped]])
       cards+=res.length;detailCount+=res.length
       if(m==='full')pixelViews+=res.length
       assert.deepEqual(res,groupsTested[groups.indexOf(g)].ids)
     }
   }
   await panel(p)
   await p.locator('[data-first=domestic]').click()
   const visited=await p.evaluate(()=>{
     const seen=[]
     for(let i=0;i<76;i++){
        seen.push(+document.querySelector('[data-animal]').dataset.animal)
        document.querySelector('[data-step="1"]').click()
     }
     return seen
   })
   assert.deepEqual(visited,queue)
   steps+=visited.length
   await close(p)
   await mode(p,'demo')
   await p.reload();assert.equal(await p.locator('#total').textContent(),'210 / 210')
   assert.deepEqual(await p.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0])
   await p.goto(url('index.html')+'?animal=128&view=shadow')
   await ready(p)
   assert.equal(await p.locator('#title').textContent(),'128 · 迅猛龙')
   assert.equal(await p.locator('.portrait img').getAttribute('src'),db[127].shadow)
   assert.equal(await p.locator('.note span').textContent(),'已验收')
   await close(p)
   assert.equal(await p.locator('header a').getAttribute('href'),'overview.html')
   assert.equal(await p.locator('.links a').last().getAttribute('href'),'REPORT.md')
 }
 await p.close()
 logs.push({width:w,height:h,top,bottom,groups:groupsTested})
 console.log('PASS geometry',w,h)
}
async function landscape(w,h,side,bottom){
 const p=await open(w,h)
 await p.addStyleTag({content:':root{--left:'+side+'px;--right:'+side+'px;--bottom:'+bottom+'px}'})
 for(const g of groups){
   await navigate(p,g)
   assert(await p.locator('#progress').isVisible())
   assert(await p.evaluate(()=>{const list=document.querySelector('#cards'); list.scrollTop=list.scrollHeight
     return list.lastElementChild.getBoundingClientRect().bottom<=list.getBoundingClientRect().bottom+1&&list.scrollWidth<=list.clientWidth+1&&list.clientHeight>=list.lastElementChild.clientHeight}))
 }
 await shot(p,w+'-landscape')
 await mode(p,'full')
 await panel(p)
 assert.equal(await p.locator('.inner').evaluate(e=>e.scrollTop),0)
 await p.locator('#shut').tap()
 assert.equal(await p.evaluate(()=>document.activeElement?.id),'more')
 await p.locator('.card[data-no="210"]').tap()
 assert.equal(await p.locator('#title').textContent(),'210 · 水黾')
 await p.locator('.lavender').tap()
 assert(await p.locator('#layer').isHidden())
 rotated.push({width:w,height:h,side,bottom,groups:groups.length,panelReset:true})
 await p.close()
 console.log('PASS rotated',w,h)
}
try{
 for(const size of [[667,375,0,0],[844,390,44,21]])await landscape(...size)
 for(const size of sizes)await mobile(...size)
 assert.deepEqual(leaks,[]);assert.deepEqual(errors,[])
 assert.deepEqual([cards,detailCount,pixelViews,steps,shortcuts],[840,840,420,152,49])
 if(!partial){
   const result={platform:'Offline headless Chromium viewport simulation',browser:browser.version(),cards,detailCount,pixelViews,steps,shortcuts,logs,rotated,shots,errors,leaks}
   write(path('reports/ui-check.json'),JSON.stringify(result,null,2)+'\n')
   write(path('reports/ui-check.md'),[
    '# 七类图鉴离线预览检查','',
    '浏览器使用离线模式的 Chrome '+result.browser+'。下表均为模拟视口，安全区单位为 CSS 像素。本轮未用微信真机测试。','',
    '| 视口 | 上下安全区 | 左右安全区 | 分类与末行 |','|---|---|---|---|',
    ...[...logs,...rotated].map(x=>'| '+x.width+' × '+x.height+' | '+(x.top||0)+' / '+x.bottom+' | '+(x.side||0)+' / '+(x.side||0)+' | 7 类通过 |'),'',
    '## 操作核对','',
    '- 竖屏与桌面逐类核对三列十行、冻结顺序、待人工验收标识、完整名称、分类切换及进度。横屏另查末行、进度及面板重开。',
    '- 在 390 × 844 和 1280 × 900 分别切换全解锁、全未解锁。210 张卡片 × 2 状态 × 2 视口，共 '+cards+' 次封面及详情检查。各核对 210 次原生像素画切换与最近邻显示，共 '+pixelViews+' 次。',
    '- 按七类的待验收入口跳转 '+shortcuts+' 次。在手机与桌面模拟视口完整遍历待验原画两轮，共 '+steps+' 次。切换上组和下组时保持当前对照视图。四组 Stage 4.1 样例均归入已验收资源。',
    '- 按名称、关号、部分文字及不存在的名称查找。检查两座浮岛及四只动物的静态展示，检查进度切换、单卡解锁、刷新重置和存储隔离。',
    '- 本地文件加载与脚本运行未见异常，无外部请求。此结果用于核验预览功能和文件映射。新增 76 组美术仍须人工验收。','',
    '[手机预览截图](../previews/index.html) · [逐项记录及截图摘要](ui-check.json)',''
   ].join('\n'))
   const names={'desktop':'桌面图鉴','390-panel':'待验入口','390-mixed':'演示进度','390-locked':'未解锁卡片','shadow-181':'云豹剪影','pixel-181':'云豹像素画'}
   const title=key=>{
     if(names[key])return names[key]
     const [prefix,k]=key.split('-')
     if(prefix==='detail'||prefix==='island')return k+' · '+db[k-1].name+(prefix==='island'?'与浮岛':'详情')
     if(k==='landscape')return prefix+' 横屏'
     const g=source.find(a=>a.category===k)
     return prefix+' '+g.categoryName+(key.endsWith('-end')?'末行':'')
   }
   const links=shots.map(s=>{
      const file=s.file.slice('previews/'.length)
      return '<a href="'+file+'"><img loading="lazy" src="'+file+'" alt="">'+title(file.slice(0,-4))+'</a>'
   })
   write(path('previews/index.html'),'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>图鉴预览截图</title><style>body{font:15px/1.4 system-ui,sans-serif;color:#294959;background:#edf8f9;max-width:1230px;padding:16px;margin:auto}h1{font-size:22px}a{color:#285b4b;font-weight:bold;text-decoration:none}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(156px,44%),1fr));align-items:start;gap:12px}main a{border-radius:15px;background:white;padding:8px;text-align:center}img{display:block;margin-bottom:8px;border-radius:9px;width:100%}</style><h1>图鉴预览截图</h1><p>浏览器模拟尺寸，点图片查看大图。　<a href="../index.html">返回图鉴 ›</a></p><main>'+links.join('')+'</main></html>')
   console.log('PASS',cards,detailCount,pixelViews,steps,shortcuts,shots.length)
 }else console.log('Layout checks only. No report written, skipped files',skipped.size)
}finally{await browser.close()}
