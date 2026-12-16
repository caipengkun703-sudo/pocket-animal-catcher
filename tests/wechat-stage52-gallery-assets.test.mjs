import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {readFileSync} from 'node:fs'
import {readFrozenIndex,readLegacyIndex} from '../scripts/v1510/content/index.mjs'
import {withGallery} from '../scripts/v1520/integration.mjs'

const code=['home-scene','web-front','gallery-images','rc2-theme'].map(name=>'export * from "./wechat-minigame/src/'+name+'"').join(';')
const bundle=await build({stdin:{contents:code,resolveDir:process.cwd()},bundle:true,format:'esm',write:false})
const {HomeVisit,homeLayout,homeImages,GalleryImages,art}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const read=p=>JSON.parse(readFileSync(p))
const registry=read('campaign/v120-stage52-art/index.json')
const brands=read('wechat-minigame/art/rc2/visuals.json').brands
const legacy=new Map(readLegacyIndex().map(a=>[a.animalId,a.caption]))
const base=readFrozenIndex().levels.map(a=>({...a,categoryId:a.category,sortOrder:a.displayOrder,caption:legacy.get(a.animalId)??''}))
const {entries,images}=await withGallery({entries:base})
const cards=entries.map(a=>({...a,portrait:a.collection,collected:true}))

test('Stage5.2 · 210 个稳定 ID 关联双图、说明及首页场景，原版角色也只加载各自图鉴原画',()=>{
  assert.equal(images.size,422)
  for(const a of cards){
    const r=registry.byAnimalId[a.animalId],paths=homeImages(a)
    assert.equal(a.portrait,r.collection.path)
    assert.equal(a.silhouette,r.silhouette.path)
    assert(!paths.includes(a.silhouette))
    assert(paths.includes(registry.islands[a.categoryId].path))
    assert.equal(paths.filter(p=>p===a.portrait).length,1)
    const legacyActor=brands[a.animalId]
    if(legacyActor)assert(!paths.includes(legacyActor.image)&&!paths.includes(legacyActor.atlas))
    if(legacy.has(a.animalId))assert.equal(legacy.get(a.animalId),a.caption)
    assert(a.caption.trim())
  }
  for(const id of ['prehistoric','insect'])assert.equal(art('scenes/'+id),registry.islands[id].path)
})
test('Stage5.2 · 未捕捉动物不加入切换列表，赤狐仅作默认展示，重复与未知收藏不抬高进度',()=>{
  const visit=new HomeVisit()
  for(const count of [0,1,100,125,175,209,210]){
    const owned=new Set([...cards.slice(-count||cards.length).map(a=>a.animalId),'unknown'])
    const rows=cards.map(a=>({...a,collected:owned.has(a.animalId)}))
    for(const a of rows.slice(-3))if(a.collected)owned.add(a.animalId)
    visit.enter(rows)
    assert.equal(visit.collected,count)
    assert.equal(visit.featured.animalId,'animal-forest-001')
    const seen=new Set()
    for(let i=0;i<visit.choiceCount;i++){
      const key=visit.featured.animalId
      assert(owned.has(key)||key==='animal-forest-001')
      seen.add(key);visit.cycle(1)
    }
    assert.equal(seen.size,visit.choiceCount)
    assert(rows.filter(a=>a.collected).every(a=>seen.has(a.animalId)))
    visit.leave()
  }
})
test('Stage5.2 · 七座岛与 210 只动物在手机可用区域内不压住名称及按钮',()=>{
  for(const [w,h] of [[320,500],[360,558],[375,607],[390,710],[430,782]])for(const a of cards){
    const {islandInk:s,animalInk:r,sceneBottom,caption,start,logo,headerBottom}=homeLayout(w,h,a.animalId,a.categoryId)
    assert(s.x>=-0.01&&s.x+s.w<=w+.01&&s.y+s.h<=sceneBottom+.01)
    assert(r.x>=-.01&&r.x+r.w<=w+.01&&r.y+r.h<caption-12)
    assert(logo.y>=headerBottom+12&&caption+32<start)
  }
})
test('Stage5.2 · 切换分类取消旧图解码，加载失败重试只提交当前图，不获取未解锁原画',()=>{
  const reads=[],decoded=[],packs=[]
  const gl=new GalleryImages({
    loadSubpackage(o){packs.push(o.name);o.success()},
    getFileSystemManager(){return {readFile:o=>reads.push(o)}},
    createImage(){const im={};decoded.push(im);return im}
  },()=>{})
  const frame=p=>{gl.beginFrame();const im=gl.get(p);gl.endFrame();return im}
  const left=cards.find(a=>a.categoryId==='prehistoric'),right=cards.find(a=>a.categoryId==='insect')
  const p=left.silhouette,q=right.silhouette
  frame(p);frame(p);frame(q);frame(q)
  assert.deepEqual(packs,['gallery06','gallery07'])
  reads[0].success({data:'stale'})
  assert.equal(decoded[0].src,undefined)
  reads[1].fail()
  assert.match(gl.status(q),/重试/)
  gl.retryVisible();frame(q)
  reads[2].success({data:'fresh'});decoded[2].onload()
  assert.equal(frame(q),decoded[2])
  assert.deepEqual(reads.map(o=>o.filePath),[p,q,q].map(p=>p+'.bin'))
  gl.hide()
})
