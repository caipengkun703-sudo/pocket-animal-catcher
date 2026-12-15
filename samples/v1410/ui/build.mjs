// Builds a static, offline visual-review shell. The only imported game code is presentational.
import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {dirname,resolve,join} from 'node:path'
import {readFileSync,mkdirSync,writeFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {badgeForScore} from '../../../game/level-badges.mjs'
const here=dirname(fileURLToPath(import.meta.url)),source=resolve(here,'../../..')
const base=resolve(process.env.ANIMAL_CATCHER_OUTPUT||'D:/AnimalCatcher')
const src=join(base,'animal-catcher-175-v1.2.0-final')
const out=join(base,'v120-stage4.1-art-review/ui')
const read=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\ufeff/,''))
const fn=p=>resolve(here,p),hash=b=>createHash('sha256').update(b).digest('hex')
const writes=(p,b)=>{mkdirSync(dirname(join(out,p)),{recursive:true});writeFileSync(join(out,p),b)}
const frozen=read(join(src,'reports/final-175.json')),db=frozen.levels
assert.deepEqual(db.filter(x=>x.stage31Adopted).map(x=>x.displayOrder),[135,144,145,159,163,164])
const old=[...read(join(source,'assets/cartoon-gallery/catalog.json')).animals,...read(join(source,'campaign/v0300/stage2/roster.json')).animals]
const art=join(source,'wechat-minigame/art/rc2')
const reg=read(join(art,'visuals.json'))
const samples=['N01','N21','N23','N45']
const captions={
 S01:'圆圆的头盾护在颈后，两只眉角和一只鼻角格外醒目。',
 S02:'圆拱的翅鞘像两瓣小红豆，数数上面共有多少个黑点。',
 S03:'高低错落的骨板排在背上，长尾巴末端还有尖尖的尾刺。',
 S04:'花瓣一样的粉白色足瓣，藏在花丛中真难被发现。',
 S05:'大脑袋配上一双短前肢，粗壮的尾巴帮它保持平衡。',
 N01:'羽毛沿着前臂展开，长尾巴在身后保持平衡。找找脚上弯弯的镰爪。',
 N21:'长毛把庞大的身体裹得严严实实。两根弯曲的象牙从长鼻两侧伸出。',
 N23:'薄薄的翅膀轻轻扇动，黄黑相间的小身子穿梭在花朵间。',
 N45:'展开双翼，明亮的蓝色从翅根向外铺开，边缘缀着细小的浅色斑点。'
}
const islands={prehistoric:'../art/islands/prehistoric.png',insect:'../art/islands/insect.png'}
const resources=[]
const copy=(path,f,sha)=>{const b=readFileSync(path);if(sha)assert.equal(hash(b),sha);writes(f,b);resources.push([f,hash(b)])}
for(const path of [...Object.values(reg.islands),...Object.values(reg.brands).flatMap(v=>[v.atlas,v.image]),...['map','album','logo','bolt','book','settings','open-album','ribbon','sky','scenes/zoo','scenes/forest','scenes/grassland','scenes/ocean'].map(x=>'assets/rc2/'+x+'.webp')]){
  copy(join(art,'textures',path.slice('assets/rc2/'.length)),path)
}
copy(join(source,'wechat-minigame/art/game-club-home.png'),'assets/ui/game-club-home.png')
const data=db.map(({id,animalId,levelId,name,category,displayOrder:n,art:assets,traits,V2,label,fingerprint},index)=>{
 assert.equal(n,index+1)
 const badge=badgeForScore(V2)
 assert.equal(label,badge.label)
 const previous=old.find(x=>x.animalId===animalId)
 if(n<126)assert.equal(previous.name,name)
 const path='assets/gallery/'+id,pixel=path+'.png'
 copy(join(src,assets.pixel.file),pixel,assets.pixel.sha256)
 let portrait='',silhouette=''
 const review=samples.includes(id)
 if(assets.hd){
   portrait=path+'-hd.png';silhouette=path+'-shadow.png'
   copy(join(src,assets.hd.file),portrait,assets.hd.sha256)
   copy(join(src,assets.shadow.file),silhouette,assets.shadow.sha256)
 }else if(review){
   const ar='../art/animals/'+id
   portrait=ar+'-hd.png';silhouette=ar+'-shadow.png'
 }
 const caption=previous?.caption||captions[id]||traits.split('·').at(-1).trim()+'。'
 assert(caption&&caption.length>3)
 return {id,animalId,levelId,name,categoryId:category,n,portrait,silhouette,pixel,badge,score:V2,caption,review,fingerprint}
})
assert.equal(data.length,175)
assert.equal(data.filter(x=>x.portrait).length,134)
const groups=Object.fromEntries(frozen.categories.map(({code,name,displayOrders})=>{assert.deepEqual(displayOrders,data.filter(a=>a.categoryId===code).map(a=>a.n));return [code,name]}))
assert.equal(Object.keys(groups).length,7)
for(const id of Object.keys(groups))assert.equal(data.filter(a=>a.categoryId===id).length,25)
assert.deepEqual(data.filter(a=>a.review).map(a=>a.n),[128,149,152,175])
{
 assert.deepEqual(['轻松','普通','困难','挑战'].map(t=>data.filter(a=>a.badge.label===t).length),[25,41,69,40])
 for(const path of [...Object.values(islands),...data.filter(a=>a.review).flatMap(a=>[a.portrait,a.silhouette])]){
   assert(existsSync(join(out,path)),path)
   resources.push([path,hash(readFileSync(join(out,path)))])
 }
}
const packed=await build({entryPoints:[fn('app.js')],bundle:true,platform:'browser',format:'iife',legalComments:'none',target:'es2020',write:false,minify:true,metafile:true})
const imports=Object.keys(Object.values(packed.metafile.outputs)[0].inputs)
for(const p of imports)assert(!/wechat-video|friend-ranking|operations-save|session\.ts|ad-config|leaderboard/.test(p),p)
writes('assets/app.js',packed.outputFiles[0].contents)
const artIndex=read(join(out,'../art/manifest.json'))
assert.equal(artIndex.indexSha256,hash(readFileSync(join(src,'reports/final-175.json'))))
const visible={animals:{},islands:{}}
for(const item of artIndex.art){
 const [x,y,w,h]=item.visible, dims=[x,y,x+w,y+h,...item.size]
 if(item.animalId){
   const c=data.find(a=>a.id===item.id)
   assert.deepEqual([c.animalId,c.n,c.fingerprint],[item.animalId,item.order,item.levelFingerprint])
   visible.animals[item.animalId]=dims
 }else visible.islands[item.id]=dims
}
writes('assets/data.js','window.ART_REVIEW='+JSON.stringify({groups,data,islands,visible})+';\n')
for(const path of ['index.html','style.css','README.md'])copy(fn(path),path)
writes('assets/manifest.json',JSON.stringify({sourceHash:hash(readFileSync(join(src,'reports/final-175.json'))),layoutOnly:false,assets:resources,imports},null,2)+'\n')
console.log(out,data.length,resources.length)
