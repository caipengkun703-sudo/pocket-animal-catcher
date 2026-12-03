// Read-only cross-check of the original published edition; subsequent releases are allowed.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {verifyProof} from '../../packages/operations/model.mjs'
import {readPng} from '../../backend/dist/content-assets.js'
import {dataHash,playerLevel} from '../../backend/dist/content-model.js'
const root=new URL('../../',import.meta.url)
const json=async p=>JSON.parse(await readFile(new URL(p,root),'utf8'))
const historical=(await json('public/expert100-v2/release.json')).payload
const {readDiagonalEntries,readVisibleEntries}=await import('../diagonal-bonds/release-entries.mjs')
const library=await json('assets/animal-library/manifest.json')
const {Client}=createRequire(new URL('../../backend/package.json',import.meta.url))('pg')
const db=new Client({connectionString:process.env.DATABASE_URL})
await db.connect()
try{
  await db.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
  const {rows:[seed]}=await db.query('SELECT id,manifest FROM release_snapshots ORDER BY id LIMIT 1')
  const {rows}=await db.query('SELECT v.* FROM level_versions v JOIN release_levels r USING(level_id,version) WHERE r.release_id=$1',[seed.id])
  assert.equal(rows.length,100)
  const index=new Map(rows.map(r=>[r.level_id,r]))
  const publicIndex=new Map(seed.manifest.levels.map(r=>[r.levelId,r]))
  // Verify either the immutable earlier installation or a fresh visible-bond edition.
  const revised=await readVisibleEntries();
  const installedVisible=index.get(revised[3].levelId)?.fingerprint===revised[3].proof.fingerprint;
  const diagonal=await readDiagonalEntries();
  const installedDiagonal=index.get(diagonal[3].levelId)?.fingerprint===diagonal[3].proof.fingerprint;
  const baseline={entries:installedDiagonal?diagonal:installedVisible?revised:historical.entries};
  const replay=[]
  for(const entry of baseline.entries){
    const v=index.get(entry.levelId)
    assert.equal(v.version,entry.version)
    assert.equal(v.animal_id,entry.animalId)
    assert.equal(v.fingerprint,entry.proof.fingerprint)
    assert.deepEqual(v.level_data,entry.level)
    assert.deepEqual(v.proof,entry.proof)
    assert.deepEqual(v.analysis_summary,entry.analysisSummary)
    assert.equal(publicIndex.get(entry.levelId)?.sha256,dataHash(playerLevel(v.level_data)))
    await verifyProof({level:v.level_data,proof:v.proof})
    replay.push({levelId:entry.levelId,animalId:v.animal_id,version:v.version,fingerprint:v.fingerprint,steps:v.proof.path.length,pixels:v.pixels,balls:v.balls,won:true})
  }
  assert.deepEqual(seed.manifest.levels.map(e=>e.levelId),baseline.entries.slice().sort((a,b)=>a.sortOrder-b.sortOrder).map(e=>e.levelId))
  const profiles=new Map(seed.manifest.animals.map(a=>[a.animalId,a]))
  const assets=[]
  for(const art of library.animals){
    const profile=profiles.get(art.animalId)
    assert.equal(profile.displayNumber,art.displayNumber);assert.equal(profile.categoryId,art.categoryId)
    assert.equal(profile.name,art.name)
    for(const kind of ['small','medium','large','collection','silhouette']){
      const bytes=await readFile(new URL('assets/animal-library/'+art.files[kind],root))
      const sha256=createHash('sha256').update(bytes).digest('hex')
      assert.equal(sha256,profile.assets[kind])
      assert.deepEqual(await readPng(sha256),bytes)
      assets.push({animalId:art.animalId,kind,sha256,bytes:bytes.length})
    }
  }
  assert.equal(profiles.size,100);assert.equal(assets.length,500)
  await db.query('COMMIT')
  const summary={source:installedDiagonal?'visible-diagonal-v1':installedVisible?'visible-distance-3-v1':'expert100-v2',releaseId:seed.id,animals:profiles.size,images:assets.length,categories:seed.manifest.categories.length,replays:replay.length}
  console.log(JSON.stringify(process.argv.includes('--summary')?summary:{...summary,proofs:replay,assets},null,2))
}finally{await db.end()}
