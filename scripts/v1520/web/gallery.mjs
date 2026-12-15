import assert from 'node:assert/strict'
import {animals,groups,groupOf,pad,byName,find,picture,pathFor,cards,checkHeader,checkGrid,checkDetail,expectLabels} from './catalog.mjs'

export async function inspectLevels(d,n) {
  const counts={}
  await d.click('关卡选择')
  const current=animals[Math.min(n,209)]
  const verifyCurrent=async()=>{
    const f=await d.frame(), level=find(f,String(current.displayOrder))
    checkHeader(f,groupOf(current),n,false)
    assert(level && level.y>find(f,'昆虫').y && level.y<find(f,'定位当前关').y)
    expectLabels(f,n===210?'已通关':'可挑战')
  }
  await verifyCurrent()
  if(n===0){
    await d.click('14')
    expectLabels(await d.frame(),'定位当前关')
    assert(!(await d.save()).economy.activeSessionId)
  }
  await d.click('昆虫')
  for (const g of groups) {
    await d.click(g.tab)
    await d.page.waitForFunction(path=>probe.pictures.some(p=>p.path===path),g.island.path.replace('/islands/','/scenes/'),{timeout:4000})
    const first=await d.frame()
    counts[g.id]=checkHeader(first,g,n,false)
    const top=checkGrid(first,g,n,false)
    if((n===0&&g.id==='domestic') || (n===125&&g.id==='prehistoric') || (n===210&&g.id==='insect')) {
      await d.snap('levels-'+pad(n)+'-'+g.id)
    }
    await d.swipe(318)
    const bottom=await d.frame()
    checkHeader(bottom,g,n,false)
    const end=checkGrid(bottom,g,n,false)
    assert.deepEqual([...new Set([...top,...end].map(l=>l.t))],g.rows.map(a=>a.name))
    if((n===125&&g.id==='zoo') || (n===175&&g.id==='domestic') || (n===209&&g.id==='insect')) {
      await d.snap('levels-'+pad(n)+'-'+g.id+'-end')
    }
  }
  await d.click('定位当前关')
  await verifyCurrent()
  await d.click('返回')
  return counts
}

export async function detail(d,before,a,n,shot) {
  const img=picture(before,pathFor(a,n))
  await d.page.mouse.click(img.x+img.w/2,img.y+img.h/2)
  const frame=await d.frame()
  const row=checkDetail(before,frame,a,n)
  if(shot) await d.snap(shot)
  await d.click('返回图鉴')
  const restored=await d.frame()
  assert(!find(restored,'返回图鉴'))
  assert.deepEqual(cards(restored),cards(before),a.id+' changed scroll position')
  assert.deepEqual(picture(restored,pathFor(a,n)),img)
  return row
}

export async function inspectAlbum(d,n,rows) {
  const counts={}, sweep=n===0||n===210
  await d.click('我的动物')
  for(const g of groups) {
    await d.click(g.tab)
    const observed=new Set()
    for(let i=0;i<5;i++) {
      const f=await d.settleGallery(n)
      counts[g.id]=checkHeader(f,g,n,true)
      const labels=checkGrid(f,g,n,true)
      const last=labels.at(-1).t===g.rows.at(-1).name
      const shots={
        0:['domestic','prehistoric'],1:['domestic'],100:['forest'],125:['zoo','prehistoric'],
        175:['insect'],209:['insect'],210:['domestic','forest','grassland','ocean','zoo','prehistoric','insect']
      }
      if(i===0&&shots[n]?.includes(g.id))await d.snap('album-'+pad(n)+'-'+g.id)
      for(const l of labels) {
        const a=byName.get(l.t)
        const img=picture(f,pathFor(a,n))
        if(observed.has(a.name) || img.y<find(f,'昆虫').y+24 || l.y>832) continue
        if(sweep || [n,n+1].includes(a.displayOrder)) {
          const show=sweep ? [1,125,126,175,176,210].includes(a.displayOrder) : a.displayOrder===n+1
          const row=await detail(d,f,a,n,show?'detail-'+pad(n)+'-'+pad(a.displayOrder):null)
          if(sweep) rows.push(row)
        }
        observed.add(a.name)
      }
      if(last && observed.size===30) {
        if((n===125&&g.id==='zoo') || (n===175&&g.id==='domestic') || (n>=209&&g.id==='insect')) {
          await d.snap('album-'+pad(n)+'-'+g.id+'-end')
        }
        break
      }
      await d.swipe(329)
    }
    assert.deepEqual([...observed],g.rows.map(a=>a.name),g.id+' gallery completeness')
  }
  await d.click('返回')
  return counts
}
