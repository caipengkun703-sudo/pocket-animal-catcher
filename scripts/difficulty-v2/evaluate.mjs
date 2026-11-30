import assert from 'node:assert/strict';
import {measureEvidence} from '../../packages/difficulty-v2/metrics.mjs';
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';
import {num,read,write} from '../expert/art.mjs';
import {dest,original} from './review.mjs';

export const finalSampling=Object.freeze({seed:20261130,runs:1000,depth:3});
export function evaluate(level,review,options=finalSampling){
  const evidence=measureEvidence(level,review.proof,review.analysis,review.simulations,options);
  return {evidence,score:scoreV2(evidence)};
}
export function scoreOriginal(n){
  const level=original(n),review=read(dest+'baseline-v1/'+num(n)+'.json');
  const result=evaluate(level,review);
  assert.ok(Number.isFinite(result.score.value));
  write(dest+'baseline-v2/'+num(n)+'.json',result);
  return {score:result.score.value,lookahead:result.evidence.lookahead.winRate};
}
