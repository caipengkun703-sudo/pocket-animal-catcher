// Local, offline review boards only. The manifest is authoritative. Asset files are read-only.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync as read,writeFileSync as write,existsSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {chromium} from 'playwright-core'
const src=dirname(fileURLToPath(import.meta.url))
const root=resolve(process.env.ANIMAL_CATCHER_OUTPUT||'D:/AnimalCatcher')
const old=join(root,'v120-stage4.1-review'),dest=join(root,'v120-stage4.2-review')
const layout=process.argv.includes('--layout')
const folder=layout?old:dest
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const prev=JSON.parse(read(join(old,'art/manifest.json')))
const db=layout?prev:JSON.parse(read(join(dest,'art/manifest.json')))
const catalog=read(join(root,'animal-catcher-210-v1.2.0-final/gallery/to-create-76.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(x=>x.split(','))
assert.equal(catalog.length,76)
assert.deepEqual(catalog.map(([n,cat,pos,name,animal,level])=>[+n,cat,+pos,name,animal,level]),
 prev.animals.filter(a=>a.status==='to_create').map(a=>[a.displayOrder,a.categoryName,a.categoryOrder,a.name,a.animalId,a.levelId]))
const toCreate=new Set(catalog.map(a=>+a[0]))
const category=['domestic','forest','grassland','ocean','zoo','prehistoric','insect']
const named=['家养动物','森林动物','草原动物','海洋动物','动物园','史前动物','昆虫王国']
const slot=n=>String(n).padStart(2,'0')
const asUrl=p=>pathToFileURL(p).href
const numbers=a=>a.map(a=>a.displayOrder)
const comparisons=[
 ['牛类','牦牛、野牛与水牛','看肩峰、长毛的下缘、角根位置和角尖的走向。',[176,188,98,59]],
 ['猫科','斑纹与猫科体态','看云状斑块、环斑、实心斑点与条纹，再比较耳朵、腿长和尾长。',[181,184,97,187,50]],
 ['貂与獭','貂与水獭','看耳朵、吻部和脚掌的比例。遮去毛色，比较长躯、短肢和尾部。',[178,182,191,200]],
 ['鹿科','驯鹿、驼鹿与梅花鹿','比较角的分叉与掌状轮廓、口鼻长度、肩颈高度和体侧斑点。',[185,99,87]],
 ['海洋鱼类','金枪鱼与其他海洋鱼类','沿背鳍到尾柄观察身体的流线，再比较尾鳍分叉、口部和鱼身厚度。',[192,34,92,61,195]],
 ['鲨鱼','巨齿鲨与大白鲨','比较头部和上颚的宽度、牙齿轮廓、背鳍位置及躯干厚度。',[202,52]],
 ['长颈恐龙','阿根廷龙、腕龙与梁龙','观察颈部抬高的角度、前后肢高度、躯干体量和长尾走向。',[203,129,136]],
 ['犀牛','披毛犀与白犀牛','观察额头至肩部的线条、角的形状、毛发边缘和皮肤褶皱。',[204,33]],
 ['蜂类','蜜蜂与大黄蜂','比较头胸比例、腰部收束、翅面形状和腹部末端。',[152,160]],
 ['蝶与蛾','蝶类与长尾蛾','比较前后翅的弧度、翅尾长度和触角。注意边缘斑点与翅脉是否清楚。',[153,162,175,173,174]],
 ['甲虫','角、颚与鞘翅','比较头角、上颚、前足和吻部的轮廓，以及鞘翅的长宽比例。',[155,206,171,158,172]]
]
const book={rows:{},all:[],new:[],compare:[]}
assert.equal(db.animals.length,210)
for(let i=0;i<db.animals.length;i++){
 const a=db.animals[i],prevA=prev.animals[i],n=a.displayOrder,fresh=toCreate.has(n)
 assert.equal(i+1,n)
 for(const key of ['displayOrder','id','name','animalId','levelId','category','categoryName','categoryOrder'])assert.equal(a[key],prevA[key],key+' '+n)
 if(layout&&fresh)continue
 if(!layout)assert.equal(a.status,fresh?'pending_review':'approved')
 const paths={}
 for(const key of ['hd','shadow','pixel']){
  const file=key==='pixel'?'art/pixels/'+a.id+'.png':'art/animals/'+a.id+'-'+key+'.png'
  assert.equal(a[key].file,file)
  const hash=sha(read(join(folder,file)))
  assert.equal(hash,a[key].sha256,file)
  if(!fresh||key==='pixel')assert.equal(hash,prevA[key].sha256)
  paths[key]=file
 }
 book.rows[n]={n,name:a.name,fresh,...paths}
}
assert.equal(Object.keys(book.rows).length,layout?134:210)
for(const [i,c] of category.entries()){
 const all=db.animals.filter(a=>a.category===c).sort((a,b)=>a.categoryOrder-b.categoryOrder)
 const name=named[i],group=all.filter(a=>book.rows[a.displayOrder])
 assert(all.every(a=>a.categoryName===name))
 assert.deepEqual(all.map(a=>a.categoryOrder),Array.from({length:30},(_,i)=>i+1))
 const newer=all.filter(a=>toCreate.has(a.displayOrder))
 assert.equal(newer.length,[5,5,5,5,5,25,26][i])
 book.all.push({title:name,ids:numbers(group),label:name})
 if(layout)continue
 const pages=i>=5?5:1
 for(let j=0;j<pages;j++){
  const ids=numbers(newer.slice(j*5,j===pages-1?undefined:(j+1)*5))
  assert(ids.length===5||ids.length===6)
  book.new.push({title:name+(pages>1?'　'+(j+1)+' / '+pages:''),label:name+(pages>1?' '+(j+1):''),ids})
 }
}
for(const [label,title,hint,ids] of comparisons){
 const valid=ids.filter(n=>book.rows[n])
 if(layout&&valid.length!==ids.length)continue
 assert.equal(valid.length,ids.length)
 book.compare.push({title,hint,ids,label})
}
if(layout){
 // Only documented, approved work is displayed for preflight. No new IDs, placeholder files or review screenshots are written.
 const ids=[126,127,128,130,149,151]
 book.compare.push({title:'既有图鉴版式检查',label:'已验收',hint:'仅供检查版式',ids:ids.slice(0,2)})
 book.new.push({title:'已验收资源版式检查',label:'已验收',ids})
}else{
 assert.equal(book.compare.length,11)
 assert.equal(book.new.length,15)
 assert.equal(book.all.length,7)
 assert.deepEqual([...book.new.flatMap(c=>c.ids)].sort((a,b)=>a-b),[...toCreate])
}
const html=read(join(src,'overview.html'),'utf8').replace('/*BOOK*/',JSON.stringify(book).replaceAll('<','\\u003c'))
const target=join(dest,'boards')
if(!layout){
 mkdirSync(target,{recursive:true})
 write(join(dest,'overview.html'),html)
}
const browser=await chromium.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
const output=[],problems=[]
const fg=async(w,h,scale)=>{
 const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:scale,offline:true})
 page.setDefaultTimeout(15000)
 page.on('pageerror',e=>problems.push(e.message))
 page.on('request',q=>{if(!q.url().startsWith(asUrl(folder)+'/'))problems.push('unexpected request '+q.url())})
 page.on('requestfailed',q=>{if(q.failure()?.errorText!=='net::ERR_ABORTED')problems.push('failed '+q.url())})
 if(layout){
  await page.goto(asUrl(join(old,'review.html')))
  await page.setContent(html)
 }else await page.goto(asUrl(join(dest,'overview.html')))
 return page
}
async function check(p,mode,list,combo=false){
 const results=await p.evaluate(async()=>{
   await document.fonts.ready
   await Promise.all(Array.from(document.images,img=>img.decode()))
   const board=document.querySelector('#board')
   const rect=e=>e.getBoundingClientRect(),overflow=el=>el.scrollWidth>el.clientWidth+1
   const cards=Array.from(board.querySelectorAll('article'))
   const issues=[]
   if(document.body.scrollWidth>innerWidth||overflow(board))issues.push('page overflow')
   for(const item of board.querySelectorAll('header,article,.desc,.desc b,.split,.grid,.split a,.meta,footer')){
      if(overflow(item))issues.push(item.className||item.tagName+' '+item.innerText)
   }
   return {issues,tiles:cards.map(card=>{
     const images=Array.from(card.querySelectorAll('img'))
     if(images.some(im=>im.naturalWidth===0||rect(im).width<20||rect(im).height<20))issues.push('image size '+card.dataset.no)
     return {n:Number(card.dataset.no),name:card.querySelector('.desc b').textContent,
       images:images.map(im=>im.getAttribute('src')),fresh:card.classList.contains('isnew')}
   })}
 })
 assert.deepEqual(results.issues,[],JSON.stringify(results.issues))
 assert.deepEqual(results.tiles,list.map(n=>{
    const a=book.rows[n]
    return {n,name:a.name,images:combo||mode==='all'?[a.hd]:[a.hd,a.shadow,a.pixel],fresh:a.fresh}
 }))
}
async function go(p,mode,i){
 const anchor=mode+'/'+slot(i+1)
 await p.evaluate(anchor=>{history.replaceState(null,'','#'+anchor);render()},anchor)
 const ids=book[mode][i].ids
 await check(p,mode,ids)
 assert.equal(await p.locator('#save').getAttribute('href'),'boards/'+mode+'-'+slot(i+1)+'.png')
 return ids
}
async function snap(p,file,ids){
 if(layout)return
 const buf=await p.locator('#board').screenshot({path:join(target,file),animations:'disabled',timeout:40000})
 output.push({file:'boards/'+file,width:buf.readUInt32BE(16),height:buf.readUInt32BE(20),sha256:sha(buf),ids})
}
try{
 const p=await fg(1370,1140,layout?1:2)
 for(const mode of ['all','new','compare']){
  for(let i=0;i<book[mode].length;i++){
    const ids=await go(p,mode,i)
    await snap(p,mode+'-'+slot(i+1)+'.png',ids)
  }
 }
 for(const mode of ['all','compare']){
  await p.setViewportSize({width:mode==='all'?1870:1340,height:1100})
  await p.evaluate(m=>{document.querySelector('main').style.maxWidth='none';summary(m)},mode)
  const ids=book[mode].flatMap(c=>c.ids)
  await check(p,mode,ids,true)
  await snap(p,mode==='all'?'all-210.png':'compare-all.png',ids)
 }
 await p.close()
 const metrics=[]
 for(const width of [320,390,768,900,1120]){
   const m=await fg(width,800,1)
   let tested=0
   for(const mode of ['all','new','compare']){
    for(let i=0;i<book[mode].length;i++){await go(m,mode,i);tested++}
   }
   metrics.push({width,pages:tested})
   await m.close()
 }
 assert.deepEqual(problems,[])
 if(!layout){
   assert.equal(output.length,35)
   for(const o of output)assert.equal(sha(read(join(dest,o.file))),o.sha256)
   write(join(target,'check.json'),JSON.stringify({offline:true,chromium:browser.version(),overviewSha256:sha(read(join(dest,'overview.html'))),checks:metrics,errors:problems,boards:output},null,2)+'\n')
 }
 console.log(layout?'PASS layout / approved only':'PASS generated boards',book.all.length,book.new.length,book.compare.length,output.length)
}finally{await browser.close()}
