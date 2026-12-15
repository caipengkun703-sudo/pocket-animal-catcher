const $=q=>document.querySelector(q)
const {library,logo,sky}=JSON.parse($('#pack').textContent)
$('#pack').remove()
$('#logo').src=logo
document.body.style.setProperty('--sky','url('+sky+')')
const fresh=library.filter(r=>r.order>175)
const categories=[...new Set(library.map(r=>r.category))]
const byCat=k=>fresh.filter(row=>row.category===k)
const tags=['物种清晰','辨识困难','偏简单','难度合适','偏难','双槽压力','节奏拖沓','小屏拥挤','显示异常']
const verdicts=['待确认','通过','需调整']
const key=r=>'pocket-animal.stage33.review.v1.'+r.id+'.'+r.fp
const notes=new Map()
const url=new URL(location.href)
let chosen=library.find(r=>r.id===url.searchParams.get('id')||r.order===Number(url.searchParams.get('order')))||fresh[0]
let plot=chosen.order<=175||url.searchParams.get('chart')==='1',recent=false
function loadNotes(){
 for(const row of fresh){
   try{
     let existing=null
     try{existing=localStorage.getItem(key(row))}catch{}
     const incoming=row===chosen?new URLSearchParams(location.hash.slice(1)).get('note'):null
     for(const raw of [existing,incoming]){
       if(!raw)continue
       const n=JSON.parse(raw)
       if(!n||!Number.isSafeInteger(n.at)||n.at<1||!Number.isInteger(n.verdict)||!verdicts[n.verdict]||typeof n.memo!=='string'||!Array.isArray(n.tags))continue
       const note={verdict:n.verdict,tags:n.tags.filter(t=>tags.includes(t)),memo:Array.from(n.memo).slice(0,96).join(''),at:n.at}
       if((notes.get(row.id)?.at||0)>=note.at)continue
       notes.set(row.id,note)
       if(raw===incoming)try{localStorage.setItem(key(row),JSON.stringify(note))}catch{$('#status').textContent='本机限制保存，请先导出本次备注再进入其他关卡。'}
     }
   }catch{}
 }
 $('#count').textContent='已备注 '+notes.size+' / '+fresh.length
}
const href=r=>'play.html?id='+r.id+(notes.has(r.id)?'#note='+encodeURIComponent(JSON.stringify(notes.get(r.id))):'')
const badge=({ink,fill,edge,label},extra='')=>'<span class="badge" style="color:'+ink+';background:'+fill+';border-color:'+edge+'">'+label+extra+'</span>'
$('#export').onclick=()=>{
 loadNotes()
 const entries=fresh.map(({id,order,name,categoryName,fp,V2,badge})=>{
   const n=notes.get(id)
   return {order,id,name,categoryName,V2,difficulty:badge.label,fingerprint:fp,review:n?{...n,conclusion:verdicts[n.verdict]}:null}
 })
 const data={format:'pocket-animal-stage3.3-review',exportedAt:new Date().toISOString(),entries}
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
 a.download='stage3.3-验收备注-'+Date.now()+'.json'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 $('#status').textContent='已生成 '+fresh.length+' 关清单，含 '+notes.size+' 份本机备注。'
}
const updateAddress=()=>{try{history.replaceState(null,'','?id='+chosen.id+(plot?'&chart=1':''))}catch{}}
function select(r,chart=false){
 chosen=r
 plot=chart||r.order<=175
 recent=recent&&r.order>175
 updateAddress()
 render()
}
function render(){
 $('#list').setAttribute('aria-pressed',!plot)
 $('#line').setAttribute('aria-pressed',plot)
 $('#gallery').hidden=plot
 $('#plot').hidden=!plot
 $('#headline').textContent=plot?'关卡难度曲线':'新动物试玩'
 $('#intro').textContent=plot?'按展示顺序排列，点选曲线查看关卡信息。':'共 '+fresh.length+' 关，试玩手册可查证明、记评价。'
 if(plot){renderChart();return}
 $('#categories').innerHTML=categories.map(k=>'<button data-cat="'+k+'" '+(byCat(k).length?'':'disabled')+' aria-pressed="'+(k===chosen.category)+'">'+library.find(r=>r.category===k).categoryName+'</button>').join('')
 const tab=$('#categories [aria-pressed=true]')
 $('#categories').scrollLeft=tab.offsetLeft-$('#categories').offsetLeft-($('#categories').clientWidth-tab.offsetWidth)/2
 $('#picks').innerHTML=byCat(chosen.category).map(r=>{
   const note=notes.get(r.id)
   return '<button class="tile" data-id="'+r.id+'" aria-pressed="'+(r===chosen)+'"><img alt="" src="'+r.image+'"><span><small>'+r.order+(note?' <em>'+verdicts[note.verdict]+'</em>':'')+'</small><b>'+r.name+'</b>'+badge(r.badge)+'</span></button>'
 }).join('')
 const r=chosen
 $('.subject').src=r.image
 $('.subject').alt=r.name+'像素原画'
 $('#kicker').textContent=r.categoryName+'　/　第 '+r.order+' 关'
 $('#animal').textContent=r.name
 $('#tag').innerHTML=badge(r.badge)
 $('#colors').innerHTML=rPalette(r)+'<span>'+r.width+' × '+r.height+'</span>'
 $('#stats').innerHTML=[['像素数',r.pixels],['捕捉球',r.balls],['双选次数',r.doublePicks],['证明步数',r.steps]].map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')
 $('#start').href=href(r)
}
function rPalette(r){return r.palette.map(c=>'<i style="background:'+c+'" title="'+c+'"></i>').join('')}
$('#picks').onclick=e=>{const b=e.target.closest('button');if(b)select(fresh.find(r=>r.id===b.dataset.id))}
$('#categories').onclick=e=>{const b=e.target.closest('button');if(b)select(byCat(b.dataset.cat)[0])}
function move(d){
 const src=plot&&!recent?library:fresh
 const next=src[(src.indexOf(chosen)+d+src.length)%src.length]
 if(plot){chosen=next;updateAddress();highlight(true)}else select(next)
}
$('#prev').onclick=()=>move(-1)
$('#next').onclick=()=>move(1)
$('#list').onclick=()=>select(chosen.order<176?byCat(chosen.category)[0]||fresh[0]:chosen)
$('#line').onclick=()=>select(chosen,true)
$('#see').onclick=()=>{recent=true;select(chosen,true)}
$('#scope').onclick=()=>{recent=!recent;select(recent&&chosen.order<=175?fresh[0]:chosen,true)}
const query=$('#search'),results=$('#results')
function matches(){
 const raw=query.value.trim()
 const n=raw.replace(/^第\s*|\s*关$/g,'')
 if(!raw)return []
 if(/^\d+$/.test(n))return library.filter(r=>r.order===Number(n)).concat(library.filter(r=>String(r.order).startsWith(n)&&r.order!==Number(n)))
 return library.filter(r=>r.name.includes(raw)||r.id.toLowerCase()===raw.toLowerCase()).sort((a,b)=>Number(b.name===raw)-Number(a.name===raw))
}
function search(){
 const rows=matches()
 results.hidden=!query.value.trim()
 results.innerHTML=rows.map(r=>'<button data-id="'+r.id+'"><span>'+r.order+'　'+r.name+'</span><small>'+r.categoryName+' · '+(r.order>175?'试玩':'查阅')+'</small></button>').join('')||'<p style="padding:12px">未找到对应关卡</p>'
}
function locate(r){
 if(!r){search();query.focus();return}
 results.hidden=true
 query.value=''
 query.blur()
 select(r)
}
query.oninput=query.onfocus=search
$('#go').onclick=()=>locate(matches()[0])
results.onclick=e=>{const id=e.target.closest('button')?.dataset.id;if(id)locate(library.find(r=>r.id===id))}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#find'))results.hidden=true})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){results.hidden=true;return}
 if(e.target===query){
   if(e.key==='Enter'&&!e.isComposing)locate(matches()[0])
   return
 }
 if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();move(e.key==='ArrowRight'?1:-1)}
})
const chart=$('#graph'),viewport=$('#window')
const colors=['#299a66','#3086c2','#ed8833','#cb446f']
let xs,ys,rows,graphic
function renderChart(){
 rows=recent?fresh:library
 $('#scope').textContent=recent?'显示全部 '+library.length+' 关':'只看新增 '+fresh.length+' 关'
 $('#legend').innerHTML=[1,2,3,4].map(rank=>{
  const levels=rows.filter(r=>r.badge.rank===rank)
  return levels.length?badge(levels[0].badge,' '+levels.length):''
 }).join('')
 const max=10*Math.max(6,Math.ceil(Math.max(...rows.map(r=>r.V2))/10))
 const width=1000,height=306
 xs=i=>44+933*i/Math.max(1,rows.length-1)
 ys=y=>height-256*y/max
 const parts=['<svg viewBox="0 0 '+width+' 345" xmlns="http://www.w3.org/2000/svg">']
 const line=(x1,y1,x2,y2,attr)=>parts.push('<path d="M'+x1+' '+y1+'L'+x2+' '+y2+'" '+attr+'/>')
 const label=(x,y,s)=>parts.push('<text x="'+x+'" y="'+y+'" text-anchor="middle" font-size="14" fill="#486475">'+s+'</text>')
 label(17,31,'V2')
 for(let y=0;y<=max;y+=10){
   if(y<max)parts.push('<rect x="41" y="'+ys(y+10)+'" width="942" height="'+(ys(y)-ys(y+10))+'" fill="'+colors[y<20?0:y<30?1:y<40?2:3]+'" opacity=".06"/>')
   line(41,ys(y),983,ys(y),'stroke="#d5e2df" stroke-width="1"')
   label(17,ys(y)+5,y)
 }
 for(const [i,r] of rows.entries()){
   if(i===0||r.order%(recent?5:20)===0||i===rows.length-1)label(xs(i),333,r.order)
 }
 parts.push('<polyline stroke="#476682" stroke-width="1.8" stroke-linejoin="round" points="'+rows.map((r,i)=>xs(i)+','+ys(r.V2)).join(' ')+'"/>')
 for(const [i,r] of rows.entries())parts.push('<circle cx="'+xs(i)+'" cy="'+ys(r.V2)+'" r="'+(recent?5:2.4)+'" fill="'+colors[r.badge.rank-1]+'"><title>'+r.order+' '+r.name+' · V2 '+r.V2+'</title></circle>')
 parts.push('<g id="cursor"><path stroke="#305b6f" stroke-width="1.7" stroke-dasharray="4 3" d="M0 36V306"/><circle id="point" fill="#fff" stroke="#25556b" stroke-width="3" r="6"/></g><g id="bubble"><rect x="-110" y="3" rx="14" width="220" height="30" fill="#22596a"/><text id="readout" text-anchor="middle" fill="white" font-weight="600" font-size="15" y="24"/></g></svg>')
 chart.innerHTML=parts.join('')
 graphic=chart.querySelector('svg')
 chart.setAttribute('role','slider')
 chart.tabIndex=0
 chart.setAttribute('aria-label','左右方向键查看相邻关卡的 V2 难度')
 chart.setAttribute('aria-valuemin',rows[0].order)
 chart.setAttribute('aria-valuemax',rows.at(-1).order)
 highlight(true)
}
function highlight(scroll){
 const r=chosen
 const cx=xs(rows.indexOf(r))
 $('#cursor').setAttribute('transform','translate('+cx+' 0)')
 $('#point').setAttribute('cy',ys(r.V2))
 const title=r.order+'　'+r.name+'　V2 '+r.V2
 $('#readout').textContent=title
 $('#bubble').setAttribute('transform','translate('+Math.max(112,Math.min(888,cx))+' 0)')
 chart.setAttribute('aria-valuenow',r.order)
 chart.setAttribute('aria-valuetext',title)
 $('#focus').innerHTML='<img src="'+r.image+'" alt=""><div><b>第 '+r.order+' 关 · '+r.name+'</b>'+badge(r.badge)+'<p>'+r.categoryName+'　V2 '+r.V2+'　'+r.width+' × '+r.height+'</p><p>'+r.pixels+' 像素　'+r.balls+' 颗球　双选 '+r.doublePicks+' 次　证明 '+r.steps+' 步</p></div>'+(r.order>175?'<a id="run" href="'+href(r)+'">开始捕捉</a>':'<button id="jump">查看同类新关</button>')
 if($('#jump'))$('#jump').onclick=()=>select(byCat(r.category)[0]||fresh[0])
 if(scroll)viewport.scrollLeft=graphic.getBoundingClientRect().width*cx/1000-viewport.clientWidth/2
}
chart.onclick=e=>{
 const box=graphic.getBoundingClientRect()
 const x=(e.clientX-box.left)*1000/box.width
 chosen=rows[Math.max(0,Math.min(rows.length-1,Math.round((x-44)*(rows.length-1)/933)))]
 highlight(false);updateAddress()
}
window.addEventListener('pageshow',()=>{loadNotes();render()})
loadNotes()
render()
