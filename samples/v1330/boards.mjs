// Review contact sheets generated from exact game assets, no retouching.
import { chromium } from 'playwright-core'
import { readFileSync,existsSync,mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {join,dirname} from 'node:path'
const here=dirname(fileURLToPath(import.meta.url)), dist=process.env.STAGE33_REVIEW||'D:/AnimalCatcher/v120-stage3.3-review'
const folder=join(dist,'reports','boards'),root=join(dist,'candidate-210'),old=join(root,'frozen-175')
mkdirSync(folder,{recursive:true})
const read=p=>JSON.parse(readFileSync(p,'utf8'))
const current=existsSync(join(root,'index.json'))?read(join(root,'index.json')).levels:null
const cc=['家养动物','森林动物','草原动物','海洋动物','动物园','史前动物','昆虫王国'],colors=['#ffe3be','#d9f0d4','#f5eabf','#cfeffa','#f9dce5','#dfdefb','#daf5e9']
const bg=['#e2f9de','#d7ecff','#ffebc8','#ffdeea'],ink=['#266843','#155483','#974900','#9e2850']
const a=read(join(old,'reports/final-175.json')),raw=read(join(here,'order.json')),order=[...a.levels,...raw]
const all=order.map((r,i)=>{
 const file=i<175?join(old,r.art.pixel.file):join(here,'art',r.id+'.png')
 const png=readFileSync(file)
 return {...r,...current?.[i],w:png.readUInt32BE(16),h:png.readUInt32BE(20),n:i+1,img:'data:image/png;base64,'+png.toString('base64')}
})
const css=`*{box-sizing:border-box}body{margin:0;background:#f6f7ee;color:#183f40;font:20px "Microsoft YaHei",sans-serif;font-feature-settings:"tnum"}main{padding:42px}header{display:flex;align-items:center;justify-content:space-between;margin-bottom:30px}small{font:700 15px Arial;letter-spacing:3px;color:#337960}h1{margin:7px 0 0;font-size:38px;font-weight:700;letter-spacing:1px}p{font-size:17px;margin:8px 0 0;color:#5a746b}aside{border-radius:22px;padding:15px 21px;color:#e0ffcd;background:#19564b;text-align:center;font-size:14px;letter-spacing:1px}aside b{display:block;font:700 33px Arial;margin-bottom:6px}.line{display:flex;gap:10px;margin-bottom:12px}.group{flex:none;width:130px;display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:20px;font-size:21px;font-weight:700}.group i{font:700 30px Arial;opacity:.55;margin-bottom:16px}.group em{font:17px Arial;color:#42605a;margin-top:9px}.card{background:#fff;border:1px solid #e6ebe2;text-align:center;flex:1;min-width:0;border-radius:20px;padding:8px 0 14px;overflow:hidden}.pic{display:flex;justify-content:center;align-items:center;height:164px}img{image-rendering:pixelated}.name{font-size:20px;font-weight:700;line-height:28px}.name span{font:bold 16px Arial;margin-right:9px;color:#668781}.name span.new{color:#09755d}.data{color:#647e79;font:16px Arial;margin-top:6px}.badge{border-radius:9px;display:inline-block;font-size:14px;font-weight:700;padding:4px 9px;margin-top:7px}footer{font-size:15px;color:#537269;display:flex;justify-content:space-between;margin-top:21px}.legend{display:flex;gap:28px;align-items:center;font-size:17px;margin-bottom:16px}.legend i{width:11px;height:11px;margin-right:7px;border-radius:3px;display:inline-block}svg{display:block;width:100%}section{padding:12px 18px 14px;background:white;border-radius:19px;margin-bottom:12px}h2{font-size:20px;padding-left:10px;margin:3px 0 0}section h2 small{margin-left:15px;letter-spacing:1px}`
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true}),page=await browser.newPage({viewport:{width:1360,height:720}})
async function sheet(file,title,desc,qty,unit,body){
 await page.setContent('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>'+css+'</style><main><header><div><small>口袋动物捕捉　 /　 V1.2.0　 •　 STAGE 3.3</small><h1>'+title+'</h1><p>'+desc+'</p></div><aside><b>'+qty+'</b>'+unit+'</aside></header>'+body+'<footer><span>口袋动物捕捉　　策划验收稿</span><span>独立候选　 /　 未接入生产工程</span></footer></main></html>')
 await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())))
 await page.locator('main').screenshot({path:join(folder,file+'.png')})
}
const seq=(n,j)=>Array.from({length:j},(_,i)=>n+i)
const bar=(i,group,num='')=>'<div class="group" style="background:'+colors[i%7]+'"><i>'+String(i+1).padStart(2,'0')+'</i>'+group+(num?'<em>'+num+'</em>':'')+'</div>'
function card(n,d=false,width=197,height=154){
 const {w,h,name,img,rank,label,V2}=all[n-1],scale=Math.floor(Math.min(width/w,height/h))
 return '<div class="card"><div class="pic"><img src="'+img+'" width="'+scale*w+'" height="'+scale*h+'"></div><div class="name"><span class="'+(n>175?'new':'')+'">'+String(n).padStart(3,'0')+'</span>'+name+'</div>'+(d&&rank?'<div class="badge" style="background:'+bg[rank-1]+';color:'+ink[rank-1]+'">'+label+'　'+V2+'</div>':'<div class="data">'+w+' × '+h+'</div>')+'</div>'
}
const line=(xs,b='',d=false,w)=>'<div class="line">'+b+xs.map(n=>card(n,d,w)).join('')+'</div>'
await sheet('new-35','新增动物像素画','七大分类　 /　 各新增五种　 /　 按原生像素整数倍展示，下方标注画布宽高','35','新增关卡',cc.map((c,i)=>line(seq(176+5*i,5),bar(i,c,176+i*5+' – '+(180+i*5)))).join(''))
const cmp=[['牛科',[176,188,59,98]],['猫科',[181,184,50,97]],['鹿科',[99,185,87]],['水獭',[191,200]],['长颈恐龙',[129,136,203]],['鲨鱼',[52,202]],['甲虫',[155,206]],['鱼类',[192,34,61,92]]]
await sheet('related','相似动物辨识对照','绿色关号为新增关卡　 /　 对照轮廓、姿态和物种特征　 /　 各张独立等比显示','08','对照组',cmp.map(([c,x],i)=>line(x,bar(i,c),false,240)).join(''))
for(const [i,c] of cc.entries()){
 const ns=all.filter(o=>o.category===a.categories[i].code).map(o=>o.n)
 await sheet('class-0'+(i+1),c+' · 全部动物','按分类内序号排列　 /　 关号沿用全局顺序，末行是本次新增五关'+(current?'　 /　 标签显示 V2 评分':''),'30','关卡',seq(0,6).map(j=>line(ns.slice(j*5,j*5+5),'',true,230)).join(''))
}
if(current){
 const legend=['轻松 ≤ 20','普通 ≤ 30','困难 ≤ 40','挑战 > 40'].map((s,i)=>'<span><i style="background:'+ink[i]+'"></i>'+s+'　'+all.filter(r=>r.rank===i+1).length+' 关</span>').join('')
 const max=Math.ceil(Math.max(...all.map(r=>r.V2))/10)*10
 let parts=''
 for(let j=0;j<6;j++){
 const rs=all.slice(j*35,j*35+35),x=i=>52+34*i,y=n=>184-(n/max)*152
 let g=[0,20,30,40,max].map(k=>'<path stroke="#d7dfdd" stroke-dasharray="5 5" d="M36 '+y(k)+'H1230"/><text x="10" y="'+(y(k)+4)+'" font-size="13">'+k+'</text>').join('')
 g+='<polyline fill="none" stroke="#95aca8" stroke-width="2" points="'+rs.map((r,i)=>x(i)+','+y(r.V2)).join(' ')+'"/>'
 g+=rs.map((r,i)=>'<g text-anchor="middle" font-size="14"><circle cx="'+x(i)+'" cy="'+y(r.V2)+'" r="5" stroke="white" fill="'+ink[r.rank-1]+'"/><text x="'+x(i)+'" y="'+(y(r.V2)-11)+'" fill="'+ink[r.rank-1]+'" font-weight="700">'+r.V2+'</text><text x="'+x(i)+'" y="211" fill="#375957">'+r.n+'</text></g>').join('')
 parts+='<section><h2>第 '+rs[0].n+' — '+rs.at(-1).n+' 关<small>'+(j===5?'新增候选':'已冻结')+'</small></h2><svg viewBox="0 0 1240 222">'+g+'</svg></section>'
 }
 await sheet('curve-210','210 关难度曲线','按关号连续分为六行　 /　 数值为 V2 难度评分　 /　 不代表真实玩家通关率','210','全部关卡','<div class="legend">'+legend+'</div>'+parts)
}
await browser.close()
