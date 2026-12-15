// Reproducible metadata only. The two frozen packages are read-only inputs.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {readFrozenIndex,readLegacyIndex} from '../v1510/content/index.mjs'
const [art,app]=process.argv.slice(2)
function checked(file,sha){
  const data=readFileSync(file)
  assert.equal(createHash('sha256').update(data).digest('hex'),sha)
  return data.toString('utf8')
}
const manifest=checked(join(art,'SHA256SUMS.txt'),'9bcd31fc19baa5f271ecedaa4c8ff654a3d76735a2f7300729d0e1aac9b1c663')
const {byAnimalId,categories}=JSON.parse(checked(join(art,'gallery/index.json'),manifest.split(/\r?\n/).find(x=>x.endsWith('  gallery/index.json')).slice(0,64)))
const {animals}=JSON.parse(checked(join(app,'data.js'),'8a177b008d3eeafd9cc975f41e771d4a4dc728bfc8c6ea30031923cc5462b1d5').replace(/^window\.GALLERY=/,''))
const toBox=({visible:[x,y,w,h],width,height})=>[x,y,x+w,y+h,width,height]
const captions={},bounds={islands:{},animals:{}},known=new Map(readLegacyIndex().map(a=>[a.animalId,a.caption]))
const descriptions=new Map(animals.map(a=>[a.animalId,a]))
assert.equal(descriptions.size,210)
for(const {animalId,levelId,category,categoryOrder,displayOrder,name} of readFrozenIndex().levels){
  const r=byAnimalId[animalId],t=descriptions.get(animalId)
  assert.deepEqual([t.levelId,t.name,t.group,t.pos,t.n],[levelId,name,category,categoryOrder,displayOrder])
  assert.deepEqual([r.levelId,r.name,r.category,r.categoryOrder,r.displayOrder],[levelId,name,category,categoryOrder,displayOrder])
  assert(t.caption?.trim())
  if(known.has(animalId))assert.equal(t.caption,known.get(animalId))
  else {
    captions[animalId]=t.caption
    bounds.animals[animalId]=toBox(r.hd)
  }
}
for(const key of ['prehistoric','insect'])bounds.islands[key]=toBox(categories[key].island.render)
const dest=new URL('../../wechat-minigame/art/stage52/',import.meta.url)
mkdirSync(dest,{recursive:true})
for(const [name,data] of Object.entries({bounds,captions}))writeFileSync(new URL(name+'.json',dest),JSON.stringify(data).replaceAll(',"animal-',',\n"animal-')+'\n')
console.log('Matched 210 captions from Stage4.3, kept 125 and supplied '+Object.keys(captions).length+' new captions and measured bounds.')
