// Extra cross-checks only. These repeat selected rows of the paired set and
// MUST NOT be counted as additional trials. Run independently per batch.
import {parse,save,folder} from './common.mjs';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {STRATEGIES,context,simulateTrial} from '../../../packages/analysis/index.mjs';
import assert from 'node:assert/strict';
const hash=buf=>createHash('sha256').update(buf).digest('hex');
const stock=readFileSync('packages/difficulty-v2/metrics.mjs','utf8');
// Passive capture only. The native search, including its original cache,
// state key, tie breaking, matrix shape and all transitions, runs unmodified.
const source=stock.replace("'../analysis/index.mjs'","'"+new URL('../../../packages/analysis/index.mjs',import.meta.url).href+"'")
 .replace('policiesSeen.add(path);','policiesSeen.add(path);paths.push(path);')+'\nexport const paths=[];';
const native=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const indices=[0,1,2,3,499,999];
const batch=Number(process.argv[2]);
assert(batch>=1&&batch<=5);
const checked=[],seen=new Set();
for(const {id,order,frozen} of parse('analysis/roster')){
 if(frozen||Math.ceil(order/25)!==batch)continue;
 const old=parse('data/old/'+id+'.stats'),newer=parse('data/new/'+id+'.stats');
 assert.deepEqual(old.groups.map(g=>g.seed),newer.groups.map(g=>g.seed));
 for(const side of ['old','new']){
   const level=parse('data/'+side+'/'+id),ctx=context(level);
   const s=side==='old'?old:newer;
   for(const {group,traceSha256,seed} of s.groups){
     const data=readFileSync(folder+'/analysis/'+side+'/'+id+'-'+group+'.json.gz');
     assert.equal(hash(data),traceSha256);
     const t=JSON.parse(gunzipSync(data));assert.equal(t.fingerprint,s.fingerprint);
     assert.equal(seed,t.seed);
     if(side==='old')for(const row of t.traces.flat()){
       assert(!seen.has(row.seed));seen.add(row.seed);
     }
     const vectors=[];
     for(const [k,strategy] of STRATEGIES.entries()){
       for(const i of indices){
         const row=t.traces[k][i],nativePlay=simulateTrial(ctx,strategy,row.seed);
         assert.equal(nativePlay.path.join(''),row.path);
         assert.equal(nativePlay.status,row.remaining?'lose':'win');
         vectors.push(row.path);
       }
     }
     native.paths.length=0;
     // Arithmetic seed offset selects rows directly without advancing other trials.
     for(const i of [0,499,999])native.simulateLookahead(level,{seed:(seed+Math.imul(i,2654435761))>>>0,runs:i===0?4:1,depth:3});
     assert.deepEqual(native.paths,indices.map(i=>t.traces[3][i].path));
     vectors.push(...native.paths);
     checked.push({id,side,group,seed,traceSha256,matches:vectors.length,pathsSha256:hash(JSON.stringify(vectors))});
   }
 }
 console.log(id,'native idiom ok',indices.length*16);
}
assert.equal(seen.size,[0,21,23,24,23,24][batch]*8000);
save('analysis/audit-'+batch,{batch,nativeSourceSha256:hash(stock),zeroBasedIndices:indices,
   uniquePairedSeeds:seen.size,duplicatedTrialsExcluded:checked.reduce((s,r)=>s+r.matches,0),checked});
