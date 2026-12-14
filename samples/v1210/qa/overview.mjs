import {readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const url=p=>new URL(p,import.meta.url);
const read=f=>JSON.parse(readFileSync(url(f),'utf8'));
const animals=read('art.json'),traits=["头顶绒羽、短喙和张开的三趾","外弯双角、粉鼻和黑白花斑","尖耳、白胸和蓬松白尾尖","圆耳、斜眼圈和外翻的脚掌","层叠鬃毛、宽口鼻和尾端毛簇","双角、斑块长颈和细长四肢","弧形背鳍、细长吻部和分叉尾鳍","黑边白环带、扇形尾鳍与胸鳍","宽钝口鼻、小圆耳和低矮桶形躯干","下弯黑喙、S 形长颈和单腿站姿"];
const categories={domestic:'家养',grassland:'草原',ocean:'海洋',zoo:'动物园',forest:'森林'};
const markup=(a,i)=>{
 const {id,name,order,old,width,height,valid,category}=a;
 const asset=(suffix,label,info,style='')=>`<figure class="${style}"><div><img src="${id}${suffix}.png" alt="${label}"></div><figcaption>${label}<small>${info}</small></figcaption></figure>`;
 return `<article>
 <header><b>${id}</b><strong>${name}</strong><span>${categories[category]} · 第 ${order} 关</span><div class="colors">${a.palette.map(c=>'<i style="background:'+c+'"></i>').join('')}</div></header>
 <section>
 ${asset('-old','原版',old.width+'×'+old.height+' · '+old.valid+' 格','old pixel')}
 ${asset('','重制',width+'×'+height+' · '+valid+' 格','new pixel')}
 ${asset('-hd','图鉴原画','512×512','hd')}
 ${asset('-shadow','对应剪影','同一轮廓','mask')}
 </section>
 <footer><span>${traits[i]}</span><span>最小 ΔE₀₀　${a.minDeltaE00.toFixed(2)}</span></footer></article>`;
};
const page=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>口袋动物捕捉 · 重制图册</title>
<script>if(location.hash==='#blind')document.documentElement.className='blind'</script>
<style>
*{box-sizing:border-box}body{margin:auto;background:#f3f6ef;color:#193d40;font:16px "Microsoft YaHei",sans-serif;max-width:1440px;padding:32px 38px}h1{font-size:36px;letter-spacing:1px;margin:0 0 8px}.mast{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:22px}p{margin:0;color:#436569}.mast small{font:700 16px Consolas;letter-spacing:1px;color:#327367}
nav{display:flex;gap:12px}a{border-radius:22px;padding:11px 18px;background:#126554;text-decoration:none;font-size:15px;color:white}a:first-child{background:white;border:1px solid #b3ccc0;color:#126554}
main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}article{border-radius:20px;background:#fffffc;border:1px solid #d8e2d8;padding:17px 18px 13px;break-inside:avoid}
header,footer{display:flex;align-items:center;gap:12px}header{margin:0 0 12px}header b{background:#e1f3e8;color:#14664f;padding:5px 9px;border-radius:8px;font:700 19px Consolas}header strong{font-size:23px}header span,footer{font-size:15px;color:#4a6768}.colors{margin-left:auto;display:flex;gap:4px}.colors i{height:19px;width:19px;border-radius:50%;box-shadow:inset 0 0 0 1px #0001}
section{display:grid;grid-template-columns:1fr 1.35fr 1.1fr .76fr;gap:9px;text-align:center}figure{margin:0}figure div{background:#f6f5ee;height:153px;border-radius:12px;display:grid;place-items:center;padding:7px}img{display:block;height:137px;width:100%;object-fit:contain;max-width:100%}figure{min-width:0}figure div{grid-template-columns:minmax(0,1fr)}.pixel img{image-rendering:pixelated}.new div{background:#fff2d7;box-shadow:0 0 0 1px #efcd80}.new figcaption{color:#975700}.hd div,.mask div{background:#edf5f2}
figcaption{display:block;font-size:16px;font-weight:700;line-height:1.4;margin-top:6px}figcaption small{display:block;font-weight:400;font-size:14px;color:#537172}footer{justify-content:space-between;border-top:1px solid #e4ece5;margin-top:9px;padding-top:10px}footer span:last-child{font:14px "Microsoft YaHei";color:#577470}
.blind header :not(b),.blind footer,.blind figure:not(.new),.blind figcaption,.blind p{display:none}.blind section{display:block}.blind .new div{height:235px}.blind .new img{height:215px}
@media(max-width:1160px){body{padding:18px}main{grid-template-columns:1fr}.mast{align-items:start;flex-direction:column}}
@media(max-width:630px){section{grid-template-columns:1fr 1fr}body{padding:12px}h1{font-size:26px}article{padding:12px}.colors i{width:12px;height:12px}header{gap:6px}header strong{font-size:19px}header span,footer,footer span:last-child{font-size:12px}footer span:last-child{white-space:nowrap}nav{gap:6px}a{font-size:14px;padding:9px 12px}p{font-size:14px}}
@media(max-width:372px){.colors i{height:9px;width:9px}.colors{gap:2px}header span{font-size:11px}}
@media print{nav{display:none}article{break-inside:avoid}}
</style></head>
<body><div class="mast"><div><small>口袋动物捕捉　/　V1.2.0　STAGE 2.1</small><h1>十种动物 · 像素画重制对照</h1><p>左侧对照新旧像素画，右侧核对原画与剪影。尺寸为原生网格，格数只统计有效像素。</p></div>
<nav><a id="blind" href="#blind">隐藏名称和原画</a><a id="play" href="../index.html">打开独立试玩 ↗</a></nav></div>
<main>${animals.map(markup).join('')}</main>
<script>
function view(){
const blind=location.hash==='#blind';
document.documentElement.classList.toggle('blind',blind);
document.getElementById('blind').textContent=blind?'揭晓名称与对照':'隐藏名称和原画';
document.getElementById('blind').href=blind?'#all':'#blind';
document.getElementById('play').href='../index.html'+(blind?'#blind':'');
}
onhashchange=view;view();
</script></body></html>`;
writeFileSync(url('../art/overview.html'),page,'utf8');
const b=await chromium.launch({channel:'chrome'});
try{
const p=await b.newPage({viewport:{width:1440,height:1000}});
await p.goto(url('../art/overview.html').href);
assert.equal(await p.locator('img').count(),40);
assert(await p.evaluate(()=>Array.from(document.images).every(im=>im.naturalWidth>0)));
await p.addStyleTag({content:'nav{visibility:hidden}'});
await p.screenshot({path:'samples/v1210/art/overview.png',fullPage:true});
await p.reload();
for(const width of [320,360,390,768,1200,1440]){
 await p.setViewportSize({width,height:900});
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.locator('#blind').click();await p.waitForSelector('.blind');
 assert.equal(await p.locator('figure:visible').count(),10);
 const text=await p.locator('main').innerText();
 for(const s of animals)assert(!text.includes(s.name));
 await p.locator('#blind').click();await p.waitForSelector('header strong');
 assert.equal(await p.locator('figure:visible').count(),40);
}
console.log('Validated 40 assets, 6 widths, hidden names, offline.');
}finally{await b.close()}
