import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {rulesForLevel,initialQueue} from '../packages/visible-bonds/index.mjs';
import {assertLevel} from '../packages/level-format/index.js';
import {initialRuntime} from '../packages/runtime-rescue/index.mjs';

// Exercise the actual client entry functions with an isolated DOM/economy port.
// This verifies their async orchestration; it is not a browser acceptance test.
const source=readFileSync(new URL('../game/game.js',import.meta.url),'utf8');
const tree=ts.createSourceFile('game.js',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
function declaration(name){const node=tree.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name);assert.ok(node,`Missing ${name}`);return node.getText(tree);}
const functions=declaration('startBase')+'\n'+declaration('start');
const original=JSON.parse(readFileSync(new URL('../examples/v0236-acceptance/level-1.json',import.meta.url)));

function harness({official=false,existing=null,confirm=true}={}){
  const nodes=new Map(),calls={render:0,generate:[],begin:[],finish:[],errors:[],clear:0,restored:[],pump:0};
  const node=id=>{if(!nodes.has(id))nodes.set(id,{hidden:false,value:'2',classList:{remove(){},add(){}},remove(){}});return nodes.get(id);};
  const fixture=structuredClone(original),generated=structuredClone(original.queue).reverse();
  const context={structuredClone,rulesForLevel,initialQueue,console,Set,Promise,
    levelData:[fixture],palettes:[fixture.palette],campaign:official?{access:()=>true,reset(){}}:null,
    isOfficial:official,operationPending:false,seed:20261124,difficulty:2,usedTools:false,
    animationAudit:{},busy:false,level:0,capturePriorityCounter:0,N:3,rules:null,grid:null,total:0,
    report:null,bondsActivated:0,bondTrySignature:'',freshBondIds:new Set(),queue:null,slots:null,
    rescueSlots:[null,null],completedBalls:[],extraMode:0,grabMode:false,netBusy:false,undoHistory:[],pendingAd:null,
    active:0,arrivals:0,pressureLevel:0,done:false,highlight:false,hintIndex:-1,
    $:node,clearMotion(){calls.clear++;},render(){calls.render++;},stopHomeMusic(){},
    restoreState(state){calls.restored.push(structuredClone(state));},pump(){calls.pump++;},
    confirmChallenge:async()=>confirm,window:{scrollTo(){}},document:{querySelectorAll:()=>[],querySelector:()=>node('main'),body:{classList:{add(){}}}},
    generate(grid,seed,difficulty){calls.generate.push({seed,difficulty});return {q:structuredClone(generated)};}
  };
  context.economy={busy:false,session:existing,
    async begin(index,testLevel){
      calls.begin.push({index,testLevel:structuredClone(testLevel)});
      if(official)assert.equal(testLevel,undefined);
      const level=structuredClone(testLevel??fixture);assertLevel(level);
      const session={id:'session-new',levelId:level.id,status:'playing',level,runtime:initialRuntime(level),history:[],usedTools:false};
      this.session=session;return session;
    },
    async finish(status){assert.equal(context.done,true);assert.ok(calls.clear>0);calls.finish.push(status);this.session.status=status;},
    error(error){calls.errors.push(error.message);},insufficient(){calls.errors.push('energy');},showRescue(){}
  };
  const sandbox=vm.createContext(context);vm.runInContext(functions,sandbox);
  return {sandbox,calls,fixture,generated,run:(...args)=>sandbox.start(...args)};
}

test('client start: random test queue and rule seed reach the isolated session without a second initialization',async()=>{
  const h=harness();await h.run(0,null,{seed:20261125});
  assert.equal(h.calls.render,1);assert.equal(h.calls.generate.length,1);assert.equal(h.calls.begin.length,1);
  assert.deepEqual(h.calls.begin[0].testLevel.queue,h.generated);assert.equal(h.calls.begin[0].testLevel.generation.seed,original.generation.seed+1);
  assert.deepEqual(h.calls.restored[0].queue,h.generated);assert.equal(h.sandbox.rules.seed,original.generation.seed+1);
  assert.deepEqual(h.fixture,original);assert.equal(h.calls.errors.length,0);
});

test('client start: a changed test difficulty materializes its queue even at the original seed',async()=>{
  const h=harness();await h.run(0,null,{difficulty:1});
  assert.equal(h.calls.generate.length,1);assert.equal(h.calls.generate[0].difficulty,1);
  assert.deepEqual(h.calls.restored[0].queue,h.generated);assert.deepEqual(h.fixture,original);
});

test('client start: official challenge ignores test overrides and uses its published queue exactly once',async()=>{
  const h=harness({official:true});await h.run(0,null,{seed:999,difficulty:1});
  assert.equal(h.calls.generate.length,0);assert.equal(h.calls.render,1);assert.equal(h.calls.begin[0].testLevel,undefined);
  assert.deepEqual(h.calls.restored[0].queue,original.queue);assert.equal(h.sandbox.rules.seed,original.generation.seed);assert.equal(h.sandbox.difficulty,2);
});

test('client start: resuming uses frozen size, palette and seed instead of a replaced published version',async()=>{
  const frozen=structuredClone(original);frozen.board={width:1,height:1,cells:[0]};frozen.queue=[[{id:1,c:0,n:1}],[],[],[]];frozen.palette[0]='#123456';frozen.generation.seed=234;
  const session={id:'old',levelId:frozen.id,status:'playing',level:frozen,runtime:initialRuntime(frozen),history:[],usedTools:false};
  const h=harness({official:true,existing:session});await h.run(0,session);
  assert.equal(h.calls.render,1);assert.equal(h.calls.begin.length,0);assert.equal(h.sandbox.N,1);assert.equal(h.sandbox.rules.seed,234);assert.equal(h.sandbox.palettes[0][0],'#123456');assert.deepEqual(h.calls.restored[0],session.runtime);
});

test('client start: absent resumed level is visibly rejected without destroying the abandonable session',async()=>{
  const session={id:'old',levelId:'removed',status:'playing'},h=harness({official:true,existing:session});await h.run(-1,session);
  assert.match(h.calls.errors[0],/放弃未结束挑战/);assert.equal(h.calls.finish.length,0);assert.equal(h.calls.begin.length,0);assert.equal(h.calls.render,0);assert.equal(h.sandbox.economy.session.id,'old');assert.equal(h.sandbox.operationPending,false);
});

test('client start: a previously admitted session still initializes correctly after catalog reordering locks its position',async()=>{
  const session={id:'old',levelId:original.id,status:'playing',level:structuredClone(original),runtime:initialRuntime(original),history:[],usedTools:false};
  const h=harness({official:true,existing:session});h.sandbox.campaign.access=()=>false;await h.run(0,session);
  assert.equal(h.calls.render,1);assert.equal(h.sandbox.rules.seed,original.generation.seed);assert.deepEqual(h.calls.restored[0],session.runtime);assert.equal(h.calls.errors.length,0);
});

test('client start: cancelling a restart leaves test seed and difficulty unchanged',async()=>{
  const h=harness({existing:{id:'old',status:'playing'},confirm:false});await h.run(0,null,{seed:999,difficulty:1});
  assert.equal(h.sandbox.seed,20261124);assert.equal(h.sandbox.difficulty,2);assert.equal(h.calls.finish.length,0);assert.equal(h.calls.render,0);assert.equal(h.sandbox.operationPending,false);
});

test('client start: accepted restart retires old animations before its async final settlement',async()=>{
  const h=harness({existing:{id:'old',status:'playing'}});await h.run(0);
  assert.deepEqual(h.calls.finish,['exited']);assert.equal(h.calls.begin.length,1);assert.equal(h.calls.errors.length,0);
});
