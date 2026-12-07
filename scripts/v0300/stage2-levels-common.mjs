import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {read,write} from '../v0251/common.mjs';

export {read,write};
export const catalog='campaign/v0300/stage2';
export const reports='docs/v0300-stage2/difficulty';
export const accepted=read('docs/v0300-stage1/difficulty-v2/metrics/summary.json').samples;
export const suffix=id=>id.slice(-3);
const active=()=>read(join(catalog,'roster.json')).animals;
export function newAnimals(){return active().filter(row=>!row.sample).sort((a,b)=>a.order-b.order);}
export function boardFor(animal){
  const directory=join('assets/zoo-stage2',animal.animalId);
  const file=['board.json','metadata.json'].map(p=>join(directory,p)).find(p=>existsSync(p)&&Array.isArray(read(p).cells));
  assert(file,'Missing produced pixels for '+animal.animalId);
  const source=read(file),{width,height,cells,palette}=source;
  assert.equal(width,animal.width);assert.equal(height,animal.height);
  assert.equal(cells.length,width*height);
  assert(Array.isArray(palette)&&palette.length===6&&new Set(palette.map(p=>p.toLowerCase())).size===6);
  assert(cells.every(c=>Number.isInteger(c)&&c>=-1&&c<=5));
  for(let c=0;c<6;c++)assert(cells.includes(c));
  return {width,height,cells,palette,file,sha256:createHash('sha256').update(readFileSync(file)).digest('hex')};
}
export function reference(target){
  const sample=accepted.find(s=>s.target===target),r=sample.versions.after.B;
  return {name:sample.name,animalId:'animal-zoo-'+sample.id,fingerprint:r.fingerprint,target:sample.target,
    score:r.scoreV1,scoreV2:r.scoreV2,random:r.policies[0].winRate,release:r.policies[1].winRate,
    remove:r.policies[2].winRate,lookahead:r.policies[3].winRate,choices:r.meanProvedWinningChoices,
    uniqueCount:r.uniqueCorrectNodes,choicesCount:r.choiceNodes,uniqueRatio:r.uniqueCorrectNodes/r.choiceNodes,
    threeRatio:r.stableSlotsExactly3/r.proofSteps,fourRatio:r.stableSlotsExactly4/r.proofSteps,
    firstUniqueRun:r.longestConsecutiveUnique,highRun:r.longestHighRun,steps:r.proofSteps,pairs:r.boundSelections};
}
export const baseSeed={A:0x3065a701,B:0x83be40c1};
export const seedFor=(animal,group)=>(baseSeed[group]+Math.imul(65537,Number(suffix(animal.animalId))))>>>0;
export const entryPath=id=>join(catalog,'levels',id+'.json');
export const proofPath=id=>join(reports,'profiles',id+'.json');
// Portrait rules in rectangle.mjs already pad transparent columns on the
// right for each step. Offline policy trials can make the same projection
// once; the signed level, solver, scoring path and shipped grid stay native.
export function policyBoard(level){
  const {width,height,cells}=level.board;
  if(width>=height)return level;
  const projected=Array(height*height).fill(-1);
  for(let row=0;row<height;row++)for(let x=0;x<width;x++)projected[row*height+x]=cells[row*width+x];
  return {...level,board:{width:height,height,cells:projected}};
}
export function pathMetrics(analysis,frames){
  const steps=frames.length-1,stats=analysis.branches,turns=frames.slice(1);
  let uniqueStreak=0,longestUnique=0;
  for(const d of analysis.decisions){uniqueStreak=d.uniqueCorrect?uniqueStreak+1:0;longestUnique=Math.max(longestUnique,uniqueStreak);}
  const choiceNodes=analysis.decisions.filter(d=>d.legalCount>=2).length;
  return {steps,choiceNodes,uniqueCount:stats.uniqueCorrectNodes,uniqueRatio:stats.uniqueCorrectNodes/Math.max(1,choiceNodes),
    choices:stats.solvableOperations/steps,longestUnique,coverage:stats.coverage,
    unknown:stats.unknownOperations,threeSteps:turns.filter(t=>t.pressure.after===3).length,
    fourSteps:turns.filter(t=>t.pressure.after===4).length,highRun:analysis.pressure.longestHighPressureRun,
    pairedSteps:turns.filter(t=>t.selected.length===2).length};
}
/** Contract each authored pair to one vertex. Columns impose a precedence graph;
 * a cycle here could block every column even with room for a double selection. */
export function acyclic(queue){
  const vertex=b=>b.bond?Math.min(b.bond,b.id):b.id;
  const forward=new Map(),inDegree=new Map();
  for(const b of queue.flat()){forward.set(vertex(b),new Set());inDegree.set(vertex(b),0);}
  for(const lane of queue)for(let i=1;i<lane.length;i++){
    const a=vertex(lane[i-1]),b=vertex(lane[i]);
    if(!forward.get(a).has(b)){forward.get(a).add(b);inDegree.set(b,inDegree.get(b)+1);}
  }
  const ready=[...inDegree].filter(([,n])=>n===0).map(([id])=>id);
  let count=0;
  while(ready.length){
    const id=ready.pop();count++;
    for(const next of forward.get(id)){inDegree.set(next,inDegree.get(next)-1);if(inDegree.get(next)===0)ready.push(next);}
  }
  return count===inDegree.size;
}
