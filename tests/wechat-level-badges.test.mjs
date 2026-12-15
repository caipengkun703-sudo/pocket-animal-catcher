import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
import {badgeForEntry,badgeForScore,difficultyBadge} from '../game/level-badges.mjs'
import {readOfficialEntries} from '../scripts/v0300/stage2-content.mjs'
import {fingerprint} from '../packages/analysis/index.mjs'

const json=file=>JSON.parse(readFileSync(new URL('../samples/'+file,import.meta.url),'utf8'))
const rows=json('v1230/review/dashboard.json'),old=json('v1220/analysis/REPORT.json').records
const revised=rows.filter(x=>x.option)
test('difficulty labels use four display ranges without rounding half points or guessing a missing value',()=>{
 for(const [input,display] of [[0,'轻松'],[20,'轻松'],[20.5,'普通'],[30,'普通'],[30.5,'困难'],[40,'困难'],[40.5,'挑战'],[100,'挑战']]){
   assert.equal(badgeForScore(input).label,display)
 }
 for(const input of [undefined,NaN,null,'40',-1,100.5])assert.equal(badgeForScore(input),null)
 assert.equal(badgeForEntry({levelId:'Tutorial-00'}),null)
 assert.equal(badgeForEntry({levelId:rows[0].levelId,fingerprint:rows[1].fingerprint}),null)
 assert.equal(difficultyBadge('unknown'),null)
})
test('all 125 verified originals, 125 remasters and eight swaps resolve by content, not array position',async()=>{
 assert.deepEqual(revised.map(x=>x.order),[10,16,34,40,52,60,84,93])
 const buckets=[0,0,0,0],official=await readOfficialEntries()
 assert.equal(official.length,125)
 for(const row of rows){
   const {levelId,id,option}=row
   const formal=official.find(x=>x.levelId===levelId)
   const fp=await fingerprint(formal.level)
   assert.equal(badgeForEntry({levelId,sha256:fp}),badgeForScore(old.find(x=>x.levelId===levelId).old.V2))
   assert.equal(badgeForEntry(formal),difficultyBadge(levelId,'original'))
   const full=json('v1230/remaster-125-v2-candidate/levels/'+id+'.json')
   assert.equal(await fingerprint(full),row.fingerprint)
   assert.equal(badgeForEntry(row),badgeForScore(row.V2))
   assert.equal(badgeForEntry(row),difficultyBadge(levelId))
   if(option){
    assert.equal(await fingerprint(json('v1230/proposals/data/'+id+'.json')),option.fingerprint)
    assert.equal(difficultyBadge(levelId,'proposal'),badgeForScore(option.V2))
   }
   const current=badgeForEntry({levelId,fingerprint:(option||row).fingerprint})
   assert.equal(current,badgeForScore((option||row).V2))
   buckets[current.rank-1]++
 }
 assert.deepEqual(buckets,[20,31,49,25])
})
test('125 chapter cells keep numbering, state, location and hit eligibility in six viewports',async()=>{
 const {outputFiles}=await build({entryPoints:['wechat-minigame/src/view.ts'],platform:'neutral',format:'esm',bundle:true,write:false})
 const {GameView}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
 const cards=rows.map(x=>({levelId:x.levelId,animalId:x.animalId,name:x.name,categoryId:x.category,category:x.category,displayNumber:126-x.order,sortOrder:x.order,fingerprint:(x.option||x).fingerprint,unlocked:x.order<=62,completed:x.order<62,level:{order:x.internalOrder}}))
 for(const [width,height,top,bottom] of [[320,568,66,16],[360,640,70,18],[375,667,76,24],[390,844,91,34],[393,852,94,34],[430,932,95,34]]){
  const text=[]
  const c={beginPath(){},moveTo(){},lineTo(){},arcTo(){},closePath(){},fill(){},stroke(){},save(){},restore(){},translate(){},fillRect(){},createLinearGradient(){return {addColorStop(){}}},fillText(s,x,y){text.push({s,x,y,size:parseFloat(this.font.split(' ')[1])})}}
  const view=new GameView(c,()=>null),v={width,height,top,bottom,left:0,right:0}
  const state={screen:'levels',cards,selectedId:cards[61].levelId}
  view.draw(state,v,0)
  for(const cat of new Set(rows.map(r=>r.category))){
    text.length=0;view.chooseChapter(cat);view.draw(state,v,10)
    const group=cards.filter(c=>c.categoryId===cat)
    assert.deepEqual(view.regions.filter(r=>r.action.type==='start').map(r=>r.action.levelId),group.filter(c=>c.unlocked).map(c=>c.levelId))
    for(const card of group){
     const idx=text.findIndex(t=>t.s===String(card.sortOrder))
     assert(idx>=0)
     const [num,badge,status]=text.slice(idx,idx+3)
     assert.equal(badge.s,badgeForEntry(card).label)
     assert.equal(status.s,card.completed?'已通关':card.unlocked?'可挑战':'未解锁')
     assert.equal(num.x,badge.x);assert.equal(num.x,status.x)
     assert(num.y+num.size/2<badge.y-badge.size/2)
     assert(badge.y+badge.size/2<status.y-status.size/2)
     const insetY=top+Math.max(0,(height-top-bottom-815*Math.min(width/360,(height-top-bottom)/550,1.55))/2)
     assert.equal(view.hit(badge.x,badge.y+insetY)?.levelId,card.unlocked?card.levelId:undefined)
    }
  }
  view.locateCurrent();view.draw(state,v,20)
  assert(view.regions.some(r=>r.action.levelId===cards[61].levelId))
 }
})
