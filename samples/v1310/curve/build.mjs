// Offline-only difficulty chart. Source data remain unchanged.
import {readFileSync as read,writeFileSync as write} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve,dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {badgeForScore} from '../../../game/level-badges.mjs'
import {fingerprint} from '../../../packages/analysis/index.mjs'
const here=dirname(fileURLToPath(import.meta.url))
const source=resolve(process.argv[2]||'D:/AnimalCatcher/v120-stage3.1-review/candidate-175')
const get=file=>JSON.parse(read(file,'utf8').replace(/^\uFEFF/,''))
const hash=file=>createHash('sha256').update(read(file)).digest('hex')
const path=rel=>resolve(here,rel)
const file=join(source,'reports/candidate-175.json')
assert.equal(hash(file),'7db93eb63909997d67f886cc423cc3abb3610b70c3acdecc1e1eb81b3518c679')
const original=get(file)
const roster=get(path('../paths/proposal.json'))
const priority=n=>[144,145,159,163,164].includes(n)?'P0':[132,135].includes(n)?'P1':[155,156,174].includes(n)?'观察':'原版'
const titles={domestic:'家养',forest:'森林',grassland:'草原',ocean:'海洋',zoo:'动物园',prehistoric:'史前动物',insect:'昆虫王国'}
const V=['轻松','普通','困难','挑战']
const values=s=>{
 assert.equal(s.groups.length,2)
 assert.notEqual(s.groups[0].seed,s.groups[1].seed)
 const score=(s.groups[0].scoreV2+s.groups[1].scoreV2)/2
 const win=['random','release-slots','remove-pixels','lookahead'].map((strategy,i)=>{
  let wins=0
  for(const group of s.groups){
   const p=group.policies[i];assert.equal(p.strategy,strategy);assert.equal(p.runs,1000)
   wins+=p.wins
  }
  return wins/20
 })
 return {a:s.scoring.value,b:score,label:badgeForScore(score).label,win,steps:s.steps,pairs:s.pairs,
   pressure:+(100*s.pressure.averageOccupancy).toFixed(2),high:s.pressure.longestHighPressureRun,
   unique:s.metrics.longestUnique,choices:s.branches.uniqueCorrectNodes,fp:s.fingerprint}
}
const rows=[]
for(const r of original.levels){
 const n=r.displayOrder,priorityLabel=priority(n),sourceFile=d=>{const p=join(source,d.file);assert.equal(hash(p),d.sha256);return p}
 const image=read(sourceFile(r.art.pixel)).toString('base64')
 const v=values(get(sourceFile(r.stats)))
 assert.equal(n,rows.length+1)
 assert.deepEqual([v.a,v.b,v.label,v.win,v.steps,v.pairs,v.fp],[r.V1,r.V2,r.label,r.win,r.steps,r.doublePicks,r.fingerprint])
 const row={n,id:r.id,name:r.name,theme:titles[r.category],p:priorityLabel,pixels:r.pixels,balls:r.balls,image,...v}
 if(priorityLabel.startsWith('P')){
   const key=path('../proposal/data/'+r.id),s=get(key+'.stats.json'),proposal=get(key+'.json'),proof=get(key+'.proof.json')
   const base=get(sourceFile(r.data)),old=values(get(path('../original/data/'+r.id+'.stats.json')))
   assert.deepEqual(old,v)
   const detail=roster.find(x=>x.id===r.id)
   assert.equal(s.levelFileSha256,hash(key+'.json'))
   assert.equal(detail.fingerprint,proof.fingerprint)
   assert.equal(s.fingerprint,proof.fingerprint)
   assert.equal(await fingerprint(proposal),s.fingerprint)
   assert.deepEqual(proposal.board,base.board);assert.deepEqual(proposal.palette,base.palette)
   assert.notEqual(r.fingerprint,s.fingerprint)
   row.alt=values(s)
   assert.equal(row.alt.a,s.V1);assert.equal(row.alt.b,s.V2);assert.equal(row.alt.label,s.label)
   assert.equal(row.alt.steps,detail.steps);assert.equal(row.alt.high,detail.highRun);assert.equal(row.alt.unique,detail.uniqueRun)
 }
 rows.push(row)
}
assert.equal(rows.length,175);assert.equal(rows.filter(r=>r.alt).length,7);assert.equal(rows.filter(r=>r.p==='观察').length,3)
assert(rows.every(r=>r.b>=0&&r.b<=60&&(!r.alt||r.alt.b>=0&&r.alt.b<=60)))
const common=['V1','V2','档位','随机通关率(%)','优先释放通关率(%)','优先消除通关率(%)','三步前瞻通关率(%)','证明步数','平均槽压(%)','最长高压步数','最长唯一正确选择步数','唯一正确选择节点','双球同选次数','关卡指纹']
const detail=v=>v?[v.a,v.b,v.label,...v.win,v.steps,v.pressure,v.high,v.unique,v.choices,v.pairs,v.fp]:common.map(()=>'')
const table=[
 ['候选号','编号','动物','分类','复核优先级','有效像素','捕捉球数',...common.map(x=>'原版'+x),...common.map(x=>'建议'+x),'V2差值(建议减原版)','关卡ID','动物ID'],
 ...rows.map((r,i)=>[r.n,r.id,r.name,r.theme,r.p,r.pixels,r.balls,...detail(r),...detail(r.alt),r.alt?r.alt.b-r.b:'',original.levels[i].levelId,original.levels[i].animalId])]
const csv='\ufeff'+table.map(line=>line.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n'
write(path('curve-175.csv'),csv)
const texture=id=>'data:image/webp;base64,'+read(path('../../../wechat-minigame/art/rc2/textures/'+id+'.webp')).toString('base64')
const logo=texture('logo')
const records=JSON.stringify({rows,csv,V}).replaceAll('<','\\u003c')

function render(){
 const $=id=>document.getElementById(id)
 const {rows,csv,V}=JSON.parse($('dataset').textContent)
 const img=r=>'<img alt="" src="data:image/png;base64,'+r.image+'">'
 const pts=r=>r.b+(r.alt?' → '+r.alt.b:'')
 const difference=r=>(r.alt.b>r.b?'+':'')+String(r.alt.b-r.b).replace('-','−')
 const badge=p=>p==='原版'?'':'<span class="flag '+(p==='观察'?'watch':p)+'">'+p+'</span>'
 const label=v=>'<span class="tier t'+V.indexOf(v.label)+'">'+v.label+'</span>'
 const highlights=rows.filter(r=>r.alt)
 const watch=rows.filter(r=>r.p==='观察')
 let active=144,overlay=true
 $('tierCounts').innerHTML=V.map((title,i)=>'<div class="tier t'+i+'"><b>'+title+'</b><span>'+['≤ 20','> 20 至 30','> 30 至 40','> 40'][i]+'</span><strong>'+rows.filter(r=>r.label===title).length+' 关</strong></div>').join('')
 $('cards').innerHTML=highlights.map(r=>'<button class="tile" data-go="'+r.n+'"><span class="tilehead">'+badge(r.p)+'<b>第 '+r.n+' 关</b></span><span class="name">'+img(r)+r.name+'</span><span class="compare"><b>'+r.b+'</b><span>→</span><b class="purple">'+r.alt.b+'</b></span><span class="small">'+r.label+(r.label===r.alt.label?'档不变':' → '+r.alt.label)+'　'+difference(r)+'</span></button>').join('')
 $('observed').innerHTML=watch.map(r=>'<button data-go="'+r.n+'">'+r.n+' '+r.name+' · '+r.b+'</button>').join('')
 const draw=(box,list,range)=>{
  const extra=range===2
  const W=1320,L=42,R=21,T=extra?39:10,B=extra?50:32,H=extra?205:215
  const D=(W-L-R)/(list.length-1),X=n=>L+(n-list[0].n)*D,Y=b=>T+(60-b)*H/60
  const parts=['<svg role="img" aria-label="'+(extra?'126 至 175 关原版 V2 和建议对照':'1 至 125 关原版 V2')+'" viewBox="0 0 '+W+' '+(T+H+B)+'">']
  for(const [a,b,c] of [[0,20,'#e1f5e7'],[20,30,'#dcedfd'],[30,40,'#fff0c7'],[40,60,'#fde3dd']])parts.push('<rect x="'+(L-7)+'" y="'+Y(b)+'" width="'+(W-L-R+14)+'" height="'+((b-a)*H/60)+'" fill="'+c+'"/>')
  for(let n=0;n<=60;n+=10){
   const y=Y(n)
   parts.push('<path d="M'+(L-7)+' '+y+'H'+(W-R+7)+'" stroke="#425457" stroke-opacity="'+([10,50].includes(n)?0.13:0.26)+'" stroke-dasharray="4 4"/><text x="22" y="'+(y+5)+'" text-anchor="end">'+n+'</text>')
  }
  if(extra){
   const divide=X(150.5)
   parts.push('<path d="M'+divide+' '+T+'V'+(T+H+2)+'" stroke="#76958f" stroke-dasharray="5 4"/>')
   for(const [m,text] of [[138,'史前动物'],[163,'昆虫王国']])parts.push('<text x="'+X(m)+'" y="'+(T+H+44)+'" text-anchor="middle" font-weight="bold">'+text+'</text>')
  }
  for(const r of list){
   const x=X(r.n), y=Y(r.b)
   if(r.n===list[0].n||r.n===list.at(-1).n||r.n%5===0){
    parts.push('<path d="M'+x+' '+T+'V'+(T+H+4)+'" stroke="#789591" stroke-opacity=".28"/><text x="'+x+'" y="'+(T+H+21)+'" text-anchor="middle">'+r.n+'</text>')
   }
   if(r.p!=='原版'){
    const color=r.p==='P0'?'#a43e35':r.p==='P1'?'#93530b':'#405f90'
    const headingX=x+(list.some(q=>q.n===r.n+1&&q.p!=='原版')?-4:list.some(q=>q.n===r.n-1&&q.p!=='原版')?4:0)
    parts.push('<path d="M'+headingX+' 29L'+x+' '+(y-7)+'" stroke="'+color+'" stroke-opacity=".8" stroke-dasharray="3 3"/><text class="mark" style="fill:'+color+'" x="'+headingX+'" y="12">'+r.n+'</text><text class="mark" style="fill:'+color+'" x="'+headingX+'" y="26">'+(r.p==='观察'?'观':r.p)+'</text>')
   }
  }
  parts.push('<path fill="none" stroke="#14635e" stroke-width="2.45" stroke-linejoin="round" d="M'+list.map(r=>X(r.n)+' '+Y(r.b)).join('L')+'"/>')
  for(const r of list){
   const x=X(r.n),y=Y(r.b)
   if(r.p!=='原版')parts.push('<circle cx="'+x+'" cy="'+y+'" r="6.2" fill="white"/>')
   if(r.alt){
    const z=Y(r.alt.b)
    // Offset the marker horizontally so a half-point delta is still legible.
    parts.push('<g class="alternate"><path stroke="white" stroke-width="4" d="M'+x+' '+y+'L'+(x+8)+' '+z+'"/><path d="M'+x+' '+y+'L'+(x+8)+' '+z+'" stroke="#7336a6" stroke-width="1.8"/><path d="M'+(x+3)+' '+z+'l5 -5 5 5 -5 5Z" fill="#843bb3" stroke="white" stroke-width="1.2"/></g>')
   }
   parts.push('<circle cx="'+x+'" cy="'+y+'" r="'+(r.p==='原版'?(extra?3.7:3.15):4.6)+'" fill="#105650" stroke="white" stroke-width="1.1"/>')
  }
  parts.push('<g class="cursor" hidden><path d="M0 '+T+'v'+H+'" stroke="#154d51" stroke-width="1.4" stroke-dasharray="3 3"/><circle fill="none" r="7.5" stroke="#104840" stroke-width="2.6"/></g>')
  for(const r of list){
   const x=X(r.n)
   parts.push('<rect data-n="'+r.n+'" x="'+(x-D/2)+'" y="0" width="'+D+'" height="'+(T+H+26)+'" fill="transparent"><title>'+r.n+' · '+r.name+'　V2 '+pts(r)+'</title></rect>')
  }
  parts.push('</svg>')
  box.innerHTML=parts.join('')
  const c=box.querySelector('.cursor')
  return n=>{
   const inside=list[0].n<=n&&list.at(-1).n>=n
   c.toggleAttribute('hidden',!inside)
   if(inside){
    c.setAttribute('transform','translate('+X(n)+',0)')
    c.querySelector('circle').setAttribute('cy',Y(rows[n-1].b))
   }
  }
 }
 const marks=[draw($('chart1'),rows.slice(0,125),1),draw($('chart2'),rows.slice(125),2)]
 function focus(n,move=false){
  if(!Number.isInteger(n)||n<1||n>175)return
  active=n
  const r=rows[n-1]
  $('find').value=String(n)
  $('find').removeAttribute('aria-invalid')
  $('problem').hidden=true
  $('compareLegend').hidden=!r.alt
  const dual=(k,unit='')=>'<b>'+r[k]+unit+'</b>'+(r.alt?'<span> → </span><b class="purple">'+r.alt[k]+unit+'</b>':'')
  const side=s=>'<div><small>'+s[0]+'</small>'+dual(s[1],s[2])+'</div>'
  $('details').innerHTML='<div class="identity">'+img(r)+'<div><small>'+r.theme+'　'+r.id+'　'+badge(r.p)+'</small><strong>'+r.n+' · '+r.name+' '+label(r)+'</strong></div></div>'+[['V2 评分','b'],['证明步数','steps'],['平均槽压','pressure','%'],['最长高压','high',' 步'],['最长唯一选择','unique',' 步'],['双球同选','pairs',' 次']].map(side).join('')
  $('rates').innerHTML='<strong>模拟通关率</strong>'+['随机','优先释放','优先消除','三步前瞻'].map((t,i)=>'<span>'+t+' <b>'+r.win[i]+'%</b>'+(r.alt?' → <b class="purple">'+r.alt.win[i]+'%</b>':'')+'</span>').join('')+'<small>每种策略每版 2,000 局</small>'
  for(const mark of marks)mark(n)
  for(const b of document.querySelectorAll('[data-go]'))b.setAttribute('aria-pressed',String(+b.dataset.go===n))
  if(move){
   const target=document.querySelector('[data-n="'+n+'"]')
   const rect=target.getBoundingClientRect(),el=target.closest('.scroller'),zone=el.getBoundingClientRect()
   if(rect.left<zone.left+16||rect.right>zone.right-16)el.scrollLeft+=rect.left-zone.left-zone.width/2
  }
  $('previous').disabled=n<=1
  $('next').disabled=n>=175
 }
 function jump(){
  const value=$('find').value.trim().normalize('NFKC').toUpperCase()
  const match=rows.find(r=>String(r.n)===value||r.name===value||r.id===value)
  if(!match){$('problem').hidden=false;$('find').setAttribute('aria-invalid','true');return}
  focus(match.n,true)
 }
 $('find').onkeydown=e=>{if(e.key==='Enter')jump()}
 $('go').onclick=jump
 $('previous').onclick=()=>focus(active-1,true)
 $('next').onclick=()=>focus(active+1,true)
 $('toggle').onclick=()=>{
  overlay=!overlay
  document.body.classList.toggle('onlyOriginal',!overlay)
  $('toggle').setAttribute('aria-pressed',String(overlay))
  $('toggle').textContent=overlay?'隐藏建议点':'显示建议点'
 }
 $('file').onclick=()=>{
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a')
  a.href=url;a.download='curve-175.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
 }
 document.addEventListener('click',e=>{
   const level=e.target.closest('[data-go],[data-n]')
   if(!level)return
   focus(+(level.dataset.go||level.dataset.n),!!level.dataset.go)
   const panel=$('panel').getBoundingClientRect()
   if(panel.top<0||panel.bottom>innerHeight)$('panel').scrollIntoView({block:'start'})
 })
 const hash=location.hash.slice(1)
 focus(rows.some(r=>String(r.n)===hash)?Number(hash):144,true)
}
const html=`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';img-src data:;style-src 'unsafe-inline';script-src 'unsafe-inline';base-uri 'none';form-action 'none'">
<title>口袋动物捕捉 · 175 关难度曲线</title>
<style>
*{box-sizing:border-box}body{margin:0;background:linear-gradient(145deg,#cff1ed,#f3f6dc);color:#173c42;font:15px/1.45 "Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif;font-variant-numeric:tabular-nums}
main{margin:auto;max-width:1460px;padding:20px 24px}
h1,h2,p{margin:0}h1{font-size:31px;line-height:1.15;letter-spacing:1px}h2{font-size:19px}
img{display:block}small,.small{color:#4f6c72;font-size:13px}
button,input{font:inherit;color:inherit;background:white;border:1px solid #bdd7cf;border-radius:11px;padding:8px 13px;min-height:40px}button{font-weight:bold;cursor:pointer}
button:hover,button:focus-visible,button[aria-pressed=true]:not(#toggle){background:#eaf8eb;border-color:#3f9280}
input{width:138px}input[aria-invalid]{border-color:#aa373a}
button:disabled{opacity:.5;cursor:default}button.main{background:#126352;color:white;border-color:#126352}
header,.tools,.row,.key,.name,.tilehead,.compare,.identity,#observed,.watchline,.summary,#rates,.findbar{display:flex;align-items:center}
header{gap:22px;margin:0 0 16px;padding:0 7px}
#logo{width:171px;max-height:72px;object-fit:contain}
.title{border-left:2px solid #8ac8b9;padding-left:22px}
.title small{color:#336662;font-weight:bold}
.tools{gap:10px;margin-left:auto;flex-wrap:wrap}#problem{font-size:14px;color:#a83e3e;padding-bottom:12px}
.panel{background:#fffef7;border-radius:21px;box-shadow:0 3px 0 #accbbf;border:1px solid #b4d4c7;padding:20px 24px;margin-bottom:15px}
#compareLegend:not([hidden]){float:right;font-size:13px;margin:0 0 6px 6px}#details{clear:both}#panel{padding-top:15px;padding-bottom:14px;scroll-margin-top:6px}
#details{display:grid;grid-template-columns:1.8fr repeat(6,1fr);align-items:center;gap:8px}
#details small{display:block;letter-spacing:.4px;margin-bottom:3px}#details b{font-size:17px}
.identity{gap:16px}.identity img{width:68px;height:56px;object-fit:contain;image-rendering:pixelated}.identity strong{font-size:19px}
#rates{font-size:14px;gap:28px;border-top:1px solid #dde6df;margin-top:13px;padding-top:10px;flex-wrap:wrap}
#rates small{margin-left:auto}
.summary{gap:26px;margin-bottom:13px;flex-wrap:wrap}
#tierCounts{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;flex:1 1 680px}
.tier{display:inline-block;font-weight:bold;font-size:12px;border-radius:7px;padding:3px 7px;vertical-align:middle}
#tierCounts .tier{display:flex;align-items:center;gap:8px;padding:6px 11px;font-size:15px;border-radius:10px;white-space:nowrap}
.tier span{font-size:12px;font-weight:400}.tier strong{margin-left:auto}
.t0{background:#e1f5e7;color:#18623a}.t1{background:#dcedfd;color:#204f85}.t2{background:#fff0c7;color:#804600}.t3{background:#fde3dd;color:#973c32}
.key{gap:10px;font-size:14px;font-weight:bold}.key i{display:inline-block;width:28px;height:3px;background:#14635e;position:relative}
.key i::before{content:"";position:absolute;left:9px;top:-4px;width:10px;height:10px;border-radius:50%;background:#105650}
.key em{width:11px;height:11px;transform:rotate(45deg);background:#843bb3;margin:0 1px 0 11px}
.purple{color:#7733a3}.key button{font-size:13px;min-height:32px;padding:5px 10px;margin-left:6px}
.row{justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:8px;padding-bottom:3px}
.row h2 strong{font-size:15px;color:#23725e;background:#e2f4ea;padding:5px 11px;border-radius:10px;margin-right:12px}
.scroller{overflow-x:auto;scrollbar-width:thin}
.scroller svg{width:100%;min-width:1060px;display:block}
svg text{fill:#3d5f60;font-size:14px}svg [data-n]{cursor:pointer}svg [data-n]:hover{fill:#215759;fill-opacity:.07}
svg .mark{font-size:12px;font-weight:bold;text-anchor:middle}
svg [hidden],.onlyOriginal .alternate{display:none}
.charthead{padding:10px 0 8px;border-top:1px solid #d5e4da;margin-top:11px}
.charthead small{display:flex;gap:7px;align-items:center;flex-wrap:wrap}.flag{display:inline-block;padding:1px 6px;border-radius:6px;font-size:12px;font-weight:bold;background:#ffe3dd;color:#9b352e}
.P1{color:#8b530e;background:#ffedc5}.watch{color:#35578b;background:#dce6f6}
#cards{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:10px;margin:12px 0 11px}
.tile{display:block;padding:11px;border-radius:15px;border:1px solid #cfe0d4;background:#fff;font-weight:normal}
.tilehead{font-size:13px;justify-content:space-between;color:#496565}
.name{gap:10px;justify-content:center;margin:7px auto 3px;font-size:17px;font-weight:bold}
.name img{width:46px;height:42px;object-fit:contain;image-rendering:pixelated}
.compare{font-size:21px;justify-content:center;gap:10px}.compare span{color:#718488;font-size:17px}
.watchline{gap:12px;flex-wrap:wrap}.watchline p{font-size:14px}
#observed{gap:8px;flex-wrap:wrap}
#observed button{border:0;background:#eaf0f6;color:#375577;padding:5px 10px;border-radius:8px;font-size:13px;min-height:32px}
footer{padding:0 4px;color:#45665e;font-size:13px}
.onlyPng{display:none}
.static .interactive,.static .cursor{display:none}.static .onlyPng{display:block}
.static header .onlyPng{margin-left:auto;font-size:15px;font-weight:bold;color:#335d5d}
.static .tile{background:#fff!important;border-color:#cfe0d4!important}
#toolbar{display:flex;gap:4px}
@media(max-width:1180px){
 header,.tools{flex-wrap:wrap;gap:10px}#cards{grid-template-columns:repeat(4,1fr)}.tools{margin-left:0}
 #details{grid-template-columns:repeat(3,1fr)}.identity{grid-column:1/-1}
 .summary{gap:10px}#rates{gap:12px}.scroller svg{min-width:1200px}
}
@media(max-width:720px){
 main{padding:12px 8px}#logo{width:103px}.title{padding-left:12px}.title small{font-size:11px}
 h1{font-size:21px}header{padding:3px;gap:13px}h2{font-size:17px}
 .panel{padding:13px}.tools{width:100%;gap:6px}#toolbar{width:100%}#toolbar input{flex:1;width:75px}button,input{font-size:14px;padding:7px}
 #file{font-size:12px;min-height:30px;margin-left:auto}#tierCounts{grid-template-columns:repeat(2,1fr);gap:5px}
 #tierCounts .tier{padding:5px;gap:4px;font-size:13px}.tier span{font-size:11px}
 #details{grid-template-columns:repeat(2,1fr)}#details b{font-size:14px}
 #cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 #rates{display:grid;grid-template-columns:1fr 1fr;font-size:12px;gap:5px}#rates small{grid-column:2;grid-row:1;margin:0;font-size:11px}#rates span{white-space:nowrap}#rates span b{font-size:11px}
 .key{font-size:12px;gap:6px}.key i{width:21px}.key em{margin-left:6px;width:9px;height:9px}
 .key button{font-size:12px;padding:5px}
}
</style></head>
<body><main>
<header>
<img id="logo" alt="口袋动物捕捉" src="${logo}">
<div class="title"><small>V1.2.0　STAGE 3.1</small><h1>175 关难度曲线</h1></div>
<div class="onlyPng">原候选 175 关　 /　 7 关建议　 /　 3 关观察</div>
<div class="tools interactive"><div id="toolbar">
<button id="previous">上一关</button><input id="find" aria-label="查询关号、编号或动物名" placeholder="关号或动物名" maxlength="22">
<button id="go" class="main">查询</button><button id="next">下一关</button></div><button id="file">下载明细 CSV</button></div>
</header>
<div class="interactive" id="problem" hidden role="alert">请输入 1–175 之间的关号、素材编号或完整动物名。</div>
<section id="panel" class="panel interactive" aria-live="polite"><small id="compareLegend">原版数据　→　<b class="purple">独立建议</b></small><div id="details"></div><div id="rates"></div></section>
<section class="panel">
<div class="summary">
<div id="tierCounts"></div>
<div class="key"><i></i>原版 V2<em></em><span class="purple">建议 V2</span><button class="interactive" id="toggle" aria-pressed="true">隐藏建议点</button></div>
</div>
<div class="row"><h2><strong>01 – 125</strong>重制关卡</h2><small class="interactive">点击曲线查看单关数据，窄屏可左右滑动。</small><small class="onlyPng">按原始展示顺序排列，难度分档采用原版 V2。</small></div>
<div id="chart1" class="scroller"></div>
<div class="row charthead"><h2><strong>126 – 175</strong>史前动物与昆虫王国</h2><small><span class="flag">P0</span>优先复核<span class="flag P1">P1</span>次优先复核<span class="flag watch">观</span>保留观察</small></div>
<div id="chart2" class="scroller"></div>
</section>
<section class="panel"><div class="row"><h2>7 关建议对照</h2><small>原版 → 建议　·　差值按建议减原版计算，尚未应用。</small></div>
<div id="cards"></div>
<div class="watchline"><span class="flag watch">仅观察</span><div id="observed"></div><p>这 3 关沿用原版配置。</p></div>
</section>
<footer>数据来自 Stage3 原始候选及独立建议。紫色菱形向右微移以避免重叠，仍对应标出的同一关。<span class="interactive">槽压为证明路径的平均占槽比例，高压为结算后至少占用四槽。策略模拟结果仅供对照。</span></footer>
</main>
<script type="application/json" id="dataset">${records}</script>
<script>(${render.toString()})()</script></body></html>`
write(path('index.html'),html)
console.log('175 rows, 7 independent proposals',rows.filter(r=>r.alt).map(r=>r.n+' '+r.b+' → '+r.alt.b))
