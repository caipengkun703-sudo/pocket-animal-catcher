import {readFileSync,writeFileSync} from 'node:fs';
import {assertLevel} from '../packages/level-format/index.js';
import {createRules} from '../packages/core/index.js';
const manifest=JSON.parse(readFileSync(new URL('../levels/index.json',import.meta.url)));
const results=[];
for(const entry of manifest.levels){
 const l=assertLevel(JSON.parse(readFileSync(new URL('../levels/'+entry.file,import.meta.url))));
 const rules=createRules({size:l.board.width,levelIndex:l.rules.legacyLevelIndex,seed:l.generation.seed,bondMilestones:l.rules.bondMilestones});
 const initial={a:l.board.cells,q:l.queue,ss:[]};
 const result=rules.solveLevel(initial,{budget:12000,capacity:5,total:l.board.cells.filter(v=>v>=0).length});
 results.push({id:l.id,...result});console.log(l.id,result.status,result.visits,result.path?.length);
}
writeFileSync(new URL('../docs/solver-report.json',import.meta.url),JSON.stringify({scope:'runtime-with-dynamic-bonds-no-tools',budget:12000,results},null,2)+'\n');
if(results.some(r=>r.status!=='solved'))process.exitCode=1;
