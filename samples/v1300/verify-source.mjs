import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {dirname,resolve,relative,isAbsolute} from 'node:path'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {replayPath,fingerprint} from '../../packages/analysis/index.mjs'
import {verifyProof} from '../../packages/operations/model.mjs'
import {badgeForScore} from '../../game/level-badges.mjs'
const where=dirname(fileURLToPath(import.meta.url))
const read=f=>{const p=resolve(where,f),part=relative(where,p);assert(part&&!part.startsWith('..')&&!isAbsolute(part));return readFileSync(p)}
const sha=b=>createHash('sha256').update(b).digest('hex')
const listed=new Map()
for(const line of read('SHA256SUMS.txt').toString().trim().split(/\r?\n/)){
 const filename=line.slice(66),expected=line.slice(0,64)
 assert(!listed.has(filename));assert.equal(sha(read(filename)),expected,filename)
 listed.set(filename,expected)
}
const rows=JSON.parse(read('reports/candidate-175.json')).levels
assert.equal(rows.length,175)
for(const key of ['id','name','animalId','levelId','fingerprint'])assert.equal(new Set(rows.map(x=>x[key])).size,175)
let steps=0,pairs=0
for(const [i,x] of rows.entries()){
 assert.equal(i+1,x.displayOrder)
 for(const d of [x.data,x.stats,x.proof,...Object.values(x.art)])assert.equal(listed.get(d.file),d.sha256,d.file)
 const level=JSON.parse(read(x.data.file)),proof=JSON.parse(read(x.proof.file))
 assert.equal(level.id,x.levelId)
 assert.equal(await fingerprint(level),x.fingerprint)
 assert.equal(proof.fingerprint,x.fingerprint)
 assert.equal(proof.capacity,5);assert(!proof.usesTools&&!proof.ad&&!proof.rescue)
 assert.equal(badgeForScore(x.V2).label,x.label)
 assert(await verifyProof({level,proof}))
 const {frames}=replayPath(level,proof.path)
 assert.equal(frames.at(-1).status,'win');assert.equal(frames.at(-1).remainingPixels,0)
 assert.equal(proof.path.length,x.steps)
 assert(frames.every(f=>f.pressure.allocationOccupancy<=5))
 assert.equal(frames.filter(f=>f.selected.length===2).length,x.doublePicks)
 steps+=x.steps;pairs+=x.doublePicks
}
console.log('SHA-256 OK',listed.size,'files. Five-slot wins',rows.length,'steps',steps,'paired picks',pairs)
