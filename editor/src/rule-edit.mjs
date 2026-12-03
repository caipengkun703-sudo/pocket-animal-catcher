import {assertDraftLevel,clone} from '../../packages/editor-model/index.js';
export function defaultMilestones(index){return index<3?[]:index===3?[.25,.5]:[.25,.5,.7];}
export function editRules(level,patch){const next=clone(level);if(patch.percentages!==undefined){if(!Array.isArray(patch.percentages)||patch.percentages.some(x=>typeof x!=='number'||!Number.isFinite(x)))throw Error('请输入有效百分比');next.rules.bondMilestones=patch.percentages.map(x=>x/100);}if(patch.legacyLevelIndex!==undefined)next.rules.legacyLevelIndex=patch.legacyLevelIndex;if(patch.seed!==undefined)next.generation.seed=patch.seed;assertDraftLevel(next);if(next.rules.legacyLevelIndex===0&&next.queue.flat().some(b=>b.n>8))throw Error('首关规则容量不得超过8');delete next.referenceSolution;return next;}
import {canActivateDiagonal,canActivatePositions,isDiagonalPreset,DIAGONAL_BOND_POLICY} from '../../packages/visible-bonds/policy.mjs';
export function bondPairs(queue,policy=DIAGONAL_BOND_POLICY){
 const positions=new Map(),pairs=[];
 for(const [column,balls] of queue.entries())for(const [row,ball] of balls.entries())positions.set(ball.id,{ball,column,row});
 for(const a of positions.values()){
  if(a.ball.bond===undefined)continue;
  const b=positions.get(a.ball.bond);
  const distance=b?Math.abs(a.column-b.column)+Math.abs(a.row-b.row):Infinity;
  const diagonal=policy===DIAGONAL_BOND_POLICY;
  const valid=!!b && a.column!==b.column && b.ball.bond===a.ball.id && (diagonal?isDiagonalPreset(a,b):distance<=3);
  pairs.push({id:a.ball.id,c:a.column,r:a.row,mateId:a.ball.bond,distance,valid,
    visible:valid&&(diagonal?canActivateDiagonal(a,b):canActivatePositions(a,b))});
 }
 return pairs;
}
