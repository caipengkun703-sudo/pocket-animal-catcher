import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {animals,groupOf,pad,expectLabels,pathFor} from './catalog.mjs'
import {inspectAlbum,inspectLevels} from './gallery.mjs'

function playersMatch({player},n) {
  assert.equal(Object.keys(player.completed).length,n)
  assert.equal(Object.keys(player.unlocked).length,n)
  for(const {animalId,levelId} of animals.slice(0,n)) {
    assert.equal(player.unlocked[animalId].levelId,levelId)
    assert.equal(player.completed[levelId].animalId,animalId)
  }
}

export async function progress(d,report,rows) {
  await d.open({viewport:{width:1220,height:882}})
  await d.snap('01-desktop')
  for(const n of [0,1,100,125,175,209,210]) {
    await d.open()
    if(n===0){
      await d.snap('01-entry')
      await d.click('新玩家')
    }else if(n===125){
      await d.click('旧档 125')
      await d.home(n)
      const old=await d.save(true)
      playersMatch(old,125)
      assert.deepEqual((await d.save()).player,old.player)
      await d.open()
      await d.click('继续试玩')
      assert.deepEqual(await d.save(true),old)
      assert.deepEqual((await d.save()).player,old.player)
      report.old125={completed:125,unchangedAfterRestart:true}
    }else{
      if([100,175,209].includes(n)){
        await d.direct(animals[n])
        await d.open()
      }
      await d.click('继续试玩')
    }
    await d.home(n)
    const save=await d.save()
    playersMatch(save,n)
    expectLabels(await d.frame(),'赤狐','我的动物','关卡选择')
    await d.snap('home-'+pad(n))
    if(n>0){
      const latest=animals[n-1], island=groupOf(latest).island.path
      await d.click('‹')
      await d.waitFor(latest.name)
      await d.page.waitForFunction(p=>probe.pictures.some(i=>i.path===p),island,{timeout:4200})
      await d.wait(()=>!!probe.actor)
      if(n>=100) assert.equal(await d.page.evaluate(()=>probe.actor),pathFor(latest,n))
      await d.snap('featured-'+pad(n))
    }
    const levels=await inspectLevels(d,n)
    const album=await inspectAlbum(d,n,rows)
    assert.deepEqual(album,levels)
    assert.equal(Object.values(album).reduce((a,b)=>a+b),n)
    assert.deepEqual((await d.save()).player,save.player)
    if(n===125){
      await d.click('开始捕捉')
      await d.waitFor('第 126 关 · 三角龙')
      await d.page.waitForTimeout(680)
      await d.snap('play-126')
      assert.equal((await d.save()).economy.sessions[(await d.save()).economy.activeSessionId].levelId,animals[125].levelId)
    }
    if(n===0){
      await d.click('开始捕捉')
      await d.waitFor('跳过试玩')
      await d.page.waitForTimeout(680)
      await d.click('跳过试玩')
      await d.waitFor('第 1 关 · 小鸡')
      await d.play(animals[0],'first')
    }
    if(n===1) await d.play(animals[0],'replay')
    if(n===209) await d.play(animals[209],'210')
    report.states.push({n,levels,album,shownLevels:210,shownCards:210,initialAnimal:'赤狐',lastAnimal:animals[n-1]?.name})
    console.log('PASS',n,'/ 210',rows.length,'full matrix detail checks')
  }
}

// This is an artwork check with stepped animation time. It is separate from
// the real-time performance and safe-area tests.
export async function homeSweep(d,report) {
  const {brands}=JSON.parse(readFileSync(new URL('../../../wechat-minigame/art/rc2/visuals.json',import.meta.url)))
  const fox=animals.find(a=>a.animalId==='animal-forest-001')
  const ordered=[fox,...animals.toReversed().filter(a=>a!==fox)]
  const observed=[]
  await d.open({clock:true})
  await d.page.evaluate(()=>probe.press('继续试玩'))
  for(const a of ordered) {
    const expected=brands[a.animalId]?.image ?? pathFor(a,210)
    const island=groupOf(a).island.path
    const match=await d.page.evaluate(async ({name,first,expected,island})=>{
      if(!first) probe.press('‹')
      for(let attempt=0;attempt<125;attempt++){
        for(let i=0;i<5;i++) probe.tick(92)
        if(probe.actor===expected && probe.at(name) && probe.pictures.some(img=>img.path===island)) {
          return {actor:probe.actor,island,name}
        }
        await new Promise(resolve=>setTimeout(resolve,3))
      }
      throw Error('Home mismatch '+name+' expected '+expected+' got '+probe.actor)
    },{name:a.name,first:a===fox,expected,island})
    observed.push({...match,animalId:a.animalId})
    if([126,176,210].includes(a.displayOrder)) await d.snap('island-'+pad(a.displayOrder))
  }
  await d.page.evaluate(()=>probe.press('‹'))
  expectLabels(await d.frame(),fox.name,'已捕捉 210 / 210')
  assert.equal(new Set(observed.map(item=>item.island)).size,7)
  report.home=observed
  console.log('PASS',observed.length,'home portraits')
}
