import {out,fs,audit,errors,launch,open,ready,go,json,assert} from './common.mjs'
const browser=await launch(),shots=out+'/screens/'
fs.mkdirSync(shots,{recursive:true})
const snap=(page,name)=>page.screenshot({path:shots+name+'.png',animations:'disabled'})
const evidence={version:browser.version(),timestamp:new Date().toISOString(),offline:true,sizes:[],screen:[],scenarios:[],errors}
const rows=g=>audit.animals.filter(a=>a.category===g).sort((a,b)=>a.categoryOrder-b.categoryOrder)
const groups=audit.scenes.map(g=>g.id)
const button=(p,selector)=>p.evaluate(sel=>document.querySelector(sel).click(),selector)
const status=async p=>p.evaluate(()=>{
  const q=s=>document.querySelector(s),list=q('#cards')
  const test=[...list.children]
  return {ids:test.map(c=>c.dataset.id),shown:test.filter(c=>c.classList.contains('owned')).length,group:q('#group').textContent,
    count:q('#progress').textContent,total:q('#total').textContent,cols:getComputedStyle(list).gridTemplateColumns.split(' ').length,
    active:q('[aria-pressed=true]').dataset.group,scroll:list.scrollHeight>list.clientHeight,
    bad:test.filter(c=>c.scrollWidth>c.clientWidth+1||c.querySelector('.identity').scrollHeight>c.offsetHeight*.4).map(x=>x.innerText),
    urls:test.map(c=>c.querySelector('img').dataset.url),
    leak:/样例|待制作|待验收|待人工验收|占位|调试|RC2|Stage4/.test(document.body.innerText)}
})
async function expect(p,g,n,total){
  const s=await status(p),data=rows(g)
  assert.equal(s.cols,3)
  assert.equal(s.group,data[0].categoryName)
  assert.equal(s.count,'已捕捉 '+n+' / 30')
  assert.equal(s.total,total+' / 210')
  assert.equal(s.shown,n)
  assert.equal(s.active,g)
  assert.deepEqual(s.ids,data.map(x=>x.animalId))
  assert.deepEqual(s.bad,[])
  assert.ok(s.scroll&&!s.leak)
  if(n===0||n===30)assert.ok(s.urls.every((u,i)=>u.split('/').pop()===data[i].id+(n?'-card-hd.webp':'-card-shadow.webp')))
}
const more=async(p,n)=>{await p.evaluate(n=>{const list=document.querySelector('#cards');list.scrollTop=list.scrollHeight*n},n);await ready(p)}
try{
  const p=await open(browser)
  const first=await ready(p)
  assert.ok(first.loaded<31)
  for(const g of groups){
    await go(p,g)
    await expect(p,g,30,210)
    await snap(p,g)
    await more(p,1)
    assert.ok(await p.locator('.card:last-child img').evaluate(x=>x.naturalWidth===208))
    await snap(p,g+'-bottom')
    await button(p,'.card:last-child')
    await ready(p)
    assert.equal(await p.locator('#title').textContent(),rows(g).at(-1).name)
    assert.ok((await p.locator('.portrait img').getAttribute('src')).endsWith(rows(g).at(-1).id+'-hd.webp'))
    await snap(p,g+'-detail')
    await p.keyboard.press('Escape')
    assert.ok(await p.locator('#cards').evaluate(x=>x.scrollTop>0))
    await button(p,'#islands');await ready(p)
    assert.ok((await p.locator('.island').getAttribute('src')).includes(g))
    await snap(p,g+'-island')
    await button(p,'.close')
    // A tall capture of the actual grid at the original column width, one group at a time.
    const height=await p.evaluate(()=>{
      const l=document.querySelector('#cards')
      l.scrollTop=0
      const css=getComputedStyle(document.querySelector('#atlas'))
      const gap=css.gap,pad=css.paddingTop
      const top=l.getBoundingClientRect().top
      const h=Math.ceil(top+l.scrollHeight+parseFloat(css.paddingBottom)+2)
      const device=document.querySelector('#device')
      device.style.height=h+'px'
      document.querySelector('main').style.height=h+'px'
      document.querySelector('#atlas').style.gap=gap
      document.querySelector('#atlas').style.paddingTop=pad
      document.querySelector('.summary img').style.height='98px'
      return h
    })
    await ready(p)
    assert.equal(await p.locator('.card img[src]').count(),30)
    assert.ok(await p.locator('.card:last-child').evaluate(x=>x.getBoundingClientRect().bottom<=document.querySelector('#cards').getBoundingClientRect().bottom))
    await p.screenshot({path:shots+g+'-30.png',fullPage:true})
    await p.evaluate(()=>{for(const s of ['#device','main','#atlas','.summary img'])document.querySelector(s).removeAttribute('style')})
    await ready(p)
    evidence.screen.push({g,height,visible:30,last:rows(g).at(-1).animalId})
  }
  await button(p,'#islands')
  for(const g of groups){
    await button(p,'[data-turn="1"]')
    await ready(p)
    assert.equal(await p.locator('#title').textContent(),audit.scenes.find(a=>a.id===g).name)
  }
  await button(p,'[data-turn="-1"]')
  await button(p,'.enter')
  await expect(p,'prehistoric',30,210)
  for(const [width,height] of [[320,568],[360,640],[375,667],[390,844],[393,852],[430,932],[844,390]]){
    await p.setViewportSize({width,height})
    for(const g of groups){await go(p,g);await expect(p,g,30,210)}
    evidence.sizes.push({width,height,groups:7})
  }
  await p.close()
  const host=await open(browser,'review.html',1160,862)
  await host.waitForFunction(()=>document.querySelector('output').textContent==='64 / 210')
  const view=host.frames()[1]
  const modes=await host.evaluate(()=>GalleryFixtures.map(({id,count,counts})=>({id,count,counts})))
  assert.equal(modes.length,9)
  for(const m of modes){
    await host.locator('[data-key="'+m.id+'"]').click()
    await host.waitForFunction(n=>document.querySelector('output').textContent===n+' / 210',m.count)
    for(const g of groups){
      await go(view,g);await expect(view,g,m.counts[g],m.count)
      if(m.id==='empty'){
        for(const k of [.25,.5,.75,1])await more(view,k)
        await button(view,'.card:last-child')
        await ready(view)
        assert.ok((await view.locator('.portrait img').getAttribute('src')).endsWith(rows(g).at(-1).id+'-shadow.webp'))
        if(g==='insect')await snap(host,'locked')
        await button(view,'.back')
        await button(view,'#islands');await ready(view)
        assert.equal(await view.locator('.actor').count(),0)
        await button(view,'.close')
      }
      if(m.id==='partial'&&g==='forest')await snap(host,'review')
    }
    evidence.scenarios.push({id:m.id,displayed:m.count,groups:7})
  }
  await host.setViewportSize({width:375,height:667})
  await host.selectOption('select','empty')
  await host.waitForFunction(()=>document.querySelector('output').innerText==='0 / 210')
  await ready(view)
  await expect(view,'insect',0,0)
  await snap(host,'mobile-locked')
  assert.deepEqual(errors,[])
  console.log(evidence.sizes.length,'viewports x 7;',modes.length,'fixtures x 7; photos',fs.readdirSync(shots).length)
  evidence.passed=true
}finally{json('browser',evidence);await browser.close()}
