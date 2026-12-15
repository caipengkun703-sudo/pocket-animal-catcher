import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {prepareArt52} from './art/prepare.mjs'

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8')
export async function withGallery(source){
  const captions=JSON.parse(read('../../wechat-minigame/art/stage52/captions.json'))
  const {entries,images,islands}=await prepareArt52(source.entries)
  assert.equal(entries.length,210)
  assert.equal(images.size,422)
  const wanted=new Set(Object.values(islands))
  assert.equal(islands.prehistoric,'gallery06/prehistoric-island.webp')
  assert.equal(islands.insect,'gallery07/insect-island.webp')
  for(const row of entries){
    assert(!row.caption!==!captions[row.animalId],row.animalId)
    row.caption ||= captions[row.animalId]
    wanted.add(row.collection)
    wanted.add(row.silhouette)
  }
  assert.equal(wanted.size,422)
  for(const path of wanted)assert(images.has(path+'.bin'),path)
  return {entries,images}
}

// Keep a second, independent capability boundary around the entire local entry.
export function reviewBoundary(stage53=false){
  const host=read('review-host.js')
  return stage53?host.replace('pocket.animals.52.r1:', 'pocket.animals.53.r1:'):host
}
export function isolate(code,stage53=false){
  assert(!/(?:globalThis|GameGlobal|window)\s*(?:\.wx|\[\s*['"]wx)|adunit-[a-f\d]{16}|XMLHttpRequest|\bfetch\s*\(|\bWebSocket\b/.test(code))
  return ';(function(wx){\n'+code+'\n})(('+reviewBoundary(stage53)+')(wx));\n'
}
