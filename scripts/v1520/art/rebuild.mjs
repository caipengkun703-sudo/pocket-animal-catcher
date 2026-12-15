// Offline reproduction of the Stage 4.3 render choices. Ordinary builds only need prepare.mjs.
// Usage: node scripts/v1520/art/rebuild.mjs <frozen-art-directory> [path-to-sharp] [--check]
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {readFrozenIndex} from '../../v1510/content/index.mjs'
import {rc2Textures} from '../../../wechat-minigame/rc2-assets.mjs'
import visuals from '../../../wechat-minigame/art/rc2/visuals.json' with {type:'json'}

const check=process.argv.includes('--check')
const [source,modulePath='sharp']=process.argv.slice(2).filter(arg=>arg!=='--check')
assert(source,'Provide the Stage 4.3 frozen directory')
const sharp=createRequire(import.meta.url)(modulePath)
assert.equal(sharp.versions.sharp,'0.34.5')
assert.equal(sharp.versions.webp,'1.6.0')
const output=new URL('../../../campaign/v120-stage52-art/',import.meta.url)
const sha=data=>createHash('sha256').update(data).digest('hex')
async function original(path,expected){
  const data=await readFile(join(source,path))
  assert.equal(sha(data),expected,path)
  return data
}
const galleryHash='3075a3ccf1ce3086b9c08eca1131798e438add37d848b69138ceac887aa6de16'
const manifestHash='6c74a5edc584cc00459c7fd11ddb4c1da31ff98edf18c37e3cd10b47ad636464'
const gallery=JSON.parse(await original('gallery/index.json',galleryHash))
const manifest=JSON.parse(await original('art/manifest.json',manifestHash))
const campaign=readFrozenIndex()
assert.equal(gallery.status,'approved')
assert.equal(gallery.dataset,campaign.baseline)
assert.equal(manifest.animals.length,210)
assert.equal(manifest.scenes.length,7)
assert.equal(campaign.levels.length,210)

// These exceptional HD profiles are from the approved review's reports/runtime.json.
// All other HD portraits and both new islands use q96. All silhouettes use lossless WebP.
const lossless=new Set('R022 R034 R036 R048 R085 R119 R120 R123 R124 N04 N24 N25 N32 N33 N36 N40 N41 N42 N45 T17 T20 T31 T32 T34'.split(' '))
const q100=new Set(['R094','R096','R112','R115','R125'])
const groups={domestic:'gallery01',forest:'gallery02',grassland:'gallery03',ocean:'gallery04',
  zoo:'gallery05',prehistoric:'gallery06',insect:'gallery07'}
function groupFor(animal){
  if(animal.displayOrder<=3)return 'assets'
  if(animal.categoryOrder>15 && animal.category==='zoo')return 'gallery08'
  if(animal.categoryOrder>15 && animal.category==='insect')return 'gallery09'
  return groups[animal.category]
}
const {baseline,dataset}=gallery
const index={baseline,dataset,galleryHash,manifestHash,byAnimalId:{},islands:{}}
const jobs=[]
function texture(raw,path,mode){
  const {file,sha256,width,height,alphaSha256}=raw
  const row={path,mode,width,height,source:file,sourceSha256:sha256,alphaSha256}
  jobs.push(row)
  return row
}
const animals=new Map(manifest.animals.map(a=>[a.animalId,a]))
for(const level of campaign.levels){
  const {animalId,id,levelId,category,categoryOrder,displayOrder,name,categoryName,V2,label}=level
  const animal=animals.get(animalId)
  assert.deepEqual(animal,gallery.byAnimalId[animalId])
  assert.equal(animal.status,'approved')
  assert.equal(gallery.byLevelId[levelId],animalId)
  assert.equal(gallery.byDisplayOrder[displayOrder-1],animalId)
  assert.equal(gallery.categories[category].animalIds[categoryOrder-1],animalId)
  for(const [key,value] of Object.entries({animalId,id,levelId,category,categoryOrder,displayOrder,name,categoryName,V2,label})){
    assert.equal(animal[key],value,animalId+' '+key)
  }
  assert.equal(animal.pixel.sha256,level.art.pixel.sha256)
  await original(animal.pixel.file,animal.pixel.sha256)
  assert.equal(animal.hd.alphaSha256,animal.shadow.alphaSha256)
  for(const image of [animal.hd,animal.shadow])assert.deepEqual([image.width,image.height],[512,512])
  const base=groupFor(animal)+'/'+id
  index.byAnimalId[animalId]={id,levelId,category,categoryOrder,displayOrder,name,
    collection:texture(animal.hd,base+'-hd.webp',lossless.has(id)?'lossless':q100.has(id)?'q100':'q96'),
    silhouette:texture(animal.shadow,base+'-shadow.webp','lossless')}
}
for(const scene of manifest.scenes){
  const {category,render}=scene
  assert.deepEqual(scene,gallery.categories[category].island)
  assert.equal(scene.status,'approved')
  const reuse=visuals.islands[category]
  index.islands[category]=texture(render,reuse??groups[category]+'/'+category+'-island.webp',reuse?'original':'q96')
}
const rc2=await rc2Textures()
const files=new Map()
async function convert(row){
  const input=await original(row.source,row.sourceSha256)
  const outputPath=row.path+'.bin'
  let data
  if(row.mode==='original'){
    data=rc2.get(outputPath)
    assert(data?.equals(input),outputPath)
  }else{
    const profile=row.mode==='lossless'?{lossless:true}:{quality:Number(row.mode.slice(1)),smartSubsample:true}
    data=await sharp(input).webp({...profile,effort:5,alphaQuality:100}).toBuffer()
    files.set(outputPath,data)
  }
  row.bytes=data.length
  row.sha256=sha(data)
  const alpha=await sharp(data).extractChannel(3).raw().toBuffer({resolveWithObject:true})
  assert.deepEqual([alpha.info.width,alpha.info.height],[row.width,row.height])
  assert.equal(sha(alpha.data),row.alphaSha256,row.source)
}
await Promise.all(Array.from({length:4},async(_,n)=>{
  for(let i=n;i<jobs.length;i+=4)await convert(jobs[i])
}))
assert.equal(files.size,422)
assert.equal(new Set(jobs.map(r=>r.sha256)).size,427)
// Sorted source/output hash pairs from the Stage 4.3 report. Reject encoder drift before writing.
const proof=sha(jobs.map(r=>r.sourceSha256+' '+r.sha256).sort().join('\n'))
assert.equal(proof,'d593c2c93bcebb5c572aa873dec63910a7f4344d6d074af00a7e76e24270b0da')
const json=Buffer.from(JSON.stringify(index,null,2)+'\n')
files.set('index.json',json)
for(const [file,data] of files){
  const url=new URL(file,output)
  if(check)assert((await readFile(url)).equals(data),file)
  else{
    await mkdir(new URL('./',url),{recursive:true})
    await writeFile(url,data)
  }
}
console.log(check?'Reproduced':'Wrote',files.size-1,'textures. Index SHA-256',sha(json))
