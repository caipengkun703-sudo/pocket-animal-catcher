// Offline image audit of the packed Stage 5.2 or 5.3 files. Run after the WeChat review build.
// node scripts/v1520/art/audit.mjs <frozen-art> <reports-directory> [path-to-sharp] [--stage53]
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {prepareArt52} from './prepare.mjs'
import visuals from '../../../wechat-minigame/art/rc2/visuals.json' with {type:'json'}

const [source,reports,modulePath='sharp']=process.argv.slice(2).filter(arg=>arg!=='--stage53')
const stage53=process.argv.includes('--stage53'),stage=stage53?'53':'52'
const version=stage53?'5.3':'5.2'
assert(source && reports,'Specify the frozen Stage 4.3 art directory and report directory')
const sharp=createRequire(import.meta.url)(modulePath)
const sha=data=>createHash('sha256').update(data).digest('hex')
const read=path=>readFile(new URL('../../../'+path,import.meta.url))
const art=await read('campaign/v120-stage52-art/index.json')
const index=JSON.parse(art)
const runtime=JSON.parse(await read('wechat-minigame/generated/runtime-stage'+stage+'.json'))
const packed=path=>read('wechat-minigame/dist-stage'+stage+'/'+path)
assert.equal(JSON.parse(await packed('project.config.json')).projectname,'animal-catcher-stage'+stage+'-review')
const packages=JSON.parse(await packed('game.json')).subpackages
const groups=new Set(['assets',...packages.map(s=>s.name)])
const expected=await prepareArt52(runtime)
assert.deepEqual(expected.entries,runtime)
assert.deepEqual({...visuals.islands,...expected.islands},
  Object.fromEntries(Object.entries(index.islands).map(([k,v])=>[k,v.path])))

const manifest=await readFile(join(source,'art/manifest.json'))
assert.equal(sha(manifest),index.manifestHash)
const frozen=JSON.parse(manifest)
const animals=new Map(frozen.animals.map(row=>[row.animalId,row]))
const items=[]
for(const stage of runtime){
  const {sortOrder,categoryOrder,categoryId,levelId,animalId,name}=stage
  const row=animals.get(animalId)
  const mapping=index.byAnimalId[animalId]
  assert.equal(row.status,'approved')
  assert.deepEqual([sortOrder,categoryOrder,categoryId,levelId,name,mapping.id],
    [row.displayOrder,row.categoryOrder,row.category,row.levelId,row.name,row.id])
  assert.equal(row.hd.alphaSha256,row.shadow.alphaSha256)
  for(const [role,kind] of [['collection','hd'],['silhouette','shadow']]){
    assert.equal(mapping[role].path,stage[role])
    assert.deepEqual([row[kind].width,row[kind].height],[512,512])
    items.push({sortOrder,categoryOrder,category:categoryId,levelId,animalId,name,id:row.id,
      role,master:row[kind],texture:mapping[role]})
  }
}
for(const scene of frozen.scenes){
  const {id,name,category,status,render}=scene
  assert.equal(status,'approved')
  items.push({category,name,id,role:'island',master:render,texture:index.islands[category]})
}

// Compare the image after compositing both copies onto the same background.
// Exclude fully transparent RGB, whose values do not affect display.
async function decode(data,master){
  const {data:raw,info}=await sharp(data).raw().toBuffer({resolveWithObject:true})
  assert.deepEqual([info.width,info.height,info.channels],[master.width,master.height,4],master.file)
  return raw
}
async function verify({master,texture,...identity}){
  const {file,sha256:sourceSha256,width,height,alphaSha256,bytes:sourceBytes}=master
  const {path,sha256,mode,bytes}=texture
  const physical=path+'.bin'
  const group=path.split('/')[0]
  assert(groups.has(group),physical)
  assert.deepEqual([file,sourceSha256,width,height,alphaSha256],
    [texture.source,texture.sourceSha256,texture.width,texture.height,texture.alphaSha256])
  const [input,output]=await Promise.all([readFile(join(source,file)),packed(physical)])
  assert.deepEqual([input.length,sha(input)],[sourceBytes,sourceSha256],file)
  assert.deepEqual([output.length,sha(output)],[bytes,sha256],physical)
  assert.equal(output.toString('ascii',0,4),'RIFF')
  assert.equal(output.toString('ascii',8,12),'WEBP')
  if(mode==='original')assert(input.equals(output),physical)
  else assert(expected.images.get(physical)?.equals(output),physical)
  const [a,b]=await Promise.all([decode(input,master),decode(output,master)])
  const alpha=Buffer.alloc(width*height)
  let visible=0,edge=0,totalSq=0,edgeSq=0,max=0
  for(let p=0;p<a.length;p+=4){
    if(a[p+3]!==b[p+3])assert.fail(physical+' alpha mismatch at pixel '+(p/4))
    const opacity=b[p+3]
    alpha[p/4]=opacity
    if(!opacity)continue
    visible++
    if(opacity<255)edge++
    for(let color=p;color<p+3;color++){
      const diff=Math.abs(b[color]-a[color])*opacity/255
      totalSq+=diff*diff
      if(opacity<255)edgeSq+=diff*diff
      if(diff>max)max=diff
    }
  }
  assert(visible>0 && visible<width*height,physical)
  assert.equal(sha(alpha),alphaSha256,physical)
  const rms=Math.sqrt(totalSq/(3*visible))
  const edgeRms=edge?Math.sqrt(edgeSq/(3*edge)):0
  if(mode==='lossless'||mode==='original')assert.equal(max,0,physical)
  assert(rms<=4 && edgeRms<=4.2,physical)
  return {...identity,width,height,source:file,sourceBytes,sourceSha256,group,physical,mode,bytes,sha256,
    alphaSha256,alphaDifferences:0,visible,edge,rms:+rms.toFixed(5),edgeRms:+edgeRms.toFixed(5),max:+max.toFixed(5)}
}
const rows=[]
for(let i=0;i<items.length;i+=4)rows.push(...await Promise.all(items.slice(i,i+4).map(verify)))
assert.equal(rows.length,427)
for(const key of ['source','sourceSha256','physical','sha256']){
  assert.equal(new Set(rows.map(row=>row[key])).size,427,key)
}
const pairsHash=sha(rows.map(row=>row.sourceSha256+' '+row.sha256).sort().join('\n'))
assert.equal(pairsHash,'d593c2c93bcebb5c572aa873dec63910a7f4344d6d074af00a7e76e24270b0da')
const sum=(items,key)=>items.reduce((acc,row)=>acc+row[key],0)
const largest=(items,key)=>items.reduce((best,row)=>row[key]>best[key]?row:best)
const countBy=(items,field)=>items.reduce((counts,row)=>{
  const k=row[field]
  counts[k]=(counts[k]??0)+1
  return counts
},{})
const roles={}
for(const role of ['collection','silhouette','island']){
  const set=rows.filter(row=>row.role===role)
  roles[role]={images:set.length,originalBytes:sum(set,'sourceBytes'),bytes:sum(set,'bytes'),
    modes:countBy(set,'mode'),maxRms:largest(set,'rms').rms,maxEdgeRms:largest(set,'edgeRms').edgeRms}
}
const grouped={}
for(const group of groups){
  const set=rows.filter(row=>row.group===group)
  grouped[group]={images:set.length,bytes:sum(set,'bytes'),categories:countBy(set,'category')}
}
const summary={
  checkedAt:new Date().toISOString(),node:process.version,sharp:sharp.versions.sharp,webp:sharp.versions.webp,
  artBaseline:frozen.baseline,manifestHash:sha(manifest),localIndexHash:sha(art),pairsHash,
  totalImages:rows.length,originalBytes:sum(rows,'sourceBytes'),bytes:sum(rows,'bytes'),
  newBytes:sum(rows.filter(row=>row.mode!=='original'),'bytes'),
  alphaPixels:rows.reduce((n,row)=>n+row.width*row.height,0),alphaDifferences:sum(rows,'alphaDifferences'),
  roles,grouped
}
console.log(summary)
await mkdir(reports,{recursive:true})
const save=(file,data)=>writeFile(join(reports,file),data)
await save('art-audit.json',JSON.stringify({summary,rows},null,2)+'\n')
const columns=['sortOrder','categoryOrder','category','levelId','animalId','name','id','role','width','height',
  'source','sourceBytes','sourceSha256','group','physical','mode','bytes','sha256','alphaSha256','alphaDifferences',
  'visible','edge','rms','edgeRms','max']
const csvLine=values=>values.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(',')
await save('art-manifest.csv','\uFEFF'+[csvLine(columns),...rows.map(row=>csvLine(columns.map(k=>row[k])))].join('\r\n')+'\r\n')

const fmt=value=>value.toLocaleString('en-US')
const visiblePeak=largest(rows,'rms')
const edgePeak=largest(rows,'edgeRms')
const names={collection:'高清原画',silhouette:'未解锁剪影',island:'分类浮岛'}
const roleRows=Object.entries(roles).map(([key,r])=>[
  names[key],r.images,fmt(r.originalBytes),fmt(r.bytes),r.maxRms.toFixed(3),r.maxEdgeRms.toFixed(3)
])
const packageRows=Object.entries(grouped).map(([key,r])=>[
  key,Object.keys(r.categories).map(id=>frozen.scenes.find(s=>s.category===id).name).join('、'),r.images,fmt(r.bytes)
])
const table=rows=>rows.map(cells=>'| '+cells.join(' | ')+' |').join('\n')
await save('art.md',[
  '# Stage '+version+' 图鉴与浮岛验收',
  '',
  '**210 组原画和剪影、7 座浮岛全部通过文件与图像检查。** 从本地验收构建的 dist-stage'+stage+' 逐张读取 427 份文件，与 Stage 4.3 冻结母版及运行副本记录核对。图像文件共 '+fmt(summary.bytes)+' 字节，约 '+(summary.bytes/1048576).toFixed(2)+' MiB。所有原件与运行副本均保持原始宽高。',
  '',
  '[逐项文件对应表](art-manifest.csv) · [逐图检查记录](art-audit.json)',
  '',
  '## 如何对应动物与关卡',
  '',
  '按 runtime-stage'+stage+'.json 中的 animalId 查找冻结清单，逐项核对关卡 ID、全局关号、名称、分类键、类内顺序和资源 ID。每条记录有一张高清原画和一张剪影，均为 512 × 512。五个历史 sample ID 保持原值。浮岛按分类键对应。427 个打包路径和 427 个运行文件摘要分别唯一。',
  '',
  '本次使用 Stage 4.3 的 '+frozen.baseline+'，美术清单 SHA-256 为 '+summary.manifestHash+'。逐项读取冻结原件与实际运行文件，用 SHA-256 复核内容，并将 427 对摘要排序后比对 Stage 4.3 运行副本记录。全部一致。表中 source 为冻结基线内的相对路径，physical 为小游戏打包相对路径。剪影与原画的对应关系可按 animalId 筛选。',
  '',
  '## 透明度与色差',
  '',
  '| 类型 | 张数 | 原件字节 | 运行字节 | 可见区最高均方根误差 | 边缘最高均方根误差 |',
  '|---|---:|---:|---:|---:|---:|',table(roleRows),
  '',
  '- 以 Node '+summary.node+'、sharp '+summary.sharp+'、libwebp '+summary.webp+' 解码原件及打包文件，逐像素比较 '+fmt(summary.alphaPixels)+' 个透明度值，差异为零。210 组原画与剪影的透明度摘要也逐对一致。所有剪影的可见 RGB 色值与母版一致。',
  '- 原画采用 WebP 质量 96 共 '+roles.collection.modes.q96+' 张、质量 100 共 '+roles.collection.modes.q100+' 张、无损共 '+roles.collection.modes.lossless+' 张。210 张剪影使用无损编码。史前世界与昆虫王国两座 966 × 627 浮岛采用质量 96。其余五座直接复用经过字节核对的 RC2 文件。',
  '- 各 RGB 通道的差值乘以透明度比例后计算均方根误差，色值范围为 0–255。可见区包含所有非全透明像素，边缘仅计半透明像素。沿用 Stage 4.3 的 4.0 和 4.2 两项上限。可见区最高值来自第 '+visiblePeak.sortOrder+' 关'+visiblePeak.name+'，边缘最高值来自第 '+edgePeak.sortOrder+' 关'+edgePeak.name+'。本项只验证打包图像，微信真机的解码与屏幕显示效果另行确认。',
  '',
  '## 图片分布',
  '',
  '主包沿用五座既有浮岛，另放小鸡、赤狐、狮子的原画和剪影。其余按分类放入普通分包。动物园与昆虫王国分别按类内顺序 1–15 和 16–30 分成两包。两座新岛各随本类首包。以下仅统计这 427 张图片，未计入脚本、音频和其他界面资源。',
  '',
  '| 目录 | 对应分类或浮岛 | 图片数 | 图片字节 |','|---|---|---:|---:|',table(packageRows),
  '',
  '## 离线复核',
  '',
  '先生成本地 Stage '+version+' 验收构建。将以下路径换为本机实际目录。前一条命令只在内存中重现压缩结果并比较已保存文件。后一条读取构建目录中的实际图片，重新生成本报告与逐项记录。日常构建直接读取已校验的运行副本，无需图像编码器。',
  '',
  '    node scripts/v1520/art/rebuild.mjs "<美术冻结目录>" "<sharp 模块目录>" --check',
  '    node scripts/v1520/art/audit.mjs "<美术冻结目录>" "<报告目录>" "<sharp 模块目录>"'+(stage53?' --stage53':''),
  ''
].join('\n'))
