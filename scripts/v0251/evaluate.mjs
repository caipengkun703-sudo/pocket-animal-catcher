import assert from 'node:assert/strict';
import {existsSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {measureEvidence} from '../../packages/difficulty-v2/metrics.mjs';
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';
import {verifyProof} from '../../packages/operations/model.mjs';
import {base,read,write,stem,digest,simulatePolicies,SEEDS,derived,invariant,targets} from './common.mjs';
const n=Number(process.argv[2]),key=stem(n),opt=parseArgs({args:process.argv.slice(3),options:{group:{type:'string',default:'search'},sources:{type:'string',default:'search,refinement'},limit:{type:'string',default:'5'}}}).values;
assert.ok(n>=1&&n<=100);
const dir='campaign/v0251/',entry=base[n-1],group=opt.group,seed=derived(SEEDS[group],n);
assert.ok(Object.hasOwn(SEEDS,group));
let finalists=[];
if(group==='holdout'){
  const frozen=read(dir+'stage1/selection.json'),selected=frozen.selected.find(r=>r.n===n);
  if(!selected)throw Error('Level is outside frozen release selection');
  const option=read(selected.source);assert.equal(digest(option.level),selected.fingerprint);finalists=[{option,source:selected.source}];
}else{
  for(const path of opt.sources.split(',')){
    const folder=join(dir,path,key);
    if(!existsSync(folder))continue;
    for(const f of readdirSync(folder).filter(f=>/^candidate-\d+\.json$/.test(f))){const source=join(folder,f).replaceAll('\\','/');finalists.push({option:read(source),source});}
  }
  const bounds=targets(n),gap=(v,[lo,hi])=>Math.max(0,lo-v,v-hi);
 const rates=[.90,.85,.80,.76,.88,.72,.67,.63,.57,.72];
 const scores=[16,18,20,22,17,22,24,26,27,22];
 function rank({screen}){
   const s=screen.score.value??100,r=screen.rate;
   return 3*gap(s,bounds.score)+140*gap(r,bounds.rate)+.35*Math.abs(s-(scores[n-1]??(bounds.score[0]+bounds.score[1])/2))+
      13*Math.abs(r-(rates[n-1]??(bounds.rate[0]+bounds.rate[1])/2))+(n<=3?.2:0)*screen.earlyWrong;
 }
 const seen=new Set();
  finalists=finalists.sort((a,b)=>rank(a.option)-rank(b.option)).filter(({option})=>{
    if(seen.has(option.proof.fingerprint))return false;seen.add(option.proof.fingerprint);return true;
  }).slice(0,Number(opt.limit));
}
if(!finalists.length)throw Error('No verified finalists');
for(const {option,source} of finalists){
  const {level,proof,analysis}=option;
  invariant(entry.level,level);await verifyProof({level,proof});
  const file=dir+'audits/'+group+'/'+key+'/'+proof.fingerprint+'.json';
  if(existsSync(file)){const cached=read(file);if(cached.seed===seed&&cached.source===source&&cached.evidence.lookahead.runs===1000)continue;}
  const policies=simulatePolicies(level,seed,1000);
  const evidence=measureEvidence(level,proof,analysis,policies,{seed,runs:1000,depth:3});
  const score=scoreV2(evidence);
  write(file,{n,source,fingerprint:proof.fingerprint,seed,score,evidence});
  console.log(group,n,proof.fingerprint.slice(0,8),score.value,policies[1].winRate);
}
