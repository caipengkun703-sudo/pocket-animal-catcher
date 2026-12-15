import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {pixels,export12} from './pixels.mjs'

export const baseline='animal-catcher-210-v1.2.0-final'
export const source='fe554101812b49aad6ed3b303db26eb678570bd7ea1158c608d61072e25eb16f'
export const indexDigest='5e53b3d4d306734aced88e31c99da3252f44bcf8e628deab2fbe10c4b6f53879'
export const sha=b=>createHash('sha256').update(b).digest('hex')
export const parse=b=>JSON.parse(b.toString('utf8').replace(/^\uFEFF/,''))
export function manifest(b){
 const out=new Map()
 for(const line of b.toString('utf8').trimEnd().split(/\r?\n/)){
  const [,digest,name]=/^([a-f0-9]{64})  (.+)$/.exec(line)
  assert(!out.has(name)&&!/[\\:]/.test(name)&&name.split('/').every(s=>s&&s!=='.'&&s!=='..'))
  out.set(name,digest)
 }
 return out
}
export function validateSource(dir){
 const get=p=>readFileSync(join(dir,p))
 const outer=get('history/stage3.3/SHA256SUMS.txt')
 assert.equal(sha(outer),'f342955bdc96327c92791767d3055459504d66297a4f086327b531ba9d46cef3')
 let n=0
 for(const [p,h] of manifest(outer)){
  if(p.startsWith('candidate-210/')){
   assert.equal(sha(get('content/'+p.substring(14))),h,p);n++
  }
 }
 assert.equal(n,2018)
 assert.equal(sha(get('content/index.json')),indexDigest)
 assert.equal(sha(get('content/verify-210.mjs')),'8482fc34e64bda3feda083ecb5a1424beedf278903b85e64195b78e800c65430')
 return n
}
export function model(root,replay,{build=false}={}){
 const raw=p=>readFileSync(join(root,p)),doc=p=>parse(raw(p))
 const saved=(path,o)=>{
  if(build){mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),JSON.stringify(o,null,2)+'\n')}
  else assert.deepEqual(doc(path),o,path)
 }
 const ref=f=>({file:f,sha256:sha(raw(f))})
 const content=src=>{const dest=ref('content/'+src.file);assert.equal(dest.sha256,src.sha256);return dest}
 const catalog=doc('content/index.json'),rows=catalog.levels
 const grades=['轻松','普通','困难','挑战']
 const groups=['家养动物','森林动物','草原动物','海洋动物','动物园','史前动物','昆虫王国']
 const totals=ls=>grades.map(g=>ls.filter(s=>s.label===g).length)
 assert.equal(rows.length,210);assert.equal(replay.status,'PASS');assert.equal(replay.records.length,210)
 assert.deepEqual(replay,doc('history/stage3.3/reports/verify-210.json'))
 assert.deepEqual(totals(rows),[32,48,83,47])
 assert.deepEqual(totals(rows.slice(0,175)),[25,41,69,40])
 for(const field of ['id','animalId','levelId','name','fingerprint']){
  const ids=rows.map(r=>r[field]);assert(ids.every(x=>typeof x==='string'&&x.trim().length))
  assert.equal(new Set(ids).size,210,field)
 }
 assert.deepEqual(catalog.categories.map(c=>c.name),groups)
 const cats=catalog.categories.map(c=>{
  const list=rows.filter(r=>r.category===c.code)
  assert.equal(list.length,30)
  assert(list.every((r,i)=>r.categoryName===c.name&&r.categoryOrder===i+1))
  assert.deepEqual(list.map(r=>r.displayOrder),c.displayOrders)
  return {...c,count:list.length,difficulty:totals(list),entries:list.map(({categoryOrder,displayOrder,levelId,animalId,name})=>({categoryOrder,displayOrder,levelId,animalId,name}))}
 })
 assert.equal(new Set(cats.flatMap(c=>c.displayOrders)).size,210)
 const byAnimalId={},all=[],checks=[],exceptions=[],audit=[]
 const gallery=doc('gallery/index.json').byAnimalId
 assert.equal(Object.keys(gallery).length,210)
 let oldLarge=0,addedLarge=0,totalCells=0,totalPixels=0,paired=0
 for(const [i,r] of rows.entries()){
  const n=i+1,{id,displayOrder,internalOrder,animalId,name,levelId,category,categoryName,categoryOrder,fingerprint,rank,label,badge,V1,V2,win,width,height,colors,balls,steps,activations,doublePicks}=r
  assert.equal(displayOrder,n);assert(n<=175||categoryOrder>=26&&categoryOrder<=30)
  if(n!==internalOrder)exceptions.push([n,internalOrder])
  assert.equal(rank,V2<=20?1:V2<=30?2:V2<=40?3:4)
  assert.equal(label,grades[rank-1])
  const data=content(r.data),proof=content(r.proof),stats=content(r.stats),pixel=content(r.art.pixel),matrix=content(r.art.matrix)
  const m=doc(data.file),p=doc(proof.file),a=doc(matrix.file)
  assert.equal(m.id,levelId);assert.equal(m.order,internalOrder)
  assert.equal(p.fingerprint,fingerprint);assert.equal(p.steps,steps)
  assert.equal(a.name,name);assert.equal(a.id,r.artSourceKey??id)
  assert.deepEqual(m.palette,a.palette);if(r.palette)assert.deepEqual(r.palette,m.palette)
  assert.equal(m.board.width,width);assert.equal(m.board.height,height)
  assert.equal(a.rows.length,height);assert(a.rows.every(row=>row.length===width&&/^[.0-5]+$/.test(row)))
  assert.deepEqual([...a.rows.join('')].map(c=>c==='.'?-1:+c),m.board.cells)
  const ballList=m.queue.flat(),capacity=m.palette.map((_,c)=>ballList.reduce((s,b)=>s+(b.c===c?b.n:0),0))
  assert.equal(balls,ballList.length)
  assert.equal(6,colors.length);assert(colors.every(v=>v>0))
  assert.deepEqual(colors,m.palette.map((_,i)=>m.board.cells.filter(v=>v===i).length))
  assert.deepEqual(colors,capacity)
  assert.equal(r.pixels,colors.reduce((s,x)=>s+x,0))
  assert.equal(ballList.length,new Set(ballList.map(x=>x.id)).size)
  assert.equal(m.queue.length,4);assert.equal(m.rules.visibleRows,3);assert.equal(m.rules.slotCapacity,5)
  const rep=replay.records[i],peak=p.peak
  if(r.peak!=null)assert.equal(r.peak,peak)
  assert.equal(rep.order,n);assert.equal(rep.fingerprint,fingerprint)
  assert.equal(rep.result,'win');assert.equal(rep.remaining,0);assert.equal(rep.peak,peak);assert.equal(rep.steps,steps);assert.equal(rep.doublePicks,doublePicks)
  assert.equal(p.bonds.activations.length,activations);assert.equal(activations,doublePicks);assert.equal(p.capacity,5)
  assert.equal(p.ad,false);assert.equal(p.rescue,false);assert.equal(p.usesTools,false)
  assert.equal(p.frames.at(-1).status,'win')
  const native=pixels(a,raw(pixel.file),1,name)
  const expanded=pixel.file.replace(/\.png$/,'-large.png')
  const original=existsSync(join(root,expanded))
  assert.equal(original,n>=126)
  const dst=original?expanded:'previews/'+String(n).padStart(3,'0')+'-'+id+'-large.png'
  if(original)oldLarge++
  else {
   if(build){mkdirSync(join(root,'previews'),{recursive:true});writeFileSync(join(root,dst),export12(a))}
   addedLarge++
  }
  const large=ref(dst);const enlarged=pixels(a,raw(large.file),12,name)
  if(r.art.large)assert.deepEqual(content(r.art.large),large)
  totalCells+=width*height;totalPixels+=r.pixels;paired+=doublePicks
  const identity={displayOrder,categoryOrder,category,categoryName,id,animalId,levelId,name}
  const status=r.art.hd?'approved':[128,149,152,175].includes(n)?'pending_review':'to_create'
  const g=gallery[animalId]
  assert(g);assert.equal(g.name,name);assert.equal(g.levelId,levelId);assert.equal(g.displayOrder,n)
  assert.equal(g.categoryOrder,categoryOrder);assert.equal(g.category,category);assert.equal(g.status,status)
  assert.equal(g.pixel.sha256,pixel.sha256);assert.equal(g.pixel.file,pixel.file)
  if(status==='approved'){
   for(const role of ['hd','shadow']){
    const f=content(r.art[role])
    assert.equal(f.file,g[role].file);assert.equal(f.sha256,g[role].sha256)
   }
  }else if(status==='to_create'){
   assert.equal(g.hd,null);assert.equal(g.shadow,null)
  }else assert(g.hd.externalFile&&g.shadow.externalFile)
  byAnimalId[animalId]={...identity,pixel,matrix,large,galleryStatus:status}
  all.push({...identity,internalOrder,levelVersion:r.levelVersion??null,fingerprint,V1,V2,label,rank,badge,win,width,height,colors,pixels:r.pixels,balls,steps,peak,activations,doublePicks,data,stats,proof,
   art:{pixel,matrix,large,...(r.art.hd?{hd:content(r.art.hd),shadow:content(r.art.shadow)}:{})},
   palette:m.palette,queueSha256:r.queueSha256,bindingsSha256:r.bindingsSha256,boardSha256:r.boardSha256})
  checks.push({...identity,protocol:m.schemaVersion,columns:m.queue.map(c=>c.length),colors,capacity,balls,activations,doublePicks,remaining:rep.remaining,result:rep.result})
  audit.push({displayOrder,id,animalId,name,width,height,opaque:r.pixels,transparent:width*height-r.pixels,rgbaSha256:sha(native),largeRgbaSha256:sha(enlarged),scale:12,origin:original?'stage3.3':'matrix-12x',matches:true})
 }
 assert.deepEqual(exceptions,[[112,111],[122,121],[124,123],[126,1],[127,3],[130,5],[151,2],[170,4]])
 assert.equal(paired,replay.full.doublePicks);assert.equal(totalPixels,replay.records.reduce((s,r)=>s+rows[r.order-1].pixels,0))
 assert.equal(oldLarge,85);assert.equal(addedLarge,125)
 saved('categories.json',{baseline,gradeOrder:grades,categories:cats})
 saved('animals.json',{baseline,count:210,byAnimalId})
 saved('reports/validation-210.json',{baseline,exceptions,checks})
 saved('reports/pixel-check.json',{baseline,totalCells,totalPixels,transparent:totalCells-totalPixels,oldLarge,addedLarge,records:audit})
 const fac=Object.fromEntries(grades.map((g,i)=>[g,totals(rows)[i]]))
 saved('index.json',{baseline,version:'1.2.0',stage:'3.4',status:'frozen',productionIntegrated:false,sourceSha256:source,sourceIndex:ref('content/index.json'),
  total:210,labels:fac,categoryIndex:ref('categories.json'),animalRegistry:ref('animals.json'),galleryIndex:ref('gallery/index.json'),displayOrderIsAuthoritative:true,levels:all})
 return {levels:rows.length,labels:fac,categories:cats.map(c=>c.count),oldLarge,addedLarge,totalPixels,transparent:totalCells-totalPixels,orderExceptions:exceptions}
}
