import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {readFrozenIndex, readLegacyIndex} from '../../v1510/content/index.mjs'

const data = file => JSON.parse(readFileSync(new URL('../../../'+file,import.meta.url)))
const old = new Map(readLegacyIndex().map(a=>[a.animalId,a]))
const {byAnimalId,islands} = data('campaign/v120-stage52-art/index.json')
const captions = data('wechat-minigame/art/stage52/captions.json')
export const pad = n => String(n).padStart(3,'0')
export const animals = readFrozenIndex().levels.map(a => {
  const legacy = old.get(a.animalId), art = byAnimalId[a.animalId]
  for (const key of ['id','levelId','category','categoryOrder','displayOrder','name']) assert.equal(art[key],a[key])
  const caption = legacy?.caption ?? captions[a.animalId]
  assert(caption?.trim())
  return {...a, caption, art, number:pad(legacy?.displayNumber ?? a.displayOrder)}
})
const names = {domestic:'家养',forest:'森林',grassland:'草原',ocean:'海洋',zoo:'动物园',prehistoric:'史前',insect:'昆虫'}
export const groups = Object.keys(names).map(id => {
  const rows = animals.filter(a=>a.category===id).sort((a,b)=>a.categoryOrder-b.categoryOrder)
  assert.equal(rows.length,30)
  return {id,tab:names[id],title:rows[0].categoryName,island:islands[id],rows}
})
export const groupOf = a => groups.find(g=>g.id===a.category)
export const kind = (a,n) => a.displayOrder<=n ? 'collection' : 'silhouette'
export const pathFor = (a,n) => a.art[kind(a,n)].path
export const byName = new Map(animals.map(a=>[a.name,a]))
assert.equal(byName.size,210)
export const find = (frame,t) => frame.labels.findLast(item=>item.t===t)
export const picture = (frame,path) => frame.pictures.findLast(item=>item.path===path)
export const cards = frame => frame.labels.flatMap((l,i)=>{
  if(byName.has(l.t)) return [l]
  const next=frame.labels[i+1]
  if(next && next.x===l.x && byName.has(l.t+next.t)) return [{t:l.t+next.t,x:l.x,y:(l.y+next.y)/2}]
  return []
})
export function expectLabels(frame,...texts) {
  for (const t of texts) assert.ok(find(frame,t),'Missing '+t+' — '+frame.labels.map(l=>l.t).join(' '))
}
export function checkHeader(frame,g,n,album) {
  const count = g.rows.filter(a=>a.displayOrder<=n).length
  expectLabels(frame, '返回', ...Object.values(names), g.title, n+' / 210',
    album ? '已捕捉 '+count+' / 30' : '已通过 '+count+' / 30 关')
  const tabs = groups.map(a=>find(frame,a.tab))
  assert(tabs.every((v,i)=>!i || (v.x>tabs[i-1].x && v.y===tabs[0].y)))
  return count
}
export function checkGrid(frame,g,n,album) {
  const shown=cards(frame)
  assert(shown.length>0, g.id+' has no visible animals')
  const columns=album?3:5
  const xs=[...new Set(shown.map(l=>Math.round(l.x)))].sort((a,b)=>a-b)
  assert.equal(xs.length,columns)
  const ys=[...new Set(shown.map(l=>l.y))].sort((a,b)=>a-b)
  for (const [i,label] of shown.entries()) {
    const a=byName.get(label.t)
    assert.equal(a.category,g.id)
    assert.equal(xs.indexOf(Math.round(label.x)),(a.categoryOrder-1)%columns)
    assert.equal(a.categoryOrder,byName.get(shown[0].t).categoryOrder+i)
    if (album) {
      expectLabels(frame,a.number)
      const img=picture(frame,pathFor(a,n))
      assert(img && img.w>20 && img.h>20 && Math.abs(img.x+img.w/2-label.x)<4 && img.y<label.y, a.id+' gallery art')
    } else {
      const stride=ys[1]-ys[0]
      const number=find(frame,String(a.displayOrder))
      assert(number && Math.abs(number.x-label.x)<3 && Math.abs(number.y-label.y)<stride*.5,a.id+' level number')
      const state=a.displayOrder<=n?'已通关':a.displayOrder===n+1?'可挑战':'未解锁'
      for (const t of [a.label,state]) {
        const nearest=frame.labels.filter(l=>l.t===t && Math.abs(l.x-label.x)<4 && l.y>label.y && l.y<label.y+stride)
        assert.equal(nearest.length,1,a.id+' '+t)
      }
    }
  }
  return shown
}
export function checkDetail(before,frame,a,n) {
  const path=pathFor(a,n), owned=a.displayOrder<=n
  expectLabels(frame,a.categoryName,a.number+' · '+a.name,owned?'已收集':'未收集','返回图鉴')
  const text=frame.labels.map(l=>l.t).join('')
  assert(text.includes(a.caption),a.name+' — missing '+a.caption)
  if(owned) assert(text.includes('对应关卡：'+pad(a.displayOrder)+' · '+a.name))
  else assert(text.includes('通关第 '+a.displayOrder+' 关即可收藏'),a.id+' unlock')
  const detail=picture(frame,path)
  assert(detail && detail.w>picture(before,path).w*1.2 && detail.h>picture(before,path).h*1.2,a.id+' detail enlargement')
  return {order:a.displayOrder,animalId:a.animalId,levelId:a.levelId,category:a.category,position:a.categoryOrder,
    number:a.number,name:a.name,kind:kind(a,n),path,sha256:a.art[kind(a,n)].sha256,
    cardWidth:Math.round(picture(before,path).w),detailWidth:Math.round(detail.w)}
}
