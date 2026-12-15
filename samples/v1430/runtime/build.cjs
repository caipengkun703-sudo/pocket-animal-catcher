// Transcode copies only. Requires sharp 0.34.5. Baseline inputs are read-only.
const fs=require('node:fs'),path=require('node:path'),hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex')
const home=process.env.PAC_ROOT||'D:/AnimalCatcher'
const sharp=require(process.env.PAC_SHARP||home+'/v120-stage4.3-tools/node_modules/sharp')
const base='animal-catcher-210-art-v1.2.0-final', src=home+'/'+base+'/',out=home+'/v120-stage4.3-final/'
const m=JSON.parse(fs.readFileSync(src+'art/manifest.json'))
const old=home+'/v120-stage4.2-review/'
const d=fs.readFileSync(old+'data.js','utf8'), prev=JSON.parse(d.slice(d.indexOf('{'),d.lastIndexOf('}')+1))
const caps=new Map(prev.animals.map(a=>[a.animalId,a]))
function write(p,b){fs.mkdirSync(path.dirname(out+p),{recursive:true});fs.writeFileSync(out+p,b)}
const images=[]
const raw=b=>sharp(b).toColourspace('srgb').ensureAlpha().raw().toBuffer()
function delta(a,b){
  if(a.length!==b.length)throw Error('size')
  let sum=0,n=0,edge=0,k=0,max=0
  for(let i=3;i<a.length;i+=4){
    if(a[i]!==b[i])throw Error('alpha mismatch')
    if(!a[i])continue
    for(let j=1;j<=3;j++){
      const v=Math.abs(a[i-j]-b[i-j])*a[i]/255
      n++;sum+=v*v;max=Math.max(max,v)
      if(a[i]<255){edge+=v*v;k++}
    }
  }
  const r=x=>+x.toFixed(3)
  return {visiblePSNR:sum===0?null:r(10*Math.log10(255*255*n/sum)),rms:r(Math.sqrt(sum/n)),edgeRms:k?r(Math.sqrt(edge/k)):0,max:r(max)}
}
async function encode(id,category,ref,kind){
  const b=fs.readFileSync(src+ref.file)
  if(hash(b)!==ref.sha256)throw Error(ref.file)
  let dest=base+'/'+ref.file,bytes=b,mode='original'
  const a=await raw(b)
  let metrics=delta(a,a)
  if(!ref.file.endsWith('.webp')){
    for(const q of (kind==='shadow'?[0]:[96,100,0])){
      const opts=q?{quality:q,alphaQuality:100,smartSubsample:true,effort:5}:{lossless:true,effort:5}
      const trial=await sharp(b).webp(opts).toBuffer()
      const t=delta(a,await raw(trial))
      if(t.rms>4.0||t.edgeRms>4.2||(!q&&t.rms>0))continue
      if(trial.length<b.length){
        bytes=trial;metrics=t;mode=q?'q'+q:'lossless'
        dest='runtime/'+category+'/'+id+'-'+kind+'.webp'
        write(dest,bytes)
      }
      break
    }
  }
  images.push({id,category,kind,source:ref.file,sourceHash:ref.sha256,file:dest,sha256:hash(bytes),original:b.length,bytes:bytes.length,mode,alphaMatches:true,...metrics})
  return dest
}
async function main(){
  const animals=[],groups=[]
  for(const s of m.scenes){
    const g=prev.groups.find(g=>g.id===s.id)
    groups.push({id:s.id,name:m.animals.find(a=>a.category===s.id).categoryName,short:['家养','森林','草原','海洋','动物园','史前','昆虫'][groups.length],scene:s.name,island:await encode(s.id,s.id,s.render,'island')})
  }
  for(const a of m.animals){
    const c=caps.get(a.animalId)
    if(!c||c.name!==a.name||c.group!==a.category||c.levelId!==a.levelId||c.n!==a.displayOrder||!c.caption)throw Error(a.id)
    const hd=await encode(a.id,a.category,a.hd,'hd')
    const shadow=await encode(a.id,a.category,a.shadow,'shadow')
    animals.push({animalId:a.animalId,levelId:a.levelId,name:a.name,n:a.displayOrder,pos:a.categoryOrder,group:a.category,caption:c.caption,hd,shadow})
  }
  for(const f of ['sky.webp','open-album.webp'])write('art/ui/'+f,fs.readFileSync(old+'art/ui/'+f))
  write('app/data.js','window.GALLERY='+JSON.stringify({animals,groups})+'\n')
  write('reports/runtime.json',JSON.stringify({engine:sharp.versions,images},null,2)+'\n')
  console.log(groups,images.length,images.reduce((x,a)=>x+a.bytes,0))
}
main().catch(e=>{console.error(e);process.exitCode=1})
