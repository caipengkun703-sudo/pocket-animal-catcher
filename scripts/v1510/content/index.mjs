// Build-time adapter only. Gameplay imports packed stages, never proofs or the audit index.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {canonical} from '../../../packages/analysis/index.mjs'
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs'
import {assertPublicationBonds} from '../../../packages/visible-bonds/authoring.mjs'
import {verifyProof} from '../../../packages/operations/model.mjs'
import {badgeForScore} from '../../../game/level-badges.mjs'

const campaign=new URL('../../../campaign/v120-stage51/',import.meta.url)
export const indexHash='b877b9cfea21f4113c36838c2c95f9a10c9475e2971abd1c8da1ceb4328b44b3'
export const legacyHash='af5d4b32a88f0300cbf779cb3ef9372a16a6387378e5567e1162929cb7502e47'
export const digest=value=>createHash('sha256').update(canonical(value)).digest('hex')

function checked(file,expected){
  const raw=readFileSync(new URL(file,campaign))
  const bytes=file.endsWith('.gz')?gunzipSync(raw):raw
  assert.equal(createHash('sha256').update(bytes).digest('hex'),expected,file+' snapshot differs')
  return JSON.parse(bytes)
}
export const readLegacyIndex=()=>checked('legacy.json',legacyHash)
export const readFrozenIndex=()=>checked('index.json',indexHash)
export const readStage51Proof=row=>checked('proofs/'+row.id+'.json.gz',row.proof.sha256)
export const readStage51Level=row=>checked('levels/'+row.id+'.json',row.data.sha256)

function validateOriginal(entries,legacy){
  assert.equal(entries.length,legacy.length)
  for(const [i,old] of entries.entries()){
    const {level,...meta}=old
    assert.deepEqual({...meta,sortOrder:i+1},legacy[i])
    assert.equal(digest(level),old.fingerprint)
  }
}

export async function prepareStage51Content(original){
  const legacy=readLegacyIndex()
  if(original)validateOriginal(original.entries,legacy)
  const frozen=readFrozenIndex()
  assert.equal(frozen.baseline,'animal-catcher-210-v1.2.0-final')
  assert.equal(frozen.status,'frozen')
  assert.equal(frozen.levels.length,210)
  const entries=[]
  for(const row of frozen.levels){
    const prior=legacy[entries.length]
    const {levelId,animalId,displayOrder,categoryOrder,category:categoryId,categoryName:category,name,fingerprint,V2,label}=row
    assert.equal(entries.length+1,displayOrder)
    if(prior){
      assert.deepEqual([prior.levelId,prior.animalId,prior.version,prior.categoryId,prior.name],
        [levelId,animalId,row.levelVersion,categoryId,name])
      assert.notEqual(prior.fingerprint,fingerprint)
    }else assert.equal(row.levelVersion,null)
    const level=assertLevel(readStage51Level(row))
    assert.equal(level.id,levelId)
    assert.equal(level.order,row.internalOrder)
    assert.equal(level.referenceSolution,undefined)
    assert.equal(digest(level),fingerprint)
    assertPublicationBonds(level)
    const proof=readStage51Proof(row)
    assert.equal(proof.ad,false)
    assert.equal(proof.rescue,false)
    assert(await verifyProof({level,proof}))
    const badge=badgeForScore(V2)
    assert.equal(badge.label,label)
    assert.equal(badge.rank,row.rank)
    // Increment the release envelope, never mutate the version or ordering in frozen input.
    // Existing gallery numbers are unrelated to progression. New portraits load in a later stage.
    entries.push({levelId,animalId,name,categoryId,category,categoryOrder,sortOrder:displayOrder,
      version:prior?prior.version+1:1,displayNumber:prior?.displayNumber??displayOrder,
      collection:prior?.collection??'',silhouette:prior?.silhouette??'',caption:prior?.caption??'',
      fingerprint,V2,label,level})
  }
  for(const k of ['animalId','levelId','displayNumber'])assert.equal(new Set(entries.map(x=>x[k])).size,210)
  return {entries,images:original?.images??new Map()}
}
