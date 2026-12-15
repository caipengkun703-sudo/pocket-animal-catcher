import {homeScreen,homeImages} from '../../../wechat-minigame/src/web-front.ts'
import {contain} from '../../../wechat-minigame/src/rc2-theme.ts'
import {victoryTitle} from '../../../wechat-minigame/src/polish-paint.ts'
import {NativeActor} from '../../../wechat-minigame/src/rc2-actor.mjs'
import registry from '../../../wechat-minigame/art/rc2/visuals.json'
import bounds from '../../../wechat-minigame/art/rc2/home-bounds.json'
const {data:cards,groups,islands}=window.ART_REVIEW
const categories=Object.keys(groups),short=['家养','森林','草原','海洋','动物园','史前','昆虫']
const featured=cards.filter(x=>x.review),fox=cards.find(x=>x.animalId==='animal-forest-001')
const from=n=>cards[n-1],items=k=>cards.filter(x=>x.categoryId===k)
const el=s=>document.querySelector(s),all=s=>Array.from(document.querySelectorAll(s))
const photo=(src,alt='',cls='')=>'<img draggable="false" src="'+src+'" alt="'+alt+'" class="'+cls+'">'
const act=(action,title,cls='',other='')=>'<button data-act="'+action+'" class="'+cls+'" '+other+'>'+title+'</button>'
const shortNo=a=>String(a.n).padStart(3,'0')
const tag=a=>'<span class="tag" style="--ink:'+a.badge.ink+';--paper:'+a.badge.fill+';--line:'+a.badge.edge+'">'+a.badge.label+'</span>'
const map=new Map(),actor=new NativeActor((w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h}))
Object.assign(registry.islands,islands)
Object.assign(bounds.animals,window.ART_REVIEW.visible.animals)
Object.assign(bounds.islands,window.ART_REVIEW.visible.islands)
const load=src=>{
 if(!map.has(src)){
   const img=new Image()
   img.src=src
   map.set(src,img)
 }
 const i=map.get(src)
 return i.complete&&i.naturalWidth?i:null
}
const msg={
 energy:'体力仅作位置预览，不会消耗。',
 settings:'独立预览不会改变任何游戏设置。',
 club:'游戏圈入口仅作位置展示。',
 rules:'左右切换动物，点动物试试跳跃。选关后可以预览解锁。'
}
const state={page:'home',category:'prehistoric',focus:featured[0],animal:fox,panel:null,complete:new Set(),width:360,height:720}
const venue=el('#viewport'),canvas=el('#scene'),ctx=canvas.getContext('2d')
const changed=()=>{const next=nextStage().n;for(const a of cards){a.completed=state.complete.has(a.n);a.unlocked=a.completed||a.n===next}}
const nextStage=()=>cards.find(x=>!state.complete.has(x.n))||cards.at(-1)
const owned=a=>state.complete.has(a.n)
const caught=k=>items(k).filter(owned).length
const reset=()=>{
 state.complete=new Set(cards.slice(0,127).map(x=>x.n))
 state.focus=featured[0];state.category='prehistoric'
 changed();home(fox)
}
const toast=t=>{
 const e=el('#toast')
 clearTimeout(toast.hide)
 e.hidden=false;e.textContent=t
 toast.hide=setTimeout(()=>{e.hidden=true},2200)
}
const cover=(src,box)=>{
 const im=load(src);if(!im)return false
 const r=contain(im,box)
 ctx.drawImage(im,r.x,r.y,r.w,r.h);return true
}
function drawer(isOpen){
 document.body.classList.toggle('drawer',isOpen)
 el('.curtain').hidden=!isOpen
 el('.shelf-toggle').setAttribute('aria-expanded',String(isOpen))
 if(isOpen)el('#shelf').scrollTop=0
}
function updatePanel(){
 const f=state.focus
 for(const node of all('.pages button'))node.setAttribute('aria-pressed',node.dataset.act===state.page)
 for(const node of all('#specimens button'))node.setAttribute('aria-pressed',node.dataset.act==='review-'+f.n)
 for(const node of all('#islands button'))node.setAttribute('aria-pressed',String(state.page==='home'&&node.dataset.act==='isle-'+state.animal.categoryId))
 el('#options').innerHTML=act('shadow-'+f.n,'未解锁')+act('show-'+f.n,'浮岛展示')+act('win-'+f.n,'通关结算')
}
function shelf(){
 el('#specimens').innerHTML=featured.map(a=>act('review-'+a.n,photo(a.portrait)+a.name+'<small>第 '+a.n+' 关</small>')).join('')
 el('#islands').innerHTML=Object.entries(islands).map(([k,img])=>act('isle-'+k,photo(img)+(k==='prehistoric'?'史前世界':'昆虫王国'))).join('')
}
function dimensions(){
 const {clientWidth:w,clientHeight:h}=venue
 const d=Math.min(devicePixelRatio,3)
 canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)
 const scale=Math.min(w/360,h/550,1.55),height=Math.min(h/scale,815)
 const x=(w-360*scale)/2,y=(h-height*scale)/2
 Object.assign(state,{width:w,height:h,scale,contentH:height,x,y})
 ctx.setTransform(scale*d,0,0,scale*d,x*d,y*d)
 state.hitKey=''
}
let frame=0
function paint(now){
 frame=0
 if(state.page!=='home'||document.hidden)return
 const a=state.animal,{width:w,height:h,x,y,scale,contentH}=state
 const hit=[],m={cards,screen:'home',economy:{energy:{enabled:true,value:5,maximum:5,remainingMs:0}},gameClubShown:true}
 const visit={featured:a,collected:state.complete.size,choiceCount:2}
 const lockedArtwork=homeImages(a)
 const ready=lockedArtwork.map(load).every(Boolean)
 if(!ready && !lockedArtwork.some(k=>map.get(k)?.complete&&!map.get(k).naturalWidth)){frame=requestAnimationFrame(paint);return}
 ctx.clearRect(-x/scale-1,-y/scale-1,w/scale+2,h/scale+2)
 homeScreen({w:360,h:contentH,c:ctx,picture:cover,m,target:(box,o)=>hit.push({box,o})},visit,now,load,actor,true)
 hit.push({box:{x:195,y:10,w:45,h:72},o:{type:'club'}})
 const key=a.id+'-'+w+'-'+h
 if(state.hitKey!==key){
   state.hitKey=key
   el('#targets').innerHTML=hit.map(({box:b,o})=>{
     const type=o.type==='cycle-animal'?(o.direction<0?'prev':'next'):o.type
     const label={prev:'上一只',next:'下一只',pet:a.name,energy:'体力',settings:'设置',rules:'玩法',club:'游戏圈',start:'开始捕捉',levels:'关卡选择',album:'我的动物'}[type]
     const pos='left:'+(x+scale*b.x)+'px;top:'+(y+scale*b.y)+'px;width:'+scale*b.w+'px;height:'+scale*b.h+'px'
     return act(type,'','','aria-label="'+label+'" style="'+pos+'"')
   }).join('')
 }
 if(!state.panel)frame=requestAnimationFrame(paint)
}
function animate(){if(!frame&&state.page==='home'&&!document.hidden&&!state.panel)frame=requestAnimationFrame(paint)}
function closeModal(){
 const node=el('#modal')
 node.hidden=true;node.innerHTML='';state.panel=null;animate()
}
function openPage(name){
 if(name!=='home'&&state.page==='home')actor.release('SUSPENDED')
 state.page=name
 closeModal()
 el('#home').hidden=name!=='home'
 el('#atlas').hidden=name==='home'
 el('#toast').hidden=true
 updatePanel()
}
function home(a){
 if(a.review)state.focus=a
 state.animal=a
 state.hitKey=''
 actor.release('TRANSITION')
 openPage('home')
 animate()
}
function cycle(direction){
 const lineup=[fox,...cards.filter(a=>a!==fox&&a.portrait&&owned(a))]
 if(!lineup.includes(state.animal))lineup.push(state.animal)
 const i=lineup.indexOf(state.animal)
 home(lineup[(i+lineup.length+direction)%lineup.length])
}
const coverImg=a=>a.portrait?(owned(a)?a.portrait:a.silhouette):a.pixel
function world(page,key,locate=0){
 state.category=key
 openPage(page)
 const album=page==='album',group=items(key),count=caught(key),title=album?'我的动物':'关卡选择'
 const first=group[0].n,last=group.at(-1).n
 const span=(last-first===24?'第 ':'分布于 ')+first+'–'+last+' 关 · '+group.length+' 关'
 const scene=album?'assets/rc2/open-album.webp':key==='domestic'||islands[key]?registry.islands[key]:'assets/rc2/scenes/'+key+'.webp'
 const hero=album?'<h2>'+groups[key]+'</h2><p>已捕捉 '+count+' / '+group.length+'</p><div class="progress"><i style="width:'+100*count/group.length+'%"></i></div>'
 :'<p>动物世界</p><h2>'+groups[key]+'</h2><small>'+span+'</small>'
 const heading='<div class="bar">'+act('home','返回','btn')+'<strong>'+title+'</strong><span>'+state.complete.size+' / '+cards.length+'</span></div>'
 const inside='<div class="hero '+(album?'album':'')+'">'+photo(scene)+'<div>'+hero+'</div></div>'
 const rail='<div class="rail">'+act('left','‹','railnav','aria-label="前一类"')+'<div class="railbody" role="tablist" aria-label="动物分类">'+categories.map((k,i)=>act('cat-'+k,short[i],'tab','aria-label="'+groups[k]+'" role="tab" aria-selected="'+(key===k)+'"')).join('')+'</div>'+act('right','›','railnav','aria-label="后一类"')+'</div>'
 const albumList=()=>'<div class="gallery">'+group.map(a=>{
  const special=!a.portrait?'<b class="draft">像素稿</b>':owned(a)?'':'<b>?</b>'
  return act('detail-'+a.n,photo(coverImg(a),'',a.portrait?'':'pixel')+special+(a.name.length>5?'<em class="number">'+shortNo(a)+'</em>':'')+'<span>'+(a.name.length>5?'':shortNo(a)+' · ')+a.name+'</span>','animal '+(owned(a)?'won ':'')+(a.name.length>=5?'long':''),'aria-label="'+shortNo(a)+' '+a.name+' '+(owned(a)?'已收集':'尚未收集')+'"')
 }).join('')+'</div>'
 const grid=()=>'<div class="stage-grid">'+group.map(a=>act('stage-'+a.n,'<strong>'+a.n+'</strong>'+tag(a)+'<small>'+(owned(a)?'已通关':a.unlocked?'可挑战':'未解锁')+'</small>','stone '+(owned(a)?'won':a.unlocked?'next':''),'aria-label="第 '+a.n+' 关 '+a.name+' '+a.badge.label+'"')).join('')+'</div>'+act('locate','定位当前关','btn locate')
 el('#atlas').innerHTML=heading+inside+rail+(album?albumList():grid())
 const strip=el('.railbody'),current=el('.tab[aria-selected=true]')
 el('[data-act=left]').disabled=categories[0]===key
 el('[data-act=right]').disabled=categories.at(-1)===key
 strip.scrollLeft=(current.clientWidth+8)*Math.max(0,categories.indexOf(key)-1)
 if(album&&locate){
   const item=el('.animal[data-act="detail-'+locate+'"]'),gallery=el('.gallery')
   if(item)gallery.scrollTop+=item.getBoundingClientRect().top-gallery.getBoundingClientRect().top-(gallery.clientHeight-item.clientHeight)/2
 }
}
function modal(a,kind){
 if(a.review)state.focus=a
 const win=kind==='win',stage=kind==='stage',raw=!a.portrait
 const locked=kind==='shadow'||(kind==='detail'&&!owned(a))
 const fresh=!owned(a)
 if(win&&fresh){
  state.complete.add(a.n);changed()
  if(state.page!=='home')world(state.page,state.category,a.n)
 }
 const icon=raw||stage?a.pixel:locked?a.silhouette:a.portrait
 state.panel={a,kind,icon,raw:raw||stage}
 updatePanel()
 const node=el('#modal')
 const registered=owned(a)
 const cap=stage?'第 '+a.n+' 关 · '+groups[a.categoryId]:groups[a.categoryId]
 const back=act('close','×','x','aria-label="关闭"')
 const title=win?'<canvas class="title-art" width="627" height="240" aria-label="捕捉成功"></canvas><p class="crumb">'+(state.complete.size===cards.length?'已完成全部 175 关':fresh?'已加入动物图鉴':'已收集该动物')+'</p>':'<p class="crumb">'+cap+'</p>'+back
 const specimen=act('zoom',photo(icon,a.name,(stage||raw)?'pixel':''),'specimen','aria-label="放大查看'+a.name+'"')
 const name='<h3>'+(win||stage?'':shortNo(a)+' · ')+a.name+'</h3>'
 const body=win?'':stage?'<p class="footnote">'+tag(a)+(registered?'已通关':a.unlocked?'可挑战':'未解锁')+'</p>':'<p class="body">'+a.caption+'</p>'
 const detail=win?'图鉴 '+shortNo(a)+' · '+groups[a.categoryId]+' '+caught(a.categoryId)+' / '+items(a.categoryId).length:stage?'仅预览结算效果，不进入实际挑战。':locked?'通关第 '+a.n+' 关即可收藏':(registered?'已收集':'原画预览')+'　·　第 '+a.n+' 关'
 const info='<p class="footnote">'+detail+'</p>'
 const draft=raw?'<span class="draft">像素稿 · 图鉴原画待制作</span>':''
 const buttons=win?
   act(a.n===cards.length?'stage-'+a.n:'stage-'+(a.n+1),a.n===cards.length?'重新挑战':'下一关','btn green')+act('home','返回首页','btn'):
   stage?act('win-'+a.n,'预览通关结算','btn green')+act('jump-'+a.n,'查看图鉴','btn purple'):
   ((locked||a.review)?act('win-'+a.n,registered?'查看通关结算':'预览解锁结算','btn green'):'')+act('close','返回图鉴','btn purple')
 node.innerHTML='<article class="panel '+(win?'winner':'')+' '+(locked?'':'portrait')+'" role="dialog" aria-label="'+a.name+'">'+title+specimen+name+draft+body+info+buttons+'</article>'
 node.hidden=false
 if(win){
  const c=el('.title-art').getContext('2d'),ribbon='assets/rc2/ribbon.webp'
  const paintRibbon=()=>{
    const i=load(ribbon);if(!i||!c.canvas.isConnected)return
    c.save();c.scale(3,3)
    const r=contain(i,{x:0,y:0,w:209,h:80})
    c.drawImage(i,r.x,r.y,r.w,r.h)
    victoryTitle(c,state.complete.size===cards.length?'全部关卡完成！':'捕捉成功！',r)
    c.restore()
  }
  if(load(ribbon))paintRibbon();else map.get(ribbon).addEventListener('load',paintRibbon,{once:true})
 }
}
function dispatch(action){
 if(action==='drawer'||action==='closeDrawer'){drawer(action==='drawer');return}
 drawer(false)
 const [mode,key]=action.split('-'),a=from(Number(key)),current=nextStage()
 if(msg[mode]){toast(msg[mode]);return}
 switch(mode){
 case 'reset':reset();toast('已恢复初始预览');return
 case 'complete':state.complete=new Set(cards.map(a=>a.n));changed();home(fox);return
 case 'prev':cycle(-1);return
 case 'next':cycle(1);return
 case 'pet':actor.action('JUMP');return
 case 'home':home(fox);return
 case 'show':home(a);return
 case 'isle':home(state.focus.categoryId===key?state.focus:featured.find(x=>x.categoryId===key));return
 case 'levels':case 'locate':world('levels',current.categoryId);return
 case 'album':world('album',state.animal===fox?state.focus.categoryId:state.animal.categoryId);return
 case 'left':case 'right':{
    const i=categories.indexOf(state.category)+(mode==='left'?-1:1)
    if(categories[i])world(state.page,categories[i])
    return
 }
 case 'cat':world(state.page,key);return
 case 'start':world('levels',current.categoryId);modal(current,'stage');return
 case 'stage':if(state.page!=='levels'||a.categoryId!==state.category)world('levels',a.categoryId);modal(a,'stage');return
 case 'detail':case 'win':modal(a,mode);return
 case 'review':case 'shadow':case 'jump':world('album',a.categoryId,a.n);modal(a,mode==='jump'?'detail':mode);return
 case 'zoom':{
  const {a,icon,raw}=state.panel
  el('#modal').insertAdjacentHTML('beforeend',act('unzoom',photo(icon,a.name,raw?'pixel':'')+a.name+'<span>轻点返回</span>','full'))
  return
 }
 case 'unzoom':el('.full')?.remove();return
 case 'close':if(el('.full'))el('.full').remove();else closeModal();return
 }
}
document.addEventListener('click',event=>{
 const btn=event.target.closest('button')
 if(btn?.dataset.act&&!btn.disabled)dispatch(btn.dataset.act)
 else if(event.target===el('#modal'))dispatch('close')
})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){
  if(document.body.classList.contains('drawer'))drawer(false)
  else if(state.panel)dispatch('close')
  else home(fox)
 }
 if(!state.panel&&!document.body.classList.contains('drawer')&&['ArrowRight','ArrowLeft'].includes(e.key)){
  e.preventDefault()
  dispatch(state.page==='home'?(e.key==='ArrowLeft'?'prev':'next'):(e.key==='ArrowLeft'?'left':'right'))
 }
})
new ResizeObserver(()=>{dimensions();animate()}).observe(venue)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)animate()})
window.addEventListener('resize',()=>{if(window.innerWidth>859&&window.innerHeight>610)drawer(false)})
load('assets/ui/game-club-home.png')
load('assets/rc2/ribbon.webp')
shelf();dimensions();reset()
const page=new URLSearchParams(location.search)
if(page.has('n')){
 const a=from(Number(page.get('n'))),mode=page.get('view')
 if(a){
   if(['album','levels'].includes(mode))world(mode,a.categoryId,a.n)
   else if(mode==='island'&&a.portrait)home(a)
   else if(['win','shadow','review'].includes(mode)&&a.review)dispatch(mode+'-'+a.n)
   else dispatch('jump-'+a.n)
 }
}
