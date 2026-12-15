'use strict'
const $=s=>document.getElementById(s), all=JSON.parse($('pack').textContent)
const names=['全部难度','轻松','普通','困难','挑战'], colors=['','#248454','#3284bb','#cf7721','#c2486f']
const tags=['物种清晰','辨识困难','偏简单','难度合适','偏难','双槽压力','节奏拖沓','小屏拥挤','显示异常'], states=['待确认','通过','需调整']
const req=new URLSearchParams(location.search).get('id')
let active=all.find(x=>x.id===req)||all.find(x=>x.order===128)||all[0],world=active.category,rank=0,notes={},draft
const key=x=>'pocket-animal.stage3.manual.v1.'+x.id+'.'+x.fingerprint
function parse(text){
 try{const o=JSON.parse(text)
 if(o&&Number.isInteger(o.verdict)&&states[o.verdict]&&typeof o.memo==='string'&&Array.isArray(o.tags)&&Number.isSafeInteger(o.at)&&o.at>0)return {verdict:o.verdict,memo:o.memo.slice(0,96),tags:o.tags.filter(t=>tags.includes(t)),at:o.at}
 }catch{}return {verdict:0,memo:'',tags:[],at:0}
}
function store(x,n){notes[x.id]=n;try{localStorage.setItem(key(x),JSON.stringify(n))}catch{$('export').textContent='仅临时保存 · 导出 ↓'}}
for(const x of all){notes[x.id]=parse();try{notes[x.id]=parse(localStorage.getItem(key(x)))}catch{}}
const incoming=parse(new URLSearchParams(location.hash.slice(1)).get('note'))
if(req===active.id&&incoming.at>notes[active.id].at)store(active,incoming)
function sync(){try{history.replaceState(null,'','index.html?id='+active.id)}catch{}}
function badge(x,label=x.label){return '<span class="badge" style="--fill:'+x.badge.fill+';--fg:'+x.badge.ink+'">'+label+'</span>'}
function landscape(bug){
 const a=bug?['#b9e4ce','#fff4bb','#b6d596','#84b88b','#559774','#38775d']:['#abe0e5','#fff3c7','#a5d0b9','#78b5a8','#519687','#347366']
 return '<svg viewBox="0 0 140 106" preserveAspectRatio="none" shape-rendering="crispEdges"><defs><linearGradient id="sky" x2="0%" y2="100%"><stop stop-color="'+a[0]+'"/><stop offset="89%" stop-color="'+a[1]+'"/></linearGradient></defs><rect width="140" height="106" fill="url(#sky)"/><circle fill="#fff6bf" cx="109" cy="22" r="14"/><path fill="#fffff6" opacity=".7" d="M8 28h5v-4h4v-3h8v4h4v3h7v3H8z M90 19h7v-3h9v-4h6v4h5v3h9v2H90z"/><path fill="'+a[2]+'" d="M0 40h6v5h6v4h5v5h5v5h21v-5h19v6h32v-6h7v-5h6v-6h4v-5h9v5h5v7h6v-6h9v53H0z"/><path fill="'+a[3]+'" d="M0 61h13v6h25v5h42v-3h25v-6h17v-4h8v-4h10v38H0z"/><path fill="'+a[4]+'" d="M0 53h5v8h3v5h3v7h6v-5h5v8h92v-5h5v-7h5v5h3v-8h6v-8h7v44H0z"/><path fill="#cade90" d="M0 80h17v-4h23v-2h61v2h19v4h20v26H0z"/><path fill="#8cbe77" d="M0 86h15v4h34v3h31v-3h38v-6h22v22H0z"/><path fill="'+a[5]+'" d="M0 78h4v6h4v9h4v-5h5v9h8v5h12v4H0z M140 71h-4v5h-3v10h-4v-6h-4v10h-8v7h-8v9h31z"/><path fill="#fff5b7" d="M15 83h3v3h-3z M21 88h2v2h-2z M33 96h3v3h-3z M115 81h3v3h-3z"/></svg>'
}
function detail(){
 const x=active,n=notes[x.id],note=n.at?'#note='+encodeURIComponent(JSON.stringify(n)):''
 $('detail').innerHTML='<div class="land">'+landscape(x.category==='insect')+'<div class="spot"></div><img alt="'+x.name+'" src="'+x.src+'"><span class="num">第 '+x.order+' 关</span><div class="swatches">'+x.palette.map(c=>'<i title="'+c+'" style="background:'+c+'"></i>').join('')+'</div></div><div class="detail"><div class="line"><h1>'+x.name+'</h1>'+badge(x,x.label+' · '+x.V2)+'</div><p>'+x.width+' × '+x.height+'　·　'+x.pixels+' 格　·　'+(x.sample?'已验收样例':'新增关卡')+'</p><div class="facts">'+[[x.balls,'捕捉球'],[x.pairs,'绑定对'],[x.steps,'证明步数'],[x.pressure+'%','平均槽压']].map(([val,t])=>'<div><strong>'+val+'</strong>'+t+'</div>').join('')+'</div><div class="actions"><a class="play" href="play.html?id='+x.id+note+'">开始试玩　▶</a><button class="tool" id="edit">验收备注</button></div><footer>'+(n.at?'本机关卡备注 · '+states[n.verdict]:'五槽试玩 · 独立记录 · 不影响正式进度')+'</footer></div>'
 $('edit').onclick=edit
}
function choose(x,scroll=true){
 active=x;world=x.category;sync();grid();detail()
 if(scroll&&matchMedia('(max-width:790px)').matches)$('detail').scrollIntoView({block:'start',behavior:'smooth'})
}
function buttons(id,items,fn){
 $(id).innerHTML=items.map(([t,yes])=>'<button type="button" class="filter '+(yes?'on':'')+'" aria-pressed="'+yes+'">'+t+'</button>').join('')
 Array.from($(id).children).forEach((b,i)=>b.onclick=()=>fn(i))
}
function grid(){
 const t=$('find').value.trim().toUpperCase(),kind=$('kind').value
 const list=all.filter(x=>(!t?x.category===world:String(x.order).includes(t)||x.name.includes(t)||x.id.includes(t))&&(!rank||rank===x.rank)&&(kind==='new'?!x.sample:kind==='old'?x.sample:kind==='todo'?!notes[x.id].at:kind==='fix'?notes[x.id].verdict===2:true))
 if(list.length&&!list.includes(active)){active=list[0];sync();detail()}
 buttons('worlds',[['史前动物',!t&&world==='prehistoric'],['昆虫王国',!t&&world==='insect']],i=>{
  world=i?'insect':'prehistoric';$('find').value='';choose(all.find(x=>x.category===world&&(!rank||x.rank===rank)&&($('kind').value==='old'?x.sample:$('kind').value==='new'?!x.sample:true))||all.find(x=>x.category===world),false)
 })
 buttons('filters',names.map((s,i)=>[s,i===rank]),i=>{rank=i;grid()})
 $('total').textContent=list.length+' 关'
 $('grid').innerHTML=list.map(x=>'<button class="tile '+(x.id===active.id?'chosen':'')+'" data-id="'+x.id+'" aria-label="'+x.order+' '+x.name+' '+x.label+'"><span class="line">'+x.order+(notes[x.id].at?'<small class="note">'+states[notes[x.id].verdict]+'</small>':x.sample?'<span class="tag">样例</span>':'')+'</span><img alt="" src="'+x.src+'"><b>'+x.name+'</b>'+badge(x)+'</button>').join('')||'<div class="none">没有匹配的关卡　<button id="clear" class="tool">清除筛选</button></div>'
 Array.from($('grid').querySelectorAll('.tile')).forEach((b,i)=>b.onclick=()=>choose(list[i]))
 if($('clear'))$('clear').onclick=reset
}
function reset(){rank=0;$('kind').value='all';$('find').value='';grid()}
$('find').oninput=()=>{rank=0;$('kind').value='all';grid()}
$('find').onkeydown=e=>{if(e.key==='Enter')$('grid').querySelector('.tile')?.click()}
$('kind').onchange=grid
function edit(){
 draft=JSON.parse(JSON.stringify(notes[active.id]));$('memo').value=draft.memo;$('noteTitle').textContent=active.order+' · '+active.name
 function render(){
  buttons('states',states.map((t,i)=>[t,i===draft.verdict]),i=>{draft.verdict=i;render()})
  buttons('tags',tags.map(t=>[t,draft.tags.includes(t)]),i=>{const t=tags[i];draft.tags=draft.tags.includes(t)?draft.tags.filter(k=>k!==t):[...draft.tags,t];render()})
 }
 render();$('write').showModal()
}
$('save').onclick=()=>{store(active,{...draft,memo:$('memo').value,at:Date.now()});$('write').close();detail();grid()}
$('export').onclick=()=>{
 const rows=all.filter(x=>notes[x.id].at).map(x=>({order:x.order,id:x.id,name:x.name,levelId:x.levelId,fingerprint:x.fingerprint,result:states[notes[x.id].verdict],...notes[x.id]}))
 const b=document.createElement('a');b.href=URL.createObjectURL(new Blob([JSON.stringify({version:'stage3-review',rows},null,2)],{type:'application/json'}));b.download='stage3-review-notes.json';b.click();setTimeout(()=>URL.revokeObjectURL(b.href),5000)
}
function curve(list,title){
 const X=i=>45+42*i,Y=x=>182-2.7*x
 let h='<div class="plot"><div class="charthead"><h2>'+title+'</h2><div class="legend">'+colors.slice(1).map((c,i)=>'<span><i style="background:'+c+'"></i>'+names[i+1]+' '+list.filter(x=>x.rank===i+1).length+'</span>').join('')+'</div></div><div class="plot-scroll"><svg viewBox="0 0 1100 247" font-size="12" fill="#45605c" text-anchor="middle">'
 for(const v of [0,20,30,40,60])h+='<path d="M28 '+Y(v)+'H1080" stroke="#dae0d7" stroke-dasharray="5 4"/><text x="12" y="'+(Y(v)+4)+'">'+v+'</text>'
 h+='<polyline fill="none" stroke="#477d73" stroke-width="2.4" points="'+list.map((x,i)=>X(i)+','+Y(x.V2)).join(' ')+'"/>'
 list.forEach((x,i)=>{const y=Y(x.V2);h+='<g data-pick="'+x.id+'"><rect x="'+(X(i)-20)+'" width="40" height="245" fill="transparent"/><circle cx="'+X(i)+'" cy="'+y+'" r="6" fill="'+colors[x.rank]+'" stroke="white" stroke-width="2"/><text font-weight="bold" x="'+X(i)+'" y="'+(y-11)+'">'+x.V2+'</text><text x="'+X(i)+'" y="204">'+x.order+'</text><text font-size="11" x="'+X(i)+'" y="'+(i%2?240:222)+'">'+x.name+'</text></g>'})
 return h+'</svg></div></div>'
}
function mode(c){
 $('plots').hidden=!c;$('album').classList.toggle('on',!c);$('chart').classList.toggle('on',c)
 if(c){
 $('plots').innerHTML='<div class="charthead"><h2>50 关难度曲线</h2><span class="minor">V2 评分　·　点击圆点定位关卡　·　手指左右滑动查看</span></div>'+curve(all.filter(x=>x.category==='prehistoric'),'史前动物')+curve(all.filter(x=>x.category==='insect'),'昆虫王国')
 for(const g of $('plots').querySelectorAll('g'))g.onclick=()=>{const x=all.find(k=>k.id===g.dataset.pick);world=x.category;mode(false);reset();choose(x,false);scrollTo(0,0)}
 }
}
$('album').onclick=()=>mode(false);$('chart').onclick=()=>mode(true)
choose(active,false)
