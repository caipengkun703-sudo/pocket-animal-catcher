import {names,ids,parse,save} from './common.mjs';
import {readOfficialEntries} from '../../../scripts/v0300/stage2-content.mjs';
import {replayPath,pressureMetrics} from '../../../packages/analysis/index.mjs';
import {verifyProof} from '../../../packages/operations/model.mjs';
import {pixelStats} from '../../../packages/editor-model/index.js';
import assert from 'node:assert/strict';
const entries=await readOfficialEntries(),roster=[];
for(const [i,id] of ids.entries()){
 const name=names[i],match=entries.filter(e=>e.name.split(' · ').at(-1)===name);
 assert.equal(match.length,1);
 const e=match[0],{level,proof,animalId,levelId,sortOrder:order,version}=e;
 assert(await verifyProof(e));
 const {frames}=replayPath(level,proof.path),m=pressureMetrics(frames),info=pixelStats(level);
 save('data/old/'+id,level);
 save('data/old/'+id+'.proof',{...proof,frames,ad:false,rescue:false,steps:m.steps,remainingPixels:0,peak:m.allocationPeak});
 const item={id,name,order,version,animalId,levelId,internalOrder:level.order,oldHash:proof.fingerprint,oldPixels:info.total,oldBalls:info.balls,oldSteps:m.steps,pairs:m.doubleSlotChoices,high:m.highPressureRatio};
 roster.push(item);console.log(id,order,name,info.total,info.balls,m.steps,m.doubleSlotChoices,m.highPressureRatio);
}
save('analysis/roster',roster);
