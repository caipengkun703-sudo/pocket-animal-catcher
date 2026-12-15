// Standalone package entry point, bundled with esbuild. Reads but never writes the freeze.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {hash,parse,validate,manifest,key,digest} from './validation.mjs'
const root=dirname(fileURLToPath(import.meta.url))
const entries=manifest(readFileSync(join(root,'SHA256SUMS.txt')))
const get=file=>{
 assert(entries.has(file),file)
 const b=readFileSync(join(root,file))
 assert.equal(hash(b),entries.get(file),file)
 return b
}
for(const file of entries.keys())get(file)
const result=await validate(get)
const freeze=parse(get('reports/freeze.json'))
const index=parse(get('reports/final-175.json'))
assert.equal(freeze.baseline,key)
assert.equal(freeze.finalIndexSha256,hash(get('reports/final-175.json')))
assert.deepEqual(freeze.labels,result.labels)
assert.deepEqual(freeze.categories,result.categories)
assert.deepEqual(freeze.proofReplay,result.summary)
assert.deepEqual(freeze.referenceChecks,result.counts)
assert.equal(freeze.identitySha256,digest(index.levels.map(x=>[x.displayOrder,x.id,x.animalId,x.levelId,x.name,x.category])))
assert.deepEqual(parse(get('reports/queues-175.json')),result.queues)
assert.deepEqual(parse(get('reports/protocol-175.json')),result.checks)
assert.deepEqual(parse(get('reports/replay-175.json')).records,result.records)
console.log(key,'SHA-256 OK',entries.size,'files')
console.log('Protocol, six colors and legal binds OK. Five-slot wins',result.summary.wins,'steps',result.summary.steps,'frames',result.summary.frames,'double picks',result.summary.doublePicks,'remaining',result.summary.remaining)
console.log('Verified stored expansion trials',result.counts.archivedGamesVerified,'new trials',result.counts.newStrategyGames)
console.log('Levels per band',result.labels)
