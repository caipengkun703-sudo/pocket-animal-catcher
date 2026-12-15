// Create only a review candidate. The Stage 3.2 tree was copied verbatim by prepare.py.
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,readdirSync,existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {build} from 'esbuild'
import {hash,names,inspectQueue,digest,parse,encode} from '../v1320/validation.mjs'
import assert from 'node:assert/strict'
const here=dirname(fileURLToPath(import.meta.url)),dist=process.env.STAGE33_REVIEW||'D:/AnimalCatcher/v120-stage3.3-review'
const root=join(dist,'candidate-210'),old=join(root,'frozen-175')
const file=p=>readFileSync(p),read=p=>parse(file(p)),ref=f=>({file:f,sha256:hash(file(join(root,f)))})
function add(f){
 const dst=join(root,'new-35',f)
 mkdirSync(dirname(dst),{recursive:true});copyFileSync(join(here,f),dst)
 return ref('new-35/'+f)
}
const history=read(join(old,'reports/final-175.json'))
const pos={},offset=ref=>({...ref,file:'frozen-175/'+ref.file})
const levels=history.levels.map(f=>{
 pos[f.category]=(pos[f.category]||0)+1
 return {...f,categoryOrder:pos[f.category],data:offset(f.data),stats:offset(f.stats),proof:offset(f.proof),art:Object.fromEntries(Object.entries(f.art).map(([k,q])=>[k,offset(q)]))}
})
for(const f of ['order.json','catalog.json','paths/summary.json','paths/summary.csv','analysis/README.md','analysis/metrics.csv','analysis/summary.json','analysis/audit.json'])add(f)
const rows=read(join(here,'catalog.json'))
assert.equal(rows.length,35)
for(const r of rows){
 const {id,order,category}=r
 assert.equal(r.categoryOrder,++pos[category])
 const art={pixel:add('art/'+id+'.png'),matrix:add('art/'+id+'.json'),large:add('art/'+id+'-large.png')},data=add('data/'+id+'.json'),stats=add('data/'+id+'.stats.json'),proof=add('data/'+id+'.proof.json')
 const m=read(join(root,data.file)),p=read(join(root,proof.file)),s=read(join(root,stats.file)),a=read(join(root,art.matrix.file))
 assert.equal(s.solverStatus,'solved');assert.equal(r.rank,r.target)
 const evidence={}
 for(const suffix of ['A.json','B.json','A.json.gz','B.json.gz','branches.json','selection.json','calibration.json'])evidence[suffix]=add('analysis/new/'+id+'-'+suffix)
 evidence.decisions=add('paths/results/'+id+'.json')
 const {summary:decisions}=read(join(root,evidence.decisions.file)),q=inspectQueue(m)
 assert.equal(decisions.fingerprint,r.fingerprint);assert.equal(decisions.order,order)
 const pol=s.policies.map(g=>g.totals),total=k=>pol.reduce((n,t)=>n+t[k],0)
 levels.push({...r,displayOrder:order,categoryName:names[category],art,data,stats,proof,decisions,evidence,source:'stage3.3-review',
  palette:m.palette,boardSha256:digest(m.board),paletteSha256:digest(m.palette),matrixRowsSha256:hash(JSON.stringify(a.rows)),bindingsSha256:q.bindingsSha256,queueSha256:q.queueSha256,
  peak:p.peak,frames:p.frames.length,activations:p.bonds.activations.length,outcome:p.frames.at(-1).status,left:p.frames.at(-1).remainingPixels,
  simulationPressurePct:+(total('pressure')*100/5/total('steps')).toFixed(3)})
}
const categories=Object.entries(names).map(([code,name])=>({code,name,displayOrders:levels.filter(r=>r.category===code).map(r=>r.displayOrder)}))
const labels=rows=>Object.fromEntries(['轻松','普通','困难','挑战'].map(l=>[l,rows.filter(r=>r.label===l).length]))
const index={version:'V1.2.0 Stage3.3',environment:'review',production:false,baseline:history.baseline,sourceIndex:ref('frozen-175/reports/final-175.json'),displayOrderIsAuthoritative:true,categories,labels:labels(levels),newLabels:labels(rows),newTrials:280000,levels}
writeFileSync(join(root,'index.json'),encode(index))
await build({entryPoints:[join(here,'verify.mjs')],bundle:true,format:'esm',target:'node22',platform:'node',outfile:join(root,'verify-210.mjs')})
const all=readdirSync(root,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>join(f.parentPath,f.name).slice(root.length+1).replaceAll('\\','/')).filter(f=>f!=='SHA256SUMS.txt').sort()
writeFileSync(join(root,'SHA256SUMS.txt'),all.map(f=>ref(f).sha256+'  '+f+'\n').join(''))
const result=parse(execFileSync(process.execPath,[join(root,'verify-210.mjs')],{maxBuffer:4000000}))
writeFileSync(join(dist,'reports','verify-210.json'),encode(result))
const {records,...out}=result
console.log(out)
