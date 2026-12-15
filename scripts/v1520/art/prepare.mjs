// Stage 5.2 build-time adapter. No PNG masters, proof data or encoder in the client.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {readFrozenIndex} from '../../v1510/content/index.mjs'
import visuals from '../../../wechat-minigame/art/rc2/visuals.json' with {type:'json'}

const directory=new URL('../../../campaign/v120-stage52-art/',import.meta.url)
const indexHash='7b94f497c466577cf20ffcebba87aafdeb65cd9f9f9634c8f75bd0c007447cf4'
const sha=data=>createHash('sha256').update(data).digest('hex')

export async function prepareArt52(entries){
  const raw=await readFile(new URL('index.json',directory))
  assert.equal(sha(raw),indexHash,'Stage 5.2 art index changed')
  const catalog=JSON.parse(raw)
  const frozen=readFrozenIndex()
  assert.equal(catalog.dataset,frozen.baseline)
  assert.equal(entries.length,210)
  assert.equal(Object.keys(catalog.byAnimalId).length,210)
  const textures=[]
  const updated=entries.map((entry,i)=>{
    const {animalId,levelId,name,categoryId,categoryOrder,sortOrder}=entry
    const art=catalog.byAnimalId[animalId]
    const level=frozen.levels[i]
    assert(art,'No art for '+animalId)
    assert.deepEqual([animalId,levelId,art.id],[level.animalId,level.levelId,level.id])
    assert.deepEqual([levelId,name,categoryId,categoryOrder,sortOrder],
      [art.levelId,art.name,art.category,art.categoryOrder,art.displayOrder])
    assert.equal(art.collection.alphaSha256,art.silhouette.alphaSha256,animalId)
    textures.push(art.collection,art.silhouette)
    return {...entry,collection:art.collection.path,silhouette:art.silhouette.path}
  })
  const islands={}
  for(const [category,texture] of Object.entries(catalog.islands)){
    // The five original islands are already emitted by rc2Textures.
    if(texture.mode==='original'){
      assert.equal(visuals.islands[category],texture.path)
      continue
    }
    textures.push(texture)
    islands[category]=texture.path
  }
  assert.deepEqual(Object.keys(islands).sort(),['insect','prehistoric'])
  const images=new Map(await Promise.all(textures.map(async texture=>{
    const file=texture.path+'.bin'
    const data=await readFile(new URL(file,directory))
    assert.equal(data.length,texture.bytes,file)
    assert.equal(sha(data),texture.sha256,file)
    return [file,data]
  })))
  assert.equal(images.size,422)
  return {entries:updated,images,islands}
}
