import {notesFor,tags,verdicts} from './notes.mjs'
const $=id=>document.getElementById(id)
const {rows,logo,sky}=JSON.parse($('pack').textContent)
$('pack').remove()
$('logo').src=logo
document.body.style.setProperty('--sky','url('+sky+')')
const params=new URLSearchParams(location.search)
let current=rows.find(s=>s.id===params.get('id')||s.order===Number(params.get('order')))||rows[0]
let variant=params.get('v')==='proposal'&&current.proposal?'proposal':'original'
const entries=rows.flatMap(s=>[s.original,s.proposal].filter(Boolean))
const ledger=notesFor(entries)
const key=s=>'play.html?id='+s.id+'&v='+s.variant+ledger.fragment()
let draft,dirty=false
const write=(str)=>$('saved').textContent=str
function nav(){
  let count=0
  for(const s of entries)if(ledger.get(s).at)count++
  $('tally').textContent='已备注 '+count+' / '+entries.length+' 版'
  $('levels').innerHTML=rows.map(r=>{
    const count=Number(!!ledger.get(r.original).at)+Number(!!(r.proposal&&ledger.get(r.proposal).at))
    return '<button class="tile" data-id="'+r.id+'" aria-current="'+(current===r)+'"><span class="row"><span>'+r.order+'</span><small class="'+(count?'done':'')+'">'+(count?'已记 '+count:r.observation?'观察':r.proposal?'对照':'保留')+'</small></span><img alt="" src="'+r.image+'"><strong>'+r.name+'</strong></button>'
  }).join('')
  for(const btn of $('levels').children)btn.onclick=()=>{
    if(dirty)save()
    current=rows.find(r=>r.id===btn.dataset.id);variant='original'
    render()
  }
  const card=$('levels').querySelector('[aria-current=true]')
  if(card.offsetLeft<$('levels').scrollLeft||card.offsetLeft+card.offsetWidth>$('levels').scrollLeft+$('levels').clientWidth){
    const dx=card.getBoundingClientRect().left-$('levels').getBoundingClientRect().left
    $('levels').scrollLeft+=dx+card.offsetWidth/2-$('levels').clientWidth/2
  }
}
function swaps(row){
  if(row.observation)return '观察关，保留原版。记录卡点和上手感受。'
  if(!row.proposal)return '保留原版，本轮没有建议队列。'
  return row.diffs.map(d=>'第 '+d.col+' 列 · 第 '+d.rows.join(d.swap?' ↔ ':'、')+' 行'+(d.swap?'互换':'调整')).join('，')||'绑定配置调整'
}
function compare(){
 const {original:o,proposal:p}=current
 const badge=s=>'<span class="pill" style="background:'+s.badge.fill+';color:'+s.badge.ink+'">'+s.badge.label+'</span>'
 const specs=[
   ['V2 评分',s=>s.V2,'',1],['难度标签',badge],
   ['随机选择',s=>s.policy[0]*100,'%',2],['优先释放',s=>s.policy[1]*100,'%',2],
   ['优先消除',s=>s.policy[2]*100,'%',2],['三步前瞻',s=>s.policy[3]*100,'%',2],
   ['平均槽压',s=>s.pressure,'%',2],['最长高压',s=>s.high,' 步',0],
   ['最长唯一选择',s=>s.unique,' 步',0],['证明步数',s=>s.steps,' 步',0],['双球同选',s=>s.pairs,' 次',0],
 ]
 const lines=specs.map(([label,get,unit,n])=>{
   const val=s=>unit==null?get(s):get(s).toFixed(n)+unit
   const delta=()=>{
     if(unit==null)return '—'
     const v=get(p)-get(o)
     return (v>0?'+':'')+v.toFixed(n)+(unit==='%'?' 百分点':'')
   }
   return '<tr><th>'+label+'</th><td>'+val(o)+'</td>'+(p?'<td class="proposal">'+val(p)+'</td><td class="delta">'+delta()+'</td>':'')+'</tr>'
 }).join('')
 $('table').innerHTML='<table><thead><tr><th>指标</th><td>原版</td>'+(p?'<td class="proposal">建议版</td><td>变化</td>':'')+'</tr></thead><tbody>'+lines+'</tbody></table>'
}
function buttons(){
  $('actions').innerHTML=[current.original,current.proposal].filter(Boolean).map(s=>'<a data-v="'+s.variant+'" class="'+(s===current.original&&current.proposal?'alt':'')+'" href="'+key(s)+'">试玩'+s.tag+'</a>').join('')
  for(const a of $('actions').children)a.onclick=e=>{
    e.preventDefault()
    if(dirty)save()
    location.href=key(current[a.dataset.v])
  }
}
function save(){
  const ok=ledger.save(current[variant],draft)
  dirty=false
  nav();buttons()
  write(ok?'已保存在本机。':'浏览器禁止保存，请导出备注。')
}
function notes(){
  draft={...ledger.get(current[variant])}
  dirty=false
  const btn=t=>'<button>'+t+'</button>'
  $('remarks').innerHTML=(current.proposal?'<div id="sides">'+btn('原版')+btn('建议版')+'</div>':'<label>仅原版</label>')+'<div id="verdict">'+verdicts.map(btn).join('')+'</div><label>感受 · 多选</label><div id="tags">'+tags.map(btn).join('')+'</div><label for="memo">补充说明 · 最多 96 字</label><textarea id="memo" rows="3" maxlength="96" placeholder="遇到卡点时，记下步数和列号"></textarea><button id="save">保存备注</button><p id="saved" class="hint"></p>'
  const sync=()=>{
    for(const [i,b] of [...$('verdict').children].entries())b.setAttribute('aria-pressed',String(i===draft.verdict))
    for(const [i,b] of [...$('tags').children].entries())b.setAttribute('aria-pressed',String(draft.tags.includes(tags[i])))
  }
  const change=()=>{dirty=true;write('切换关卡或开始试玩时自动保存。');sync()}
  if(current.proposal)for(const [i,b] of [...$('sides').children].entries()){
    const side=i?'proposal':'original'
    b.setAttribute('aria-pressed',String(side===variant))
    b.onclick=()=>{if(dirty)save();variant=side;notes()}
  }
  for(const [i,b] of [...$('verdict').children].entries())b.onclick=()=>{draft.verdict=i;change()}
  for(const [i,b] of [...$('tags').children].entries())b.onclick=()=>{
    const t=tags[i]
    draft.tags=draft.tags.includes(t)?draft.tags.filter(x=>x!==t):draft.tags.concat(t)
    change()
  }
  $('memo').value=draft.memo
  $('memo').oninput=e=>{draft.memo=e.target.value;change()}
  $('save').onclick=save
  write(draft.at?'已载入本版备注。':'独立保存，不计入正式游戏。')
  sync()
}
function render(){
  const {name,id,image,order,category,original}=current
  $('identity').textContent=[id,category==='insect'?'昆虫王国':'史前动物',original.pixels+' 格'].join(' · ')
  $('animal').textContent='第 '+order+' 关 · '+name
  $('brief').textContent=swaps(current)
  $('sprite').src=$('large').src=image
  $('sprite').alt=$('large').alt=name
  nav();buttons();compare();notes()
}
$('art').onclick=()=>document.querySelector('dialog').showModal()
$('close').onclick=()=>document.querySelector('dialog').close()
$('export').onclick=()=>{if(dirty)save();ledger.export()}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
render()
