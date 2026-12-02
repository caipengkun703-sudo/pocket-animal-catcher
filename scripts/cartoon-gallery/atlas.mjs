import assert from 'node:assert/strict';
import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root=new URL('../../assets/cartoon-gallery/',import.meta.url);
const partial=process.argv.includes('--available');
const read=async url=>JSON.parse(await readFile(url,'utf8'));
const categories=(await read(new URL('../../public/expert100-v2/release.json',import.meta.url))).payload.categories;
let animals;
if(partial){
  animals=(await read(new URL('manifest.json',root))).animals;
  for(const dir of await readdir(root,{withFileTypes:true})){
    if(!dir.isDirectory())continue;
    try{animals.push(await read(new URL(dir.name+'/record.json',root)));}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
  animals.sort((a,b)=>a.displayNumber-b.displayNumber);
}else {
  animals=(await read(new URL('catalog.json',root))).animals;
  assert.equal(animals.length,100);
}
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const records=animals.map(a=>`<button class="card ${a.categoryId}" data-id="${a.animalId}" data-name="${escape(a.name)}" data-number="${String(a.displayNumber).padStart(3,'0')}" data-category="${a.categoryId}"><span class="stage"><small>№ ${String(a.displayNumber).padStart(3,'0')}</small><img alt="${escape(a.name)}" src="${a.assets.collection.path}" data-art="${a.assets.collection.path}" data-shadow="${a.assets.silhouette.path}"></span><span class="caption"><strong>${escape(a.name)}</strong><span>${escape(a.category)}</span></span></button>`).join('');
const file=new URL(partial?'review-work.html':'gallery.html',root);
await writeFile(file,`<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>动物捕捉器 · 动物图鉴</title><style>
*{box-sizing:border-box}body{margin:0;background:#f8f6ed;color:#213b31;font-family:"Microsoft YaHei","PingFang SC",sans-serif}main{max-width:1550px;margin:auto;padding:30px clamp(14px,3vw,50px)}h1{font-family:SimSun,serif;font-size:clamp(32px,5vw,58px);margin:5px 0}.brand{font-size:15px;letter-spacing:.12em}header{display:flex;align-items:end;justify-content:space-between;border-bottom:2px solid #365142;padding-bottom:15px}.category-title{font-weight:bold;font-size:22px}nav{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:18px 0}button,input{font:inherit;color:inherit}button{cursor:pointer}nav button, input{padding:8px 12px;border:1px solid #b9c5b6;border-radius:8px;background:#fffdf6}nav [aria-pressed=true]{background:#315540;color:white}input{width:min(180px,90vw)}label{margin-left:auto}#count{color:#5a6d5d;font-size:14px}.grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:14px}.card{border:1px solid #d2d5c4;border-radius:12px;background:#fffef8;padding:6px;text-align:left}.card[hidden]{display:none}.stage{display:grid;place-items:center;position:relative;background:radial-gradient(ellipse,#fff8db,#eee4c9);border-radius:8px;aspect-ratio:1.13}.forest .stage{background:radial-gradient(ellipse,#f1f6df,#dce9d4)}.grassland .stage{background:radial-gradient(ellipse,#fff1cf,#eedbc3)}.ocean .stage{background:radial-gradient(ellipse,#eefafa,#d2e6e8)}.stage small{position:absolute;top:6px;left:7px;font:600 11px Consolas,monospace}.stage img{width:95%;height:100%;position:absolute;object-fit:contain}.caption{display:flex;align-items:baseline;justify-content:space-between;gap:2px;padding:7px 5px 3px}.caption strong{font-size:19px}.caption span{font-size:12px;color:#607367}dialog{max-width:min(550px,92vw);max-height:94dvh;overflow:auto;background:#fffdf5;color:#244135;border:1px solid #bac7b5;border-radius:16px;padding:16px;text-align:center}dialog::backdrop{background:#18281ec7}dialog img{display:block;width:min(512px,75vw,56vh);height:auto;margin:auto}dialog h2{margin:4px}dialog p{color:#526a59}dialog button{padding:7px 24px;border:1px solid #a9bcaa;border-radius:8px;background:#edf4e7}
@media(max-width:900px){.grid{grid-template-columns:repeat(3,minmax(0,1fr))}label{margin-left:0}}@media(max-width:540px){main{padding:16px 10px}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.caption{padding:5px 2px}.caption strong{font-size:16px}.caption span{font-size:10px}.category-title{font-size:15px}nav{gap:5px}nav button{font-size:13px;padding:6px}input{font-size:14px}}
.sheet nav{display:none}.sheet main{max-width:none;padding:18px}.sheet header{margin-bottom:10px}.sheet h1{font-size:30px}.sheet .brand{font-size:12px}.sheet .grid{gap:8px}.sheet .card{padding:4px}.sheet .caption{padding:3px 4px}.sheet .caption strong{font-size:15px}.sheet.all .grid{grid-template-columns:repeat(10,minmax(0,1fr))}.sheet.all .caption span{display:none}
</style></head><body><main><header><div><div class="brand">动物捕捉器</div><h1>动物图鉴</h1></div><span class="category-title"></span></header><nav aria-label="素材筛选"><button data-filter="" aria-pressed="true">全部</button>${categories.map(c=>'<button data-filter="'+c.categoryId+'" aria-pressed="false">'+escape(c.name)+'</button>').join('')}<label><input type="search" placeholder="搜索名称或图鉴编号" aria-label="搜索名称或图鉴编号"></label><button id="shadow" aria-pressed="false">剪影</button><span id="count" aria-live="polite"></span></nav><section class="grid">${records}</section><dialog><img alt=""><h2></h2><p></p><button>关闭</button></dialog></main><script>
const cards=Array.from(document.querySelectorAll('.card')),filters=Array.from(document.querySelectorAll('[data-filter]')),input=document.querySelector('input'),shadowButton=document.querySelector('#shadow'),dialog=document.querySelector('dialog'),sheet=new URLSearchParams(location.search).get('sheet');
let category='',shadow=false;
function show(){let n=0;for(const card of cards){const show=(!category||card.dataset.category===category)&&(!input.value||card.dataset.name.includes(input.value.trim())||card.dataset.number.includes(input.value.trim()));card.hidden=!show;if(show)n++;}document.querySelector('#count').textContent=n+' 种';for(const b of filters)b.setAttribute('aria-pressed',String(b.dataset.filter===category));document.querySelector('.category-title').textContent=category?filters.find(b=>b.dataset.filter===category).textContent:'四大分类';}
for(const b of filters)b.onclick=()=>{category=b.dataset.filter;show();};input.oninput=show;
shadowButton.onclick=()=>{shadow=!shadow;shadowButton.setAttribute('aria-pressed',String(shadow));for(const card of cards){const image=card.querySelector('img');image.src=shadow?image.dataset.shadow:image.dataset.art;}};
for(const card of cards)card.onclick=()=>{const img=dialog.querySelector('img');img.src=card.querySelector('img').src;img.alt=card.dataset.name;dialog.querySelector('h2').textContent=card.dataset.name;dialog.querySelector('p').textContent='№ '+card.dataset.number+' · '+card.dataset.id;dialog.showModal();};
dialog.querySelector('button').onclick=()=>dialog.close();if(sheet){document.body.classList.add('sheet');if(sheet==='all')document.body.classList.add('all');else if(filters.some(b=>b.dataset.filter===sheet))category=sheet;}show();</script></body></html>`);
const sheets=new URL(partial?'../../docs/cartoon-gallery-full/work/':'sheets/',root);
await mkdir(sheets,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage({deviceScaleFactor:1});
 for(const key of [...categories.map(c=>c.categoryId),'all']){
   if(!animals.some(a=>a.categoryId===key)&&key!=='all')continue;
   await page.setViewportSize({width:key==='all'?2000:1280,height:700});
   await page.goto(file.href+'?sheet='+key);
   await page.locator('.card:visible img').evaluateAll(nodes=>Promise.all(nodes.map(i=>i.decode())));
   await page.screenshot({path:fileURLToPath(new URL(key+'.png',sheets)),fullPage:true});
   if(key==='all'&&!partial){
     await page.locator('#shadow').evaluate(button=>button.click());
     await page.locator('.card:visible img').evaluateAll(nodes=>Promise.all(nodes.map(i=>i.decode())));
     await page.screenshot({path:fileURLToPath(new URL('silhouettes.png',sheets)),fullPage:true});
   }
 }
 await page.goto(file.href);await page.getByRole('button',{name:'剪影',exact:true}).click();await page.locator('.card').first().click();
 await page.locator('dialog[open] img').evaluate(img=>img.decode());await page.getByRole('button',{name:'关闭'}).click();
}finally{await browser.close();}
