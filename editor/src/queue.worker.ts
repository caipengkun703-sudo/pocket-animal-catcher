/// <reference lib="webworker" />
import {assertPresetQueue} from '../../packages/visible-bonds/authoring.mjs';
import {rulesForLevel} from '../../packages/visible-bonds/index.mjs';
import {assertDraftLevel} from '../../packages/editor-model/index.js';
self.onmessage=(event:MessageEvent<{level:unknown}>)=>{
 try{const l=assertDraftLevel(event.data.level);if(!l.board.cells.some(c=>c>=0))throw Error('请先绘制至少一个有效像素');
 const rules=rulesForLevel(l);
 const report=rules.generate(l.board.cells,l.generation.seed+l.rules.legacyLevelIndex,l.generation.difficulty);
 assertPresetQueue(report.q);
 self.postMessage({type:'result',queue:report.q});
 }catch(error){self.postMessage({type:'error',message:error instanceof Error?error.message:String(error)});}
};
