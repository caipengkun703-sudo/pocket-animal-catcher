import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {playerRulesPlugin} from './web-rules.mjs';
import {context,transition} from '../../packages/analysis/index.mjs';
const project=playerRulesPlugin(),uri=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const transform=async name=>project.transform(await readFile('packages/core/'+name,'utf8'),'/packages/core/'+name).code;
const kernel=uri(await transform('legacy-kernel.js'));
const {createRules}=await import(uri((await transform('index.js')).replace('./legacy-kernel.js',kernel)));
const {payload}=JSON.parse(await readFile('public/expert100-v2/release.json','utf8'));
const rows=[];
for(const {level,proof} of payload.entries){
  const full=context(level),web=createRules({size:level.board.width,levelIndex:level.rules.legacyLevelIndex,seed:level.generation.seed,bondMilestones:level.rules.bondMilestones});
  for(const name of ['solve','solveLevel','validateSolution','generate','feasible'])assert.equal(web[name],undefined);
  let expected=full.initial,state=structuredClone(expected),bonds=0,visits=0;
  for(const column of proof.path){
    const ref=transition(full,expected,column);expected=ref.state;
    state=web.advanceRuntime(state,column,5);
    const slots=[...state.ss,...Array(5-state.ss.length).fill(null)];
    const result=web.activateBonds({grid:state.a,queue:state.q,slots,total:full.total,bondsActivated:state.bondsActivated,bondTrySignature:state.bondTrySignature});
    state.bondsActivated=result.bondsActivated;state.bondTrySignature=result.bondTrySignature;
    assert.deepEqual(state,expected,level.id);assert.equal(result.probeVisits,ref.probeVisits);assert.equal(result.proof,null);
    bonds+=Number(result.activated);visits+=ref.probeVisits;
  }
  assert.equal(web.outcome(state,5),'win');
  // The net uses the same viability decision as bindings, with a different budget.
  const colors=[...new Set(level.board.cells.filter(c=>c>=0))];
  const inputs=[level.board.cells,level.queue,Array(5).fill(null),colors];
  assert.deepEqual(web.findBalancedNetPlan(...inputs,web.rng(42)),full.rules.findBalancedNetPlan(...inputs,full.rules.rng(42)));
  rows.push({id:level.id,steps:proof.path.length,bonds,visits,identicalNetPlan:true});
}
assert.equal(rows.length,100);await writeFile('docs/v0250/web-rules.json',JSON.stringify({passed:true,rows},null,2));
