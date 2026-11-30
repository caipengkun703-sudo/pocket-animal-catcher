import {runJobs} from './jobs.mjs';
import {num,read,exists} from '../expert/art.mjs';
import {dest} from './review.mjs';
import {trialDir} from './optimize.mjs';
const selected=read(dest+'selection-policy.json').filter(s=>s.selected&&s.n!==100);
for(let round=3;round<9;round++){
  const missing=selected.filter(s=>!exists(trialDir+'best/'+num(s.n)+'.json')).map(s=>s.n);
  if(!missing.length)break;
  await runJobs(missing,'tune',3,{round,attempts:210,shortlist:7});
}
