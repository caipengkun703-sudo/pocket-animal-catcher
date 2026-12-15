// Independent card derivatives; preserve the 512-pixel inspection files and their alpha.
const fs=require('node:fs'),vm=require('node:vm'),hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex')
const home=process.env.PAC_ROOT||'D:/AnimalCatcher'
const sharp=require(process.env.PAC_SHARP||home+'/v120-stage4.3-tools/node_modules/sharp')
const base='animal-catcher-210-art-v1.2.0-final',src=home+'/'+base+'/',out=home+'/v120-stage4.3-final/'
const m=JSON.parse(fs.readFileSync(src+'art/manifest.json'))
const window={}
vm.runInNewContext(fs.readFileSync(out+'app/data.js','utf8'),{window})
const entries=[]
async function main(){
  for(const a of m.animals){
    const item=window.GALLERY.animals.find(x=>x.animalId===a.animalId)
    const size=208
    let alpha
    for(const kind of ['hd','shadow']){
      const ref=a[kind]
      const source=fs.readFileSync(src+ref.file)
      if(hash(source)!==ref.sha256)throw Error(a.id)
      const raw=await sharp(source).resize(size,size,{kernel:'lanczos3'}).ensureAlpha().raw().toBuffer()
      if(kind==='shadow'){
        const idx=raw.findIndex((c,i)=>i%4===3&&c===255)-3
        if(idx<0)throw Error(a.id)
        for(let i=0;i<raw.length;i+=4)for(let j=0;j<3;j++)raw[i+j]=raw[idx+j]
      }
      const encode=q=>sharp(raw,{raw:{width:size,height:size,channels:4}}).webp(q?{quality:q,smartSubsample:true,alphaQuality:100,effort:4}:{lossless:true,effort:4}).toBuffer()
      const file='runtime/'+a.category+'/'+a.id+'-card-'+kind+'.webp'
      let bytes,rms,edgeRms
      for(const q of kind==='shadow'?[0]:[92,97,0]){
        bytes=await encode(q)
        const data=await sharp(bytes).ensureAlpha().raw().toBuffer()
        let sum=0,n=0,edge=0,k=0
        for(let i=3;i<raw.length;i+=4){
          if(data[i]!==raw[i])throw Error('alpha '+a.id)
          if(data[i]===0)continue
          for(let j=1;j<=3;j++){
            const v=(raw[i-j]-data[i-j])*data[i]/255
            sum+=v*v;n++
            if(data[i]<255){edge+=v*v;k++}
          }
        }
        rms=Math.sqrt(sum/n)
        edgeRms=Math.sqrt(edge/k)
        if(rms<=5&&edgeRms<=5)break
      }
      const sha=hash(await sharp(bytes).extractChannel('alpha').raw().toBuffer())
      if(alpha&&alpha!==sha)throw Error('pair '+a.id)
      alpha=sha
      fs.writeFileSync(out+file,bytes)
      item[kind==='hd'?'card':'lockedCard']=file
      entries.push({id:a.id,category:a.category,kind,source:ref.file,sourceHash:ref.sha256,file,bytes:bytes.length,sha256:hash(bytes),width:size,height:size,alpha,rms,edgeRms})
    }
  }
  fs.writeFileSync(out+'app/data.js','window.GALLERY='+JSON.stringify(window.GALLERY)+'\n')
  fs.writeFileSync(out+'reports/thumbs.json',JSON.stringify(entries,null,2)+'\n')
  console.log(entries.length,entries.reduce((n,a)=>n+a.bytes,0))
}
main().catch(e=>{console.error(e);process.exitCode=1})
