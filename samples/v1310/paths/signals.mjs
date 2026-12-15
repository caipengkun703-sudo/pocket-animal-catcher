// Local visibility diagnostics only. These do not participate in scoring.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {context,replayPath,transition,fingerprint} from '../../../packages/analysis/index.mjs'
const url=f=>new URL(f,import.meta.url),load=f=>JSON.parse(readFileSync(url(f+'.json')))
const compare=load('../validation/comparison'),notes=[]
const csv=[['关号','配置','步','槽前','槽后','点列','三行可见队列（按列，色号×容量）','底部首段格数（依色号）','入槽球','释放球','即时去除格','合法数','可解数','唯一正确','表层最多均无解','本步实消最多均无解','已到列首但不足双槽','释放数']]
for(const row of compare.levels){
 const {id,changes,order}=row
 const both=[]
 for(const side of ['original','proposal']){
  const level=load('../'+side+'/data/'+id),proof=load('../'+side+'/data/'+id+'.proof'),report=load(side+'/'+id)
  assert.equal(await fingerprint(level),report.summary.fingerprint)
  assert.equal(proof.fingerprint,row[side].fingerprint)
  const frames=replayPath(level,proof.path).frames,{width:w,height:h}=level.board
  const list=report.turns.map((t,i)=>{
   const frame=frames[i],after=frames[i+1],{q,ss,a}=frame.state
   const top=Array(6).fill(0)
   for(let col=0;col<w;col++){
     let first=-1
     for(let j=h-1;j>=0;j--){
       const c=a[col+j*w]; if(c<0)continue
       if(first<0)first=c
       if(c!==first)break
       top[c]++
     }
   }
   const options=t.options.map(o=>{
    const selected=o.columns.map(c=>q[c-1][0])
    const room=Array(6).fill(0)
    selected.forEach(b=>room[b.c]+=b.n)
    const cue=room.reduce((n,k,c)=>n+Math.min(k,top[c]),0)
    return {key:o.key,columns:o.columns,balls:selected.map(b=>[b.id,b.c,b.n]),cue,canWin:o.status==='solvable',maxRemoved:Math.max(...o.variants.map(v=>v.removed))}
   })
   const view=q.map(col=>col.slice(0,3).map(b=>[b.id,b.c,b.n,b.bond||0]))
   const best=Math.max(...options.map(o=>o.cue))
   const misleading=best>0&&options.every(o=>o.cue!==best||!o.canWin)
   const vars=t.options.flatMap(o=>o.variants),gain=Math.max(...vars.map(v=>v.removed))
   const lure=vars.every(v=>v.removed!==gain||v.status!=='solvable')
   const filled=[...ss,...after.selected].filter(b=>!after.state.ss.some(a=>a.id===b.id))
   assert.equal(filled.length,t.released)
   const ball=b=>'#'+b.id+' 色'+b.c+'×'+b.n
   const line=arr=>arr.map(ball).join('、')
   csv.push([order,side==='original'?'原':'建议',i+1,t.before,t.after,t.column,view.map(col=>col.map(b=>b[1]+'×'+b[2]+(b[3]?'*':'')).join(' ')).join(' | '),top.join(' '),line(after.selected),line(filled),t.removed,t.legal,t.safe,+t.unique,+misleading,+lure,+t.blocked,t.released])
   return {step:i+1,column:t.column,top,view,ss:ss.map(b=>[b.id,b.c,b.n]),entered:line(after.selected),freed:line(filled),
    before:t.before,after:t.after,removed:t.removed,unique:t.unique,blocked:t.blocked,misleading,lure,options}
  })
  const swaps=changes.map(([c,i,j])=>[i,j].map(k=>{
   const ball=level.queue[c-1][k-1],visible=list.find(t=>t.view[c-1].some(e=>e[0]===ball.id)).step
   const picked=frames.find(t=>t.selected.some(b=>b.id===ball.id)).step
   const released=list.find(t=>t.freed.split('、').some(k=>k.startsWith('#'+ball.id+' '))).step
   return {c,row:k,ball,visible,picked,released}
  }))
  const parts=[[1,Math.floor(list.length/3)],[Math.floor(list.length/3)+1,Math.floor(2*list.length/3)],[Math.floor(2*list.length/3)+1,list.length]].map(([from,to])=>{
   const t=list.slice(from-1,to),alt=t.flatMap(s=>s.options).filter(o=>o.canWin).length-t.length
   return {from,to,unique:t.filter(x=>x.unique).length,release:t.filter(x=>x.freed).length,
    high:t.filter(x=>x.after>=4).length,alt,choices:t.flatMap(s=>s.options).length-t.length}
  })
  const item={id,side,summary:report.summary,swaps,parts,misleading:list.filter(x=>x.misleading).map(x=>x.step),lure:list.filter(x=>x.lure).map(x=>x.step),steps:list}
  assert.equal(item.lure.length,report.summary.deceptivelyGreedy)
  if(id==='N34'){
   const ctx=context(level),one=transition(ctx,ctx.initial,3),two=transition(ctx,one.state,3)
   assert.equal(two.status,'play')
   const checked=ctx.rules.solveLevel(two.state,{capacity:5,total:ctx.total,budget:50000})
   if(side==='original')assert.equal(checked.status,'unsolved')
   else{
    assert.equal(checked.verified,true)
    const f=replayPath(level,[3,3,...checked.path]).frames
    assert.equal(f.at(-1).status,'win')
    assert.equal(f.at(-1).remainingPixels,0)
   }
   const extract=n=>({visible:n.state.q.map(c=>c.slice(0,3)),slots:n.state.ss,remaining:n.state.a.filter(c=>c>=0).length})
   item.rightTwice={one:extract(one),two:extract(two),status:checked.status,visits:checked.visits,verified:checked.verified,cols:checked.path?[4,4,...checked.path.map(x=>x+1)]:null}
  }
  writeFileSync(url(side+'/'+id+'-signals.json'),JSON.stringify(item,null,1)+'\n')
  const {steps,...small}=item
  both.push(small)
 }
 if(id==='N34'){
  for(const k of ['one','two'])assert.deepEqual(both[0].rightTwice[k],both[1].rightTwice[k])
 }
 notes.push({id,order,original:both[0],proposal:both[1]})
}
writeFileSync(url('signals.json'),JSON.stringify(notes,null,2)+'\n')
writeFileSync(url('signals.csv'),'\ufeff'+csv.map(row=>row.map(s=>JSON.stringify(s)).join(',')).join('\r\n')+'\r\n')
console.log('proof decisions verified',csv.length-1)
