// Review an isolated pilot. Copy only selected completed artifacts.
import assert from 'node:assert/strict';
import {parse,folder,save} from './common.mjs';
import {readFileSync,copyFileSync,existsSync} from 'node:fs';
import {verifyProof} from '../../../packages/operations/model.mjs';
import {replayPath} from '../../../packages/analysis/index.mjs';
const temp='node_modules/.v1220-candidates';
assert.equal(folder,'samples/v1220');
function describe(s,old){
 const [a,b,c,d]=s.policies.map((p,i)=>Math.round((p.winRate-old.policies[i].winRate)*10000)/100);
 const score2=x=>x.groups.reduce((t,g)=>t+g.scoreV2,0)/2;
 const rank=Math.abs(s.score-old.score)+Math.abs(score2(s)-score2(old))+Math.abs(d)*.42+Math.abs(b)*.23+Math.abs(a)*.1+Math.abs(c)*.1;
 const delta=f=>Math.round(1000*s.policies.reduce((t,p,i)=>t+p[f]-old.policies[i][f],0)/4)/1000;
 return {fingerprint:s.fingerprint,v1:s.score,v2:score2(s),deltaWin:[a,b,c,d],deltaActivations:delta('averageActivations'),deltaPairs:delta('averagePairs'),high:s.metrics.highRun,unique:s.metrics.longestUnique,unknown:s.metrics.unknown,steps:s.steps,rank:+rank.toFixed(2),
   clean:b>=-10&&d>=-10&&s.steps<=1.25*old.steps&&!s.metrics.unknown&&s.metrics.longestUnique<old.metrics.longestUnique+4&&
   !(s.metrics.highRun>=4&&s.metrics.highRun>=old.metrics.highRun+3&&(s.order<=25||old.score<=35||old.policies[1].winRate>=.25))};
}
const json=p=>JSON.parse(readFileSync(temp+'/'+p+'.json','utf8'));
const ids=process.argv.slice(2),apply=process.env.V1220_ADOPT==='yes';
for(const id of ids){
 const key='data/new/'+id;
 if(!existsSync(temp+'/'+key+'.stats.json')){console.log(id,'pending');continue;}
 const initial=parse(key+'.stats'),baseline=parse('data/old/'+id+'.stats'),next=json(key+'.stats'),trial=json(key),proof=json(key+'.proof');
 assert.equal(initial.frozen,false);assert.equal(baseline.frozen,false);
 assert.equal(trial.id,baseline.levelId);assert.equal(next.fingerprint,proof.fingerprint);
 assert(await verifyProof({level:trial,proof}));assert.equal(replayPath(trial,proof.path).frames.at(-1).remainingPixels,0);
 assert.deepEqual(next.groups.map(g=>g.seed),initial.groups.map(g=>g.seed));
 const before=describe(initial,baseline),after=describe(next,baseline),old=describe(baseline,baseline);
 console.log(id,before.clean,before.rank,after.clean,after.rank,[old.v1,after.v1],after.deltaWin,after.high,after.unique,after.deltaActivations,after.deltaPairs);
 if(apply&&before.fingerprint!==after.fingerprint){
   assert(after.clean);
   const files=[key+'.json',key+'.proof.json',key+'.stats.json',...['-calibration.json','-branches.json','-A.json','-B.json','-A.json.gz','-B.json.gz'].map(ext=>'analysis/new/'+id+ext)];
   for(const k of files)assert(existsSync(temp+'/'+k),k);
   for(const k of files)copyFileSync(temp+'/'+k,folder+'/'+k);
   save('analysis/new/'+id+'-revision',{id,old,before,after,selectedFingerprint:next.fingerprint});
 }
}
