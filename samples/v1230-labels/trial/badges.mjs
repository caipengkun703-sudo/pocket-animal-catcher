import {difficultyBadge} from '../../../game/level-badges.mjs'

// The repository keeps the previous trial intact. Delivery puts its media next to play.html.
if(location.pathname.endsWith('/samples/v1230-labels/play.html')){
  for(const row of samples){
    row.image='../v1230/'+row.image
    row.shadow='../v1230/'+row.shadow
  }
}
function visibleBadge(row){
  const alternative=mode==='candidate'&&row.new
  return difficultyBadge(row.old.level.id,alternative?'proposal':'current')
}
function optionTitle(row){
  if(blind)return '第 '+row.order+' 关'
  return row.order+(row.new?'★':'')+' · '+visibleBadge(row).label+' · '+row.name
}
function tint(el,badge){
  el.style.setProperty('--badge-fg',badge.ink)
  el.style.setProperty('--badge-bg',badge.fill)
  el.style.setProperty('--badge-line',badge.edge)
  el.dataset.difficulty=String(badge.rank)
}
function decorateSelection(el,row){
  if(blind){
    delete el.dataset.difficulty
    return
  }
  tint(el,visibleBadge(row))
}
function decorateTile(button,row){
  if(blind)return
  const badge=visibleBadge(row)
  let tag=button.querySelector('em')
  if(!tag){
    tag=document.createElement('em')
    button.querySelector('span').appendChild(tag)
  }
  if(tag.dataset.difficulty===String(badge.rank))return
  tint(tag,badge)
  tag.textContent=badge.label
}
