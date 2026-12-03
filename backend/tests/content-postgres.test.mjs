import {before,after,test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {randomBytes} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Pool} from 'pg'
import {createProof} from '../../packages/operations/model.mjs'
import {createApp} from '../dist/app.js'
import {settings} from '../dist/config.js'
import {migrate} from '../dist/migrations.js'
import {provision} from '../dist/accounts.js'
import {putPng} from '../dist/content-assets.js'
import {seedFoundation} from '../dist/content-service.js'
import {dataHash} from '../dist/content-model.js'

const connectionString=process.env.TEST_DATABASE_URL
if (!connectionString) throw Error('Set TEST_DATABASE_URL to an isolated PostgreSQL test instance')
const schema='content_'+randomBytes(10).toString('hex')
const owner=new Pool({connectionString})
const pool=new Pool({connectionString,options:'-c search_path='+schema})
const source=JSON.parse(await readFile(new URL('../../public/expert100-v2/release.json',import.meta.url),'utf8')).payload.entries[0]
const seedImage=await readFile(new URL('../../assets/animal-library/domestic/animal-domestic-001/small.png',import.meta.url))
const nextImage=await readFile(new URL('../../assets/animal-library/forest/animal-forest-001/collection.png',import.meta.url))
const password=randomBytes(28).toString('hex')
let app,admin,viewer,folder,initial,blob
const get=(url,headers={})=>app.inject({url,headers})
const post=(path,body,headers=admin)=>app.inject({method:'POST',url:'/api/admin/'+path,payload:body,headers})
async function ok(r){r=await r;assert.equal(r.statusCode,200,r.body.slice(0,400));return r.json().data}
async function state(){return ok(get('/api/admin/content',admin))}
async function mutate(path,payload){return ok(post(path,{revision:(await state()).revision,...payload}))}
async function account(role){
  const login=await app.inject({method:'POST',url:'/api/auth/login',payload:{username:'qa-'+role,password}})
  assert.equal(login.statusCode,200)
  return {cookie:login.headers['set-cookie'].split(';')[0],'x-csrf-token':login.json().data.csrfToken}
}
before(async()=>{
  folder=await mkdtemp(join(tmpdir(),'ac-content-'));process.env.ASSET_DIR=folder
  await owner.query('CREATE SCHEMA '+schema);await migrate(pool)
  for(const role of ['admin','viewer'])await provision(pool,'qa-'+role,password,role,'fixture')
  blob=await putPng(seedImage)
  const assets=Object.fromEntries(['small','medium','large','collection','silhouette'].map(k=>[k,blob.sha256]))
  await pool.query('INSERT INTO asset_blobs VALUES($1,$2,$3,$4)',[blob.sha256,blob.bytes,blob.width,blob.height])
  await pool.query("INSERT INTO animal_categories(id,name) VALUES('domestic','家养动物')")
  await pool.query("INSERT INTO animals(id,category_id,display_number,name) VALUES($1,'domestic',1,'小鸡')",[source.animalId])
  await pool.query("INSERT INTO animal_versions(animal_id,version,profile,assets) VALUES($1,1,$2,$3)",[source.animalId,{},assets])
  app=await createApp(settings({DATABASE_URL:connectionString,LOG_LEVEL:'silent',RATE_MAX:'10000'}),pool)
  admin=await account('admin');viewer=await account('viewer')
  const entry=structuredClone(source)
  entry.level.referenceSolution={scope:'initial-queue-only',path:[0]}
  entry.level.privateNote='仅限后台'
  entry.proof=await createProof(entry.level,source.proof.path)
  await mutate('levels/import',{entries:[entry]})
  await mutate('levels/configure',{levelId:source.levelId,enabled:true})
  initial=await mutate('releases/publish',{note:'初版'})
})
after(async()=>{
  if(app)await app.close()
  await pool.end();await owner.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await owner.end()
  if(folder)await rm(folder,{recursive:true,force:true})
})

test('anonymous and viewer mutations, missing CSRF and private proof reads are rejected',async()=>{
  const p={revision:0,note:'拒绝'}
  assert.equal((await post('releases/publish',p,{})).statusCode,401)
  assert.equal((await post('releases/publish',p,viewer)).statusCode,403)
  assert.equal((await post('releases/publish',p,{cookie:admin.cookie})).statusCode,403)
  assert.equal((await get('/api/admin/levels/'+source.levelId,viewer)).statusCode,403)
  assert.equal((await get('/api/admin/content')).statusCode,401)
  assert.equal((await get('/api/admin/content',viewer)).statusCode,200)
})
test('published projections omit private fields and have independently recomputable level and manifest digests',async()=>{
  const base='/api/public/releases/'+initial.releaseId
  const pub=await ok(get(base))
  assert.equal(dataHash(pub.manifest),pub.sha256)
  assert.deepEqual(Object.keys(pub.manifest).sort(),['releaseId','levels','animals','categories','assets'].sort())
  const r=await get(base+'/levels/'+source.levelId+'/1')
  const level=(await ok(r)).level
  assert.equal(dataHash(level),pub.manifest.levels[0].sha256);assert.deepEqual(level.board,source.level.board)
  assert.deepEqual(level.queue,source.level.queue);assert.equal(level.referenceSolution,undefined);assert.equal(level.privateNote,undefined)
  for(const key of ['proof','analysisSummary','publishedBy','databaseUrl','requestLog'])assert.ok(!(key in pub.manifest.levels[0]))
  assert.match(r.headers['cache-control'],/immutable/)
  assert.deepEqual((await get(base+'/assets/'+blob.sha256)).rawPayload,seedImage)
  const miss=await get('/api/public/releases/999999/levels/'+source.levelId+'/1')
  assert.equal(miss.statusCode,404);assert.equal(miss.headers['cache-control'],'no-store')
})
test('batch import is atomic; false solved, stale fingerprints, illegal capacity and missing proof report the offending ID',async()=>{
  async function renamed(id){
    const level={...source.level,id}
    return {...source,levelId:id,level,proof:await createProof(level,source.proof.path)}
  }
  const base=await renamed('valid-first')
  const before=await state()
  const faults=[
    {...await renamed('empty-path'),solved:true,proof:{...source.proof,path:[]}},
    {...await renamed('stale-hash'),proof:{...source.proof,fingerprint:'0'.repeat(64)}},
    {...source,levelId:'invalid-level',level:{...source.level,id:'invalid-level',queue:[[],[],[],[]]}},
    {...await renamed('missing-animal'),animalId:'absent'},
    {...source,levelId:'mismatched-document-id'},
    {...await renamed('oversize'),metadata:'a'.repeat(256*1024)}
  ]
  for(const bad of faults){
    const r=await post('levels/import',{revision:before.revision,entries:[base,bad]})
    assert.equal(r.statusCode,422);assert.ok(r.json().error.message.includes(bad.levelId))
  }
  const missing=await post('levels/import',{revision:before.revision,entries:[{levelId:'missing-proof',name:'x',animalId:source.animalId,level:source.level}]})
  assert.equal(missing.statusCode,400);assert.match(missing.json().error.message,/missing-proof/)
  const stale=await post('levels/import',{revision:before.revision,entries:[{...base,expectedVersion:999}]})
  assert.equal(stale.statusCode,409);assert.ok(stale.json().error.message.includes(base.levelId))
  assert.equal((await state()).revision,before.revision);assert.equal((await get('/api/admin/levels/valid-first',admin)).statusCode,404)
})
test('concurrent edits with the same dashboard revision admit one writer',async()=>{
  const {revision}=await state()
  const run=name=>post('animals/edit',{revision,animalId:source.animalId,name})
  const replies=await Promise.all([run('资料甲'),run('资料乙')])
  assert.deepEqual(replies.map(r=>r.statusCode).sort(),[200,409])
  assert.equal((await state()).revision,revision+1)
})
test('draft levels cannot be fetched publicly; a version restore appends history',async()=>{
  await mutate('levels/configure',{levelId:source.levelId,name:'保留原板的版本二'})
  const rev2=(await state()).levels[0].version
  assert.equal(rev2,2)
  assert.equal((await get('/api/public/releases/'+initial.releaseId+'/levels/'+source.levelId+'/2')).statusCode,404)
  await mutate('levels/restore',{levelId:source.levelId,version:1})
  const h=await ok(get('/api/admin/levels/'+source.levelId,admin))
  assert.deepEqual(h.versions.map(v=>v.version),[3,2,1]);assert.deepEqual(h.versions[0].level,h.versions[2].level)
  assert.deepEqual(h.versions[0].proof,h.versions[2].proof)
  await assert.rejects(pool.query('UPDATE level_versions SET display_name=$1 WHERE level_id=$2',['不可改',source.levelId]),/Immutable/)
})
test('bad uploads cannot overwrite existing bytes; valid replacements obtain private versions until publication',async()=>{
  const b={animalId:source.animalId,kind:'collection',revision:(await state()).revision}
  for(const base64 of [Buffer.from('not-png').toString('base64'),nextImage.subarray(0,33).toString('base64')]){
    const r=await post('animals/upload',{...b,base64})
    assert.equal(r.statusCode,422)
  }
  const pathPayload=await post('animals/upload',{...b,kind:'../latest',base64:nextImage.toString('base64')})
  assert.equal(pathPayload.statusCode,400)
  await ok(post('animals/upload',{...b,base64:nextImage.toString('base64')}))
  const hist=await ok(get('/api/admin/animals/'+source.animalId,admin))
  const hash=hist.versions[0].assets.collection
  assert.notEqual(hash,blob.sha256)
  assert.deepEqual((await get('/api/admin/assets/'+hash,admin)).rawPayload,nextImage)
  assert.equal((await get('/api/public/releases/'+initial.releaseId+'/assets/'+hash)).statusCode,404)
  assert.deepEqual((await get('/api/public/releases/'+initial.releaseId+'/assets/'+blob.sha256)).rawPayload,seedImage)
})
test('disabled associated animal or corrupt bytes abort publication without switching the active release',async()=>{
  await mutate('animals/edit',{animalId:source.animalId,enabled:false})
  const failed=await post('releases/publish',{revision:(await state()).revision,note:'应拒绝'})
  assert.equal(failed.statusCode,422);assert.match(failed.json().error.message,new RegExp(source.levelId))
  await mutate('animals/edit',{animalId:source.animalId,enabled:true})
  const file=join(folder,blob.sha256+'.png')
  await writeFile(file,Buffer.from('damaged fixture'))
  try{
    assert.equal((await post('releases/publish',{revision:(await state()).revision,note:'损坏素材'})).statusCode,422)
    assert.equal((await ok(get('/api/public/current'))).releaseId,initial.releaseId)
  } finally {await writeFile(file,seedImage)}
})
test('whole release, idempotent retry and audited rollback retain both fixed snapshots',async()=>{
  const revision=(await state()).revision,note='二次发布'
  const preview=await ok(post('releases/preview',{revision}));assert.equal(preview.levels[0].version,3)
  const next=await ok(post('releases/publish',{revision,note}))
  assert.equal((await ok(post('releases/publish',{revision,note}))).releaseId,next.releaseId)
  assert.notEqual(next.releaseId,initial.releaseId)
  const after=await ok(get('/api/public/releases/'+next.releaseId))
  assert.equal(after.manifest.levels[0].version,3)
  assert.deepEqual((await get('/api/public/releases/'+next.releaseId+'/assets/'+after.manifest.animals[0].assets.collection)).rawPayload,nextImage)
  await mutate('releases/rollback',{releaseId:initial.releaseId})
  assert.equal((await ok(get('/api/public/current'))).releaseId,initial.releaseId)
  assert.equal((await ok(get('/api/public/releases/'+next.releaseId))).sha256,after.sha256)
  const rows=(await ok(get('/api/admin/audit',admin))).entries
  assert.ok(rows.some(r=>r.action==='release.rollback:'+initial.releaseId))
})
test('empty enabled catalog and reorder validation preserve stable IDs and old public reads',async()=>{
  const before=await state()
  const baseline=JSON.parse(await readFile(new URL('../../public/expert100-v2/release.json',import.meta.url),'utf8')).payload
  await assert.rejects(seedFoundation(pool,baseline),error=>error.code==='SEED_CONFLICT')
  assert.equal((await state()).revision,before.revision)
  assert.equal((await post('levels/order',{revision:before.revision,levelIds:[]})).statusCode,422)
  await mutate('levels/order',{levelIds:[source.levelId]})
  await mutate('levels/configure',{levelId:source.levelId,enabled:false})
  const projected=await mutate('releases/preview',{})
  assert.deepEqual(projected.levels,[])
  assert.equal((await ok(get('/api/public/releases/'+initial.releaseId))).manifest.levels[0].levelId,source.levelId)
})

test('private release manifests retain operator and animal catalog version; player sees the filtered document only',async()=>{
  assert.equal((await get('/api/admin/releases/'+initial.releaseId,viewer)).statusCode,403)
  const full=await ok(get('/api/admin/releases/'+initial.releaseId,admin))
  assert.equal(full.publishedBy,'qa-admin')
  assert.equal(full.note,'初版')
  assert.ok(Date.parse(full.publishedAt)>0)
  assert.equal(full.animalCatalogVersion,dataHash({categories:full.manifest.categories,animals:full.manifest.animals}))
  const pub=await ok(get('/api/public/releases/'+initial.releaseId))
  for(const key of ['publishedBy','note','publishedAt']) assert.ok(!(key in pub))
  assert.deepEqual(pub.manifest,full.manifest)
})
test('content OpenAPI matches the shipped document; invalid integer and missing version errors are not cached',async()=>{
  const doc=(await get('/api/content/openapi.json',admin)).json()
  assert.deepEqual(doc,JSON.parse(await readFile(new URL('../../docs/v0241/content-openapi.json',import.meta.url),'utf8')))
  assert.ok(doc.paths['/api/public/releases/{releaseId}/assets/{sha256}'])
  assert.equal((await get('/api/content/openapi.json')).statusCode,401)
  const huge=await get('/api/public/releases/9000000000')
  assert.equal(huge.statusCode,400);assert.equal(huge.headers['cache-control'],'no-store')
})

test('real HTTP release, immutable reads and rollback use the appropriate visible-bond rules',async()=>{
  const getEntry=async dir=>(JSON.parse(await readFile(new URL('../../public/'+dir+'/release.json',import.meta.url),'utf8'))).payload.entries.find(e=>e.sortOrder===4)
  const {readDiagonalEntries}=await import('../../scripts/diagonal-bonds/release-entries.mjs')
  const current=(await readDiagonalEntries()).find(e=>e.sortOrder===4),old=await getEntry('visible-bonds')
  const id=current.levelId
  const rejectOld=async response=>{
    const r=await response
    assert.equal(r.statusCode,422,r.body)
    assert.ok(r.body.includes(id)&&/斜对角|斜向/.test(r.body),r.body)
  }
  const oldImport={...old,animalId:source.animalId}
  await rejectOld(post('levels/import',{revision:(await state()).revision,entries:[oldImport]}))
  await mutate('levels/import',{entries:[{...current,animalId:source.animalId}]})
  await mutate('levels/configure',{levelId:id,enabled:true})
  const published=await mutate('releases/publish',{note:'可视绑定专项'})
  const active=await ok(get('/api/public/releases/'+published.releaseId))
  const board=await ok(get('/api/public/releases/'+published.releaseId+'/levels/'+id+'/1'))
  assert.deepEqual(board.level,current.level);assert.equal(board.sha256,current.proof.fingerprint)
  assert.equal(active.manifest.levels.find(l=>l.levelId===id).sha256,board.sha256)

  // Reconstruct a consistent pre-upgrade snapshot and proof in this isolated test schema.
  // The immutable content remains readable by a pinned client, but cannot become active again.
  await pool.query('INSERT INTO level_versions(level_id,version,animal_id,level_data,proof,data_sha256,fingerprint,display_name) VALUES($1,2,$2,$3,$4,$5,$5,$6)',
    [id,source.animalId,old.level,old.proof,dataHash(old.level),old.name])
  const frozen=structuredClone(active.manifest)
  const {rows:[{oldId}]}=await pool.query("SELECT nextval(pg_get_serial_sequence('release_snapshots','id'))::int AS \"oldId\"")
  frozen.releaseId=oldId;const member=frozen.levels.find(l=>l.levelId===id)
  member.version=2;member.sha256=dataHash(old.level)
  await pool.query('INSERT INTO release_snapshots(id,revision,manifest,sha256,note) VALUES($1,1000000,$2,$3,$4)',[oldId,frozen,dataHash(frozen),'历史版本测试夹具'])
  await pool.query('INSERT INTO release_levels(release_id,level_id,version,sha256) VALUES ($1,$2,2,$3)',[oldId,id,member.sha256])
  await pool.query('INSERT INTO release_assets(release_id,sha256) SELECT $1,sha256 FROM release_assets WHERE release_id=$2',[oldId,published.releaseId])
  const pinned=await ok(get('/api/public/releases/'+oldId+'/levels/'+id+'/2'))
  assert.deepEqual(pinned.level,old.level)
  let revision=(await state()).revision
  await rejectOld(post('releases/rollback',{revision,releaseId:oldId}))
  await rejectOld(post('levels/restore',{revision,levelId:id,version:2}))
  await pool.query('UPDATE official_levels SET draft_version=2 WHERE id=$1',[id])
  await rejectOld(post('releases/publish',{revision,note:'拒绝旧规则'}))
  assert.equal((await state()).revision,revision)
  assert.equal((await ok(get('/api/public/current'))).releaseId,published.releaseId)
})
