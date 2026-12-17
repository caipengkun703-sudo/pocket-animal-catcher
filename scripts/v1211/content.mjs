// Only the V1.2.1 WeChat candidate uses this overlay. Never mutate the frozen input.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {assertLevel} from '../../packages/visible-bonds/protocol.mjs'
import {assertPublicationBonds} from '../../packages/visible-bonds/authoring.mjs'
import {replayPath} from '../../packages/analysis/index.mjs'
import {badgeForScore} from '../../game/level-badges.mjs'
import {digest} from '../v1510/content/index.mjs'

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'))
const source=path=>read('../../campaign/v121-chick/'+path+'.json')
function selected(id,key,hash) {
  const level=assertLevel(source(id+'/level'))
  const {path}=source(id+'/proof')
  const art=source(id+'/art')
  assert.equal(digest(level),hash)
  assert.equal(art.key,key)
  assert.deepEqual(art.palette,level.palette)
  assert.deepEqual(art.rows.flatMap(row=>[...row].map(c=>c==='.'?-1:Number(c))),level.board.cells)
  assertPublicationBonds(level)
  const {frames}=replayPath(level,path)
  assert.equal(frames.at(-1).remainingPixels,0)
  assert.equal(path.length,level.queue.flat().length)
  if (id==='trial') {
    const live=read('../../wechat-minigame/content/Tutorial-00.json')
    const {id:runtimeId,name,order,emoji}=live
    assert.equal(runtimeId,'Tutorial-00')
    assert.deepEqual(live,{...level,id:runtimeId,name,order,emoji})
    assert.equal(path[0],0)
    assert.equal(level.queue[0][0].c,2)
    assert.equal(frames[0].remainingPixels-frames[1].remainingPixels,level.queue[0][0].n)
  }
  return level
}
export function withChick(content) {
  const [prev,...others]=content.entries
  assert.equal(prev.fingerprint,'dcce6db623fede9f0779c58688b5cc772f6f58302b0488bd53663034fdd35cb3')
  assert.deepEqual([prev.version,prev.sortOrder,prev.animalId],[3,1,'animal-domestic-001'])
  selected('trial','A0','d8e44ecaae4a2c2b8d6ce2b0f90cfdb3295927569f4b033f39d3161200737ca3')
  const level=selected('R001','B1','02a9a680617bc25be90f0c28939a543cce4a1809d405759ec55460d57174886d')
  assert.equal(level.id,prev.levelId)
  assert.deepEqual(level.rules,prev.level.rules)
  assert(level.queue.flat().every(ball=>ball.n<=8 && ball.bond===undefined))
  const rating=read('b1-rating.json')
  const fingerprint=digest(level), V2=rating.v2.value
  assert.equal(fingerprint,rating.fingerprint)
  const {label}=badgeForScore(V2)
  assert.equal(label,'轻松')
  return {...content,entries:[{...prev,version:4,fingerprint,level,V2,label},...others]}
}
