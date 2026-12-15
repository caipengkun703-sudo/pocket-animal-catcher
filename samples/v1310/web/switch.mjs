import {notesFor,tags,verdicts} from './notes.mjs'
const params=new URLSearchParams(location.search)
const target=samples.find(s=>s.id===params.get('id')||s.order===Number(params.get('order')))
const initial=samples.indexOf(samples.find(s=>s.id===target?.id&&s.variant===params.get('v'))||target||samples[0])
let pair=samples[initial]
const category=pair.category==='insect'?'昆虫王国':'史前动物'
const ledger=notesFor(samples)
let saved=ledger.get(pair),draft={...saved},changed=false,tip=saved.at?'已载入本版备注。':'仅在本机记录。'
const chart=()=> 'index.html?id='+pair.id+'&v='+pair.variant+ledger.fragment()
const other=samples.find(s=>s.id===pair.id&&s.variant!==pair.variant)
const otherPage=()=>other?'play.html?id='+other.id+'&v='+other.variant+ledger.fragment():''
function save(){
  const ok=ledger.save(pair,draft)
  saved=ledger.get(pair);changed=false
  tip=ok?'已保存到本机。':'本机存储受限，请在目录导出备注。'
  $('#chart').href=chart()
  if(other)$('#switch').href=otherPage()
  if($('#saved'))$('#saved').textContent=tip
}
function updateVersion(){
  const a=$('#switch')
  a.hidden=!other
  if(other){
    a.href=otherPage()
    a.textContent='换'+other.tag
    a.title='从头试玩'+other.tag
    a.onclick=e=>{e.preventDefault();if(changed)save();location.href=otherPage()}
  }
  $('#tier').dataset.label=pair.tag
}
function exit(){if(changed)save();location.href=chart()}
$('#next').onclick=exit
$('#chart').onclick=e=>{e.preventDefault();exit()}
