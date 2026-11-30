// Verify the version-1 player gateway without any login or the administrative API.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {canonical} from '../../packages/analysis/index.mjs'
const root=new URL('../../',import.meta.url)
const fixture=JSON.parse(await readFile(new URL('public/expert100-v2/release.json',root),'utf8')).payload
const origin=new URL(process.env.PLAYER_ORIGIN || 'http://127.0.0.1:8081').origin
const api=origin+'/api/public'
const hex=bytes=>createHash('sha256').update(bytes).digest('hex')
async function get(url){const r=await fetch(url);assert.equal(r.status,200,url);return (await r.json()).data}
const pointer=await get(api+'/current')
const url=api+'/releases/1'
const snapshot=await get(url)
assert.equal(hex(canonical(snapshot.manifest)),snapshot.sha256)
assert.equal(snapshot.manifest.levels.length,100)
assert.equal(snapshot.manifest.animals.length,100)
assert.deepEqual(Object.keys(snapshot.manifest).sort(),['animals','assets','categories','levels','releaseId'].sort())
const levels=new Map(fixture.entries.map(e=>[e.levelId,e]))
const jobs=[...snapshot.manifest.levels.map(e=>async()=>{
  const result=await get(url+'/levels/'+encodeURIComponent(e.levelId)+'/'+e.version)
  assert.deepEqual(Object.keys(result).sort(),['level','levelId','sha256','version'])
  assert.equal(result.sha256,e.sha256)
  assert.equal(hex(canonical(result.level)),e.sha256)
  const {referenceSolution,...expected}=levels.get(e.levelId).level
  assert.deepEqual(result.level,expected)
}),...snapshot.manifest.assets.map(e=>async()=>{
  const response=await fetch(url+'/assets/'+e.sha256)
  assert.equal(response.status,200)
  assert.match(response.headers.get('content-type'),/^image\/png/)
  const body=Buffer.from(await response.arrayBuffer())
  assert.equal(body.length,e.bytes);assert.equal(hex(body),e.sha256)
})]
let cursor=0
await Promise.all(Array.from({length:8},async()=>{while(cursor<jobs.length){const job=jobs[cursor++];await job()}}))
const privatePaths=['/api/admin/workspace','/api/auth/me','/api/content/openapi.json','/api/openapi.json','/expert100-v2/release.json','/public/expert100-v2/release.json','/editor/','/play/expert100-v2/release.json']
const blocked={}
for(const path of privatePaths){const r=await fetch(origin+path);assert.equal(r.status,404,path);blocked[path]=r.status}
const missing=await fetch(url+'/levels/level-01/1');assert.equal(missing.status,404)
console.log(JSON.stringify({origin,current:pointer.releaseId,verifiedRelease:snapshot.releaseId,manifestSHA256:snapshot.sha256,levels:100,uniqueAnimalIds:new Set(snapshot.manifest.animals.map(a=>a.animalId)).size,assets:snapshot.manifest.assets.length,historicalLevelNotPublished:missing.status,blocked},null,2))
