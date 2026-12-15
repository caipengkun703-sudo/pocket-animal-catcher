/**
 * This static preview consumes the frozen registry and exact Stage4.1 assets.
 * Only secondary display metadata is written, never game files or gallery artwork.
 */
import {readFileSync, mkdirSync, writeFileSync, copyFileSync, existsSync} from 'node:fs'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'

const base=resolve(process.argv[2]||'D:/AnimalCatcher')
const src=dirname(fileURLToPath(import.meta.url))
const prev=join(base,'v120-stage4.1-review'), out=join(base,'v120-stage4.2-review')
const freeze=join(base,'animal-catcher-210-v1.2.0-final')
const read=path=>readFileSync(path,'utf8').replace(/^\uFEFF/,'')
const json=path=>JSON.parse(read(path))
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const legacy=JSON.parse(read(join(prev,'data.js')).trim().replace(/^window\.GALLERY=/,'').replace(/;$/,''))
const accepted=json(join(prev,'art/manifest.json'))
const frozen=json(join(freeze,'index.json')).levels
const rows=read(join(freeze,'gallery/to-create-76.csv')).trim().split(/\r?\n/).slice(1).map(line=>line.split(','))
const todo=new Map(rows.map(([n,name,pos,animal,aid,lid])=>[Number(n),[name,+pos,animal,aid,lid]]))
const labels=new Map(read(join(src,'captions.txt')).trim().split(/\r?\n/).map(line=>{
 const [n,name,caption]=line.split(' ')
 assert.equal(todo.get(+n)[2],name)
 return [+n,caption]
}))
assert.deepEqual([rows.length,todo.size,labels.size,accepted.animals.length,frozen.length,legacy.animals.length],[76,76,76,210,210,210])
const groups=legacy.groups
const animals=frozen.map((x,i)=>{
 const {id,animalId,levelId,displayOrder:n,category:group,categoryName,categoryOrder:pos,name}=x
 const a=accepted.animals[i], old=legacy.animals[i], pending=todo.has(n)
 assert.equal(n,i+1)
 assert.deepEqual([a.id,a.animalId,a.levelId,a.displayOrder,a.category,a.categoryOrder,a.name],[id,animalId,levelId,n,group,pos,name])
 assert.deepEqual([old.id,old.animalId,old.levelId,old.n,old.group,old.pos,old.name],[id,animalId,levelId,n,group,pos,name])
 assert.equal(groups.find(x=>x.id===group).name,categoryName)
 assert.equal(a.status==='to_create',pending)
 if(pending) assert.deepEqual(todo.get(n),[categoryName,pos,name,animalId,levelId])
 const hd='art/animals/'+id+'-hd.png', shadow='art/animals/'+id+'-shadow.png'
 if(!pending) assert.deepEqual([a.hd.file,a.shadow.file],[hd,shadow])
 const caption=pending?labels.get(n):old.caption
 assert(caption&&caption.length>5)
 return {id,animalId,levelId,n,pos,name,group,caption,hd,shadow,pixel:a.pixel.file,status:pending?'pending_review':'approved'}
})
assert.deepEqual(groups.map(g=>animals.filter(a=>a.group===g.id&&a.status==='pending_review').length),[5,5,5,5,5,25,26])
const scenes=accepted.scenes.map(s=>({id:s.id,name:s.name,url:s.render.file}))
mkdirSync(join(out,'art/ui'),{recursive:true})
for(const name of ['sky.webp','open-album.webp']){
 const target=join(out,'art/ui',name), original=join(prev,'art/ui',name)
 if(!existsSync(target)) copyFileSync(original,target)
 assert.equal(sha(target),sha(original))
}
for(const file of ['index.html','gallery.css','gallery.js']) copyFileSync(join(src,file),join(out,file))
writeFileSync(join(out,'data.js'),'window.GALLERY='+JSON.stringify({animals,groups,scenes})+';\n')
console.log('UI data built for '+animals.length+' animals. Full asset checks require check.mjs.')
