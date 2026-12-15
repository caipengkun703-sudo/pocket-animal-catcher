'use strict'
const {animals, scenes, groups} = window.GALLERY
const $ = s => document.querySelector(s)
const byNo = n => animals.find(a => a.n === Number(n))
const short = ['家养','森林','草原','海洋','动物园','史前','昆虫']
const picture = (src, name, style='') => '<img draggable="false" src="'+src+'" alt="'+name+'" class="'+style+'">'
const category = id => groups.find(g=>g.id===id)
const state = {selected:'prehistoric', owned:new Set(), mode:'demo'}
const list = $('#cards'), layer = $('#layer'), panel = $('#panel'), atlas = $('#atlas')
const media = matchMedia('(max-width: 810px), (max-height: 570px)')
const pending = a=> a.status==='pending_review'
const samples = animals.filter(pending)
const imageFor = a=>!a.hd ? a.pixel : state.owned.has(a.n) ? a.hd : a.shadow
const fitTab=()=>{
  const box=$('#tabs'), active=box.querySelector('[aria-pressed=true]')
  if(active) box.scrollLeft=active.offsetLeft-(box.clientWidth-active.offsetWidth)/2
}
function refresh(){
  const g=category(state.selected), cards=animals.filter(a=>a.group===g.id).sort((a,b)=>a.pos-b.pos)
  const count=cards.filter(a=>state.owned.has(a.n)).length
  $('#total').textContent=state.owned.size+' / '+animals.length
  $('#group').textContent=g.name
  $('#progress').textContent='已捕捉 '+count+' / '+cards.length
  $('.track i').style.width=(100*count/cards.length)+'%'
  for (const tab of document.querySelectorAll('[data-group]')) tab.setAttribute('aria-pressed',tab.dataset.group===g.id)
  for (const mode of document.querySelectorAll('[data-mode]')) mode.setAttribute('aria-pressed',mode.dataset.mode===state.mode)
  const top=list.scrollTop
  list.innerHTML=cards.map(a=>{
    const owned=state.owned.has(a.n), label=a.hd ? (owned?'已解锁':'未解锁') : '像素占位'
    return '<button class="card '+(owned?'owned':'locked')+((pending(a)||!a.hd)?' marked':'')+'" data-no="'+a.n+'" aria-label="第'+a.n+'关 '+a.name+' '+label+'">'+
        '<div class="visual">'+picture(imageFor(a),a.name,a.hd?'':'pixel')+'</div>'+
        (pending(a)?'<em>样例</em>':!a.hd?'<em class="draft">占位</em>':'')+
        (!owned&&a.hd?'<b aria-hidden="true">?</b>':'')+
        '<span class="identity '+(a.name.length>4?'long':'')+'"><span>'+a.n+'</span>'+a.name+'</span></button>'
  }).join('')
  list.scrollTop=top
}
function select(id,n){
  const changed=state.selected!==id
  state.selected=id
  refresh()
  if(changed) list.scrollTop=0
  fitTab()
  if(n){
    const card=list.querySelector('[data-no="'+n+'"]')
    list.scrollTop=card.offsetTop-(list.clientHeight-card.clientHeight)/2
  }
}
function setMode(mode){
  state.mode=mode
  state.owned=new Set(animals.filter(a=>mode==='full'||(mode==='demo'&&a.hd&&(a.pos<=12||a.pos%3===1)&&![149,175].includes(a.n))).map(a=>a.n))
  refresh()
}
let previousFocus=null
function close(){
  layer.hidden=true
  layer.replaceChildren()
  atlas.inert=false
  if(previousFocus?.isConnected) previousFocus.focus({preventScroll:true})
  previousFocus=null
}
function modal(body,kind){
  if(layer.hidden) previousFocus=document.activeElement
  layer.innerHTML='<section class="sheet '+kind+'"><button type="button" class="close" data-close aria-label="关闭">×</button>'+body+'</section>'
  layer.hidden=false
  atlas.inert=true
  layer.tabIndex=-1
  layer.focus({preventScroll:true,focusVisible:false})
}
function detail(a,view){
  const unlocked=state.owned.has(a.n)
  view=view||(a.hd?(unlocked?'hd':'shadow'):'pixel')
  const switches=a.hd?'<div class="switch">'+[['hd','原画'],['shadow','剪影'],['pixel','像素画']].map(([k,n])=>'<button data-view="'+k+'" aria-pressed="'+(view===k)+'">'+n+'</button>').join('')+'</div>':''
  const notes=a.hd?(pending(a)?'样例待验收':'已验收原画')+'　·　'+(unlocked?'预览已解锁':'预览未解锁'):'像素占位　·　原画及剪影待制作'
  const description=!a.hd?'此处仅展示已冻结的关卡像素画。':view==='shadow'?'捕捉这只动物后，图鉴会显示它的高清原画。':a.caption
  modal('<div data-animal="'+a.n+'"><h3>'+category(a.group).name+'</h3>'+
    '<div class="portrait">'+picture(a[view],a.name,view==='pixel'?'pixel':'')+'</div>'+
    '<h2 id="title">'+a.n+' · '+a.name+'</h2><p>'+description+'</p>'+
    '<div class="note">'+notes+'</div>'+switches+
    (a.hd?'<button class="btn green" data-flip>'+(unlocked?'预览未解锁卡片':'预览已解锁卡片')+'</button>':'')+
    '<button class="btn lavender" data-close>返回图鉴</button></div>','detail')
}
function scene(g,n){
  const s=scenes.find(x=>x.id===g), actors=samples.filter(a=>a.group===g)
  const a=n?byNo(n):null
  modal('<h2 id="title">'+s.name+'</h2><p>分类浮岛　·　静态样例</p><div class="stage">'+picture(s.url,s.name,'island')+(a?picture(a.hd,a.name,'actor actor'+a.n):'')+'</div>'+
    '<div class="switch">'+[{n:0,name:'仅场景'},...actors].map(x=>'<button data-scene="'+g+'" data-actor="'+x.n+'" aria-pressed="'+(x.n===n)+'">'+x.name+'</button>').join('')+'</div>'+
    '<button class="btn green" data-jump="'+g+'">查看'+category(g).name+'图鉴</button><button class="btn lavender" data-close>返回</button>','landscape')
}
function showPanel(open){
  const wasOpen=panel.classList.contains('visible')
  panel.classList.toggle('visible',open)
  $('#device').inert=media.matches && open
  if(open){
    $('.inner').scrollTop=0
    $('#shut').focus({preventScroll:true})
  }else if(wasOpen&&media.matches) $('#more').focus({preventScroll:true})
}
$('#tabs').innerHTML=groups.map(({id,name},i)=>'<button class="btn" data-group="'+id+'" aria-label="'+name+'">'+short[i]+'</button>').join('')
$('.shortcuts').innerHTML=samples.map(a=>'<button data-sample="'+a.n+'">'+picture(a.hd,a.name)+'<small>'+a.n+'</small>'+a.name+'</button>').join('')
$('.scenes').innerHTML=scenes.map(s=>'<button data-scene="'+s.id+'">'+picture(s.url,s.name)+s.name+'</button>').join('')
document.addEventListener('click',e=>{
  const t=e.target.closest('button')
  if(!t){
    if(e.target===layer) close()
    if(e.target===panel) showPanel(false)
    return
  }
  const d=t.dataset
  if(t.id==='more'){showPanel(true);return}
  if(t.id==='shut'){showPanel(false);return}
  if(t.closest('aside')){showPanel(false);if(!layer.hidden)close()}
  if(d.mode) return setMode(d.mode)
  if(d.dir) return select(groups[(groups.findIndex(g=>g.id===state.selected)+Number(d.dir)+groups.length)%groups.length].id)
  if(d.group) return select(d.group)
  if(d.no) return detail(byNo(d.no))
  if(d.sample){
    const a=byNo(d.sample)
    select(a.group,a.n);detail(a,'hd');return
  }
  if(d.scene) return scene(d.scene,Number(d.actor||0))
  if(d.jump){close();select(d.jump);list.scrollTop=0;return}
  if('close' in d) return close()
  const a=byNo(layer.querySelector('[data-animal]')?.dataset.animal)
  if(d.view) return detail(a,d.view)
  if('flip' in d){
    state.mode='custom'
    if(state.owned.has(a.n)) state.owned.delete(a.n)
    else state.owned.add(a.n)
    close();refresh()
    list.querySelector('[data-no="'+a.n+'"]').focus({preventScroll:true})
  }
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){if(panel.classList.contains('visible')) showPanel(false);else if(!layer.hidden)close()}
  if(e.key==='Tab'&&(!layer.hidden||panel.classList.contains('visible'))){
    const buttons=[...(!layer.hidden?layer:panel).querySelectorAll('button,a')]
    if(e.shiftKey&&[buttons[0],layer].includes(document.activeElement)){buttons.at(-1).focus();e.preventDefault()}
    else if(!e.shiftKey&&document.activeElement===buttons.at(-1)){buttons[0].focus();e.preventDefault()}
  }
})
window.addEventListener('resize',()=>{if(!media.matches)showPanel(false);fitTab()})
const params=new URLSearchParams(location.search), animal=byNo(params.get('animal')), theme=params.get('scene')
setMode('demo')
select(animal?.group||category(params.get('group'))?.id||'prehistoric',animal?.n)
if(animal) detail(animal,animal.hd?'hd':'pixel')
else if(scenes.some(s=>s.id===theme)) scene(theme,0)
