import {out,fs,audit,errors,launch,open,ready,go,json,assert} from './common.mjs'
const b=await launch()
try{
  const p=await open(b)
  for(const g of audit.scenes){await go(p,g.id);assert.equal(await p.locator('.owned').count(),30)}
  assert.equal(await p.locator('#total').textContent(),'210 / 210')
  await p.close()
  const q=await open(b,'review.html',1120,830)
  await q.waitForFunction(()=>document.querySelector('output').textContent==='64 / 210')
  await q.locator('[data-key="old125"]').click()
  await q.waitForFunction(()=>document.querySelector('output').textContent==='125 / 210')
  const view=q.frames()[1]
  await go(view,'prehistoric')
  assert.equal(await view.locator('.locked').count(),30)
  await view.locator('#islands').click()
  await ready(view)
  assert.equal(await view.locator('#title').textContent(),'史前世界')
  await q.close()
  const s=await open(b,'screens.html')
  assert.equal(await s.locator('img').count(),31)
  await s.close()
  const a=await open(b,'quality.html')
  await ready(a)
  assert.equal(await a.locator('#item option').count(),217)
  assert.deepEqual(errors,[])
  console.log('Offline entry points passed')
}finally{await b.close()}
