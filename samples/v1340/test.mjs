import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {manifest,parse,model,validateSource,sha} from './model.mjs'
import {pixels,export12} from './pixels.mjs'
const dir=process.env.FREEZE_DIR
const read=p=>readFileSync(join(dir,p))
const json=p=>parse(read(p))
const rows=json('content/index.json').levels
test('Stage3.3: approved package manifest anchors 2018 unmodified candidate files',()=>assert.equal(validateSource(dir),2018))
test('full 210 registry, lossless PNG tiles, queue conservation, gallery and replay documents',()=>{
 assert.equal(model(dir,json('reports/replay-210.json')).levels,210)
})
test('global numeric key remains separate from internal order and category position',()=>{
 const refs=json('categories.json').categories
 for(const [i,group] of refs.entries()){
  assert.deepEqual(group.displayOrders.slice(25),Array.from({length:5},(_,k)=>176+i*5+k))
  assert.deepEqual(group.entries.map(x=>x.categoryOrder),Array.from({length:30},(_,k)=>1+k))
 }
 assert.deepEqual(rows.filter(r=>r.sample).map(r=>r.id),['S01','S03','S05','S02','S04'])
 assert.equal(rows.filter(r=>r.artSourceKey&&r.artSourceKey!==r.id).length,10)
})
test('same V2 scores on both sides of each label boundary',()=>{
 for(const [i,r] of json('index.json').levels.entries()){
  assert.deepEqual([r.rank,r.V2,r.label],[rows[i].rank,rows[i].V2,rows[i].label])
  const stats=json(r.stats.file)
  assert.equal(r.V2,(stats.groups[0].scoreV2+stats.groups[1].scoreV2)/2)
 }
})
test('orders 182 and 207 retain both queue and proof, prior attention items are read-only',()=>{
 for(const k of [182,184,194,204,207,210]){
  const r=rows[k-1],f=json('index.json').levels[k-1]
  for(const key of ['data','stats','proof'])assert.equal(sha(read(f[key].file)),r[key].sha256)
  assert.equal(f.queueSha256,r.queueSha256);assert.equal(f.bindingsSha256,r.bindingsSha256)
 }
})
test('historical risk notes reflect actual opened choices and column order',()=>{
 const blocked=[]
 for(const r of rows.slice(175)){
  const paths=json('content/'+r.evidence.decisions.file)
  for(const pair of paths.openings.filter(p=>p.status!=='solvable'))for(const q of pair.variants)blocked.push([r.displayOrder,...q.columns,q.status])
 }
 assert.deepEqual(blocked.sort(),[[182,4,4,'unsolvable'],[207,2,4,'unsolvable'],[207,4,2,'unsolvable']])
})
test('checker rejects a changed matrix cell, damaged image bytes and wrong tile scale in memory',()=>{
 const r=rows[181],a=json('content/'+r.art.matrix.file),img=read('content/'+r.art.pixel.file)
 const shape=structuredClone(a)
 shape.rows[0]=(shape.rows[0][0]==='0'?'1':'0')+shape.rows[0].slice(1)
 assert.throws(()=>pixels(shape,img,1,r.name))
 const damage=Buffer.from(img);damage[damage.length-6]^=1
 assert.throws(()=>pixels(a,damage,1,r.name))
 assert.throws(()=>pixels(a,export12(a),1,r.name))
})
test('checksum manifest parser rejects repeated or escaping filenames',()=>{
 const h='a'.repeat(64)
 for(const k of ['../else','C:/none','d\\none','/tmp/none','x/./x'])assert.throws(()=>manifest(h+'  '+k))
 assert.throws(()=>manifest(h+'  a\n'+h+'  a'))
})
test('a changed proof summary is rejected without writing to the content',()=>{
 const wrong=json('reports/replay-210.json');wrong.records[0].steps++
 assert.throws(()=>model(dir,wrong))
})
test('Stage4 reserves only the 4 external and 76 unmade groups',()=>{
 const groups=Object.values(json('gallery/index.json').byAnimalId)
 assert.deepEqual(groups.filter(x=>x.status==='pending_review').map(r=>r.displayOrder).sort((a,b)=>a-b),[128,149,152,175])
 assert.equal(groups.filter(x=>x.status==='approved'&&x.hd.file&&x.shadow.file).length,130)
 assert.equal(groups.filter(x=>x.status==='to_create'&&!x.hd&&!x.shadow).length,76)
})
