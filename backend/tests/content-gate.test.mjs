import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {verifyLevel} from '../dist/content-gate.js'
import {FileAssetStore} from '../dist/content-assets.js'

const pack=JSON.parse(await readFile(new URL('../../public/expert100-v2/release.json',import.meta.url),'utf8')).payload
const row=pack.entries[0]
test('server replays the authentic original route and rejects forged status',async()=>{
  const stats=await verifyLevel(row.level,row.proof)
  assert.equal(stats.fingerprint,row.proof.fingerprint)
  assert.equal(stats.pixels,row.level.board.cells.filter(c=>c>=0).length)
  await assert.rejects(verifyLevel(row.level,{...row.proof,solved:true,path:row.proof.path.slice(0,-1)}))
  await assert.rejects(verifyLevel(row.level,{...row.proof,usesTools:true}))
  await assert.rejects(verifyLevel(row.level,{...row.proof,capacity:6}))
  await assert.rejects(verifyLevel(row.level,{...row.proof,fingerprint:'0'.repeat(64)}))
})
test('published blob bytes survive concurrent identical writes and checksum verification',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ac241-art-'))
  try{
    const store=new FileAssetStore(dir)
    const bytes=await readFile(new URL('../../assets/animal-library/forest/animal-forest-001/collection.png',import.meta.url))
    const [a,b]=await Promise.all([store.put(bytes),store.put(bytes)])
    assert.deepEqual(a,b)
    assert.deepEqual(await store.read(a.sha256),bytes)
    await assert.rejects(store.put(Buffer.concat([bytes,Buffer.from('trailing-data')])))
    await assert.rejects(store.put(bytes.subarray(0,38)))
    await assert.rejects(store.put(Buffer.alloc(2*1024*1024+1)))
    await assert.rejects(store.read('../outside'))
    await writeFile(join(dir,a.sha256+'.png'),Buffer.from('damaged fixture'))
    await assert.rejects(store.read(a.sha256))
    await assert.rejects(store.put(bytes))
  }finally{await rm(dir,{recursive:true,force:true})}
})
