import {runJobs} from './jobs.mjs';
import {selectionPolicy} from './selection.mjs';
import {num,read,exists,write} from '../expert/art.mjs';
import {dest} from './review.mjs';
import {trialDir} from './optimize.mjs';
const baseline=Array.from({length:100},(_,i)=>({n:i+1,...read(dest+'baseline-v2/'+num(i+1)+'.json')}));
const criteria=selectionPolicy(baseline);
write(dest+'selection-policy.json',criteria);
const ordinary=criteria.filter(r=>r.selected&&r.n!==100).map(r=>r.n);
const focus=[4,5,11,12,13,14];
const best=n=>exists(trialDir+'best/'+num(n)+'.json')?read(trialDir+'best/'+num(n)+'.json').result.score:baseline[n-1].score;
const jobs=Number(process.env.CONTENT_JOBS??5);
for(let round=0;round<3;round++){
  const nums=round<2?ordinary:ordinary.filter(n=>focus.includes(n)||best(n).unrounded<baseline[n-1].score.unrounded+1.5);
  await runJobs([100,...nums],'tune',jobs,{round});
}
// Use the same published V2 configuration for the finale and all competitors.
// A first place by less than one rounded score point is treated as a tie in the UI.
for(let round=3;round<24;round++){
  const others=Math.max(...baseline.slice(0,-1).map(r=>best(r.n).value));
  if(best(100).value>others)break;
  await runJobs([100],'tune',1,{round,attempts:240,shortlist:8});
}
