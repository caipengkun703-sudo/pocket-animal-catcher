import {analyzeLevel} from '../../packages/analysis/index.mjs';
import {readFile,writeFile} from 'node:fs/promises';
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const rows=[];
for(const {animalId} of (await read('campaign/v0300/stage1/roster.json')).samples){
  const {level,proof}=await read('campaign/v0300/stage1/levels/'+animalId+'.json');
  const a=await analyzeLevel(level,{branchBudget:200,totalBudget:24000,runs:10,seed:3001},{path:proof.path});
  rows.push({id:level.id,board:[a.level.width,a.level.height],status:a.status,score:a.score,pressure:a.pressure,
    verifiedSteps:proof.path.length,replayFrames:a.replay.frames.length,coverage:a.branches.coverage});
}
await writeFile('docs/v0300-stage1/analysis.json',JSON.stringify(rows,null,2));
console.table(rows.map(r=>({id:r.id,score:r.score.value,coverage:r.coverage,status:r.status})));
