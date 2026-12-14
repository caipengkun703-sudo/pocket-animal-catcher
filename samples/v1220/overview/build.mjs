// Export pixel-perfect contact sheets, no interpolation, labels use the display order.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { dirname,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const here=dirname(fileURLToPath(import.meta.url));
const json=f=>JSON.parse(readFileSync(resolve(here,f),'utf8'));
const all=Array.from({length:5},(_,i)=>json('../qa/Batch0'+(i+1)+'.json')).flat();
const browser=await chromium.launch({channel:'chrome'});
const page=await browser.newPage({offline:true,deviceScaleFactor:1});
const colors={domestic:['家养动物','#94532c','#fff0cc'],forest:['森林动物','#276856','#d8f4db'],grassland:['草原动物','#816022','#f7efbc'],ocean:['海洋动物','#195a7e','#d6eff9'],zoo:['动物园动物','#754480','#f0e3fa']};
async function sheet(rows,file,title,compare,total=false){
 const cols=total?10:5, size=compare?182:total?158:230, cell=(compare?size*2:size)+28,width=cols*(cell+12)+72;
 function pic(a,key){
   const v=key?a.old:a, u=Math.floor((size-4)/Math.max(v.width,v.height)), w=u*v.width,h=u*v.height;
   const png=readFileSync(resolve(here,'../art/'+a.id+(key?'-old':'')+'.png')).toString('base64');
   return '<section><div><img width="'+w+'" height="'+h+'" src="data:image/png;base64,'+png+'"></div>'+(total?'':'<small>'+(compare?(key?'原版':'新版')+'　':'')+v.width+' × '+v.height+'　'+v.valid+' 格</small>')+'</section>';
 }
 const html=rows.map(a=>{
   const [theme,fg,bg]=colors[a.category];
   return '<article><p><strong style="color:'+fg+';background:'+bg+'">'+a.id.slice(1)+'</strong>'+a.name+'</p><main>'+(compare?pic(a,true):'')+pic(a,false)+'</main></article>'
 }).join('');
 const subtitle=compare?'左为原版，右为第二代。按原关号排列。':total?'按原关号排列　·　色签对应动物分类':'按原关号排列　·　每张画稿标注画布大小及有效像素';
 const tags=Object.values(colors).map(([k,c,b])=>'<b style="color:'+c+';background:'+b+'">'+k+'</b>').join(' ');
 await page.setViewportSize({width,height:900});
 await page.setContent('<style>*{box-sizing:border-box;margin:0}body{background:#e7f1eb;color:#183f3f;padding:36px 42px;font:18px "Microsoft YaHei",sans-serif}header,footer{display:flex;justify-content:space-between;align-items:center}header{margin-bottom:24px}footer{margin-top:24px}h1{font-size:36px;line-height:1.45}h2{font-size:16px;letter-spacing:2px;color:#488272}aside{display:grid;gap:12px;grid-template-columns:repeat('+cols+',1fr)}article{background:#fffef8;border-radius:15px;text-align:center;padding:11px 0 14px}p,main,div{display:flex;justify-content:center;align-items:center}p{font-size:'+(total?16:21)+'px;font-weight:bold;margin-bottom:10px}div{width:'+size+'px;height:'+size+'px}section+section{border-left:1px dotted #bfd6ce}strong,b{border-radius:7px;padding:4px 7px}strong{font:bold 15px Consolas;margin-right:8px}small,footer{font-size:15px;color:#496361}small{display:block;line-height:26px}img{image-rendering:pixelated}</style><header><div style="display:block;width:auto;height:auto"><h2>口袋动物捕捉　 /　PIXEL ART V2.0</h2><h1>'+title+'</h1></div><section>'+tags+'</section></header><aside>'+html+'</aside><footer><span>'+subtitle+'</span><span>STAGE 2.2　 /　'+rows.length+' 种动物　·　原生像素整数倍展示</span></footer>');
 await page.evaluate(()=>Promise.all([...document.images].map(x=>x.decode())));
 await page.screenshot({path:resolve(here,file+'.png'),fullPage:true});
}
try{
 for(let n=0;n<5;n++)await sheet(all.slice(n*25,(n+1)*25),'Batch0'+(n+1),'第 '+(n*25+1)+' 至 '+((n+1)*25)+' 关　·　新旧画稿对照',true);
 for(const [k,[c]] of Object.entries(colors))await sheet(all.filter(s=>s.category===k),k,c+'　·　第二代像素图册',false);
 await sheet(all,'all-125','125 种动物　·　第二代像素图册',false,true);
}finally{await browser.close()}

