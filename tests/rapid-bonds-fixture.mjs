import {readFileSync} from 'node:fs';
import {context,transition} from '../packages/analysis/index.mjs';
import {emptyLibrary,createEntry,createProof,exportPackage} from '../packages/operations/model.mjs';

export function rapidFixture(binding=true) {
  const level=JSON.parse(readFileSync(new URL('../examples/v0237-acceptance/level-6.json',import.meta.url)));
  level.id=binding?'audit-rapid-milestone':'audit-rapid-same-color';
  level.name=binding?'快速点击绑定阈值验收':'同色先后到达验收';
  level.board.cells.fill(0);
  level.queue=[[1,2,3],[4,5,6],[7,8],[9]].map(ids=>ids.map(id=>({id,c:0,n:1})));
  level.rules.bondMilestones=binding?[.10]:[];
  return level;
}
export function oracle(level,steps){
  const ctx=context(level);
  let state=ctx.initial;
  for(const column of steps)state=transition(ctx,state,column).state;
  return state;
}
export async function temporaryPack(level){
  const library=emptyLibrary(),ctx=context(level);
  const solved=ctx.rules.solveLevel(ctx.initial,{capacity:5,total:ctx.total,budget:5000});
  if(!solved.verified)throw Error('Missing verified test fixture');
  const entry=createEntry(library,level,{animalId:library.animals[0].animalId});
  entry.proof=await createProof(entry.level,solved.path);entry.enabled=true;library.entries.push(entry);
  return exportPackage(library);
}
