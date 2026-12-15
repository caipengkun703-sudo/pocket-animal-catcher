// 1-based display coordinates. Proposed levels never replace an input.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs'
import {fingerprint} from '../../../packages/analysis/index.mjs'
const at=f=>new URL(f,import.meta.url),read=f=>JSON.parse(readFileSync(at(f)))
const plan=read('choices.json'),targets=['N16','N17','N30','N34','N35','N04','N07']
mkdirSync(at('../proposal/data/'),{recursive:true})
for(const id of process.argv.slice(2)){
 assert(targets.includes(id))
 const x=read('../../v1300/data/'+id+'.json'),version=structuredClone(x)
 assert.equal(await fingerprint(x),read('../../v1300/data/'+id+'.proof.json').fingerprint)
 for(const [c,i,j] of plan[id]){
  const queue=version.queue[c-1],a=queue[i-1],b=queue[j-1]
  assert(!a.bond&&!a.pendingBond&&!b.bond&&!b.pendingBond&&a.c!==b.c)
  queue[i-1]=b;queue[j-1]=a
  console.log(id,c,i,j,a.id,x.palette[a.c],a.n,b.id,x.palette[b.c],b.n)
 }
 assertLevel(version)
 assert.deepEqual({...version,queue:x.queue},x)
 const sorted=q=>q.slice().sort((a,b)=>a.id-b.id)
 for(let k=0;k<4;k++)assert.deepEqual(sorted(version.queue[k]),sorted(x.queue[k]))
 writeFileSync(at('../proposal/data/'+id+'.json'),JSON.stringify(version,null,2)+'\n')
}
