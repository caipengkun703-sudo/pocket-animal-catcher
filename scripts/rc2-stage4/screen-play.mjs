import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {rescueInputs} from '../../wechat-minigame/tests/operations-route.mjs';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';
import {createAdService} from '../../packages/economy/ad-service.mjs';
const out=join(process.argv[2],'screen-play');await mkdir(out,{recursive:true});
const levels=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json')).map(openStage);
const proof=JSON.parse(await readFile(join(process.argv[2],'proofs/final-levels.json'))).rows;
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const {webBattleLayout}=await importTypeScript('wechat-minigame/src/web-layout.ts');
const {fitPage}=await importTypeScript('wechat-minigame/src/layout.ts');
const route=await rescueInputs(),browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
const report={mode:'safe-area and capsule measurements supplied to desktop wx test host',errors:[],touches:[],screens:[],rows:[]};
try{
 for(const [width,height,capsuleBottom,bottom] of [[360,640,64,16],[375,667,67,0],[390,844,84,34],[393,852,89,34],[430,932,92,34]]){
  const h=await openHost(browser,{output:out,report,size:{width,height},display:{top:32,capsuleBottom,bottom}});
  try{
   for(const [aspect,level] of [['wide',levels.find(e=>e.level.board.width>e.level.board.height)],['tall',levels.find(e=>e.level.board.width<e.level.board.height)],['rescue',levels[0]]]){
    const seed=new Map(),prior=levels.slice(0,levels.indexOf(level));
    seed.set('animal-catcher.wechat.player.v1',JSON.stringify({version:1,active:null,stats:{completed:prior.map(e=>e.levelId),collected:prior.map(e=>e.animalId),inventory:{undo:2,extra:2,grab:2,net:2}}}));
    const game=new OperationsSession(levels,seed,{catalogAnimals:levels,config:{...DEFAULT_CONFIG,simulatedAds:true}});assert(game.start(level.levelId).ok);
    let col=proof.find(r=>r.levelId===level.levelId).fullPath[0];
    if(aspect==='rescue'){
     for(const i of route.prefix)assert(game.pick(i).ok);
     const ad=await createAdService(game.adStore,{kind:'simulated',async play({onState}){await onState('playing');return 'completed';}}).show('revive',game.challenge);
     assert.equal(ad.status,'rewarded');assert(game.tool('extra').ok);col=route.path[0];
    }
    await h.page.evaluate(pairs=>{localStorage.clear();for(const [k,v] of pairs)localStorage.setItem(k,v);},[...seed]);
    await h.page.reload();await h.tap('继续上次挑战');await h.label('捕捉进度');await h.page.waitForTimeout(600);
    const f=fitPage({width,height,left:0,right:0,top:capsuleBottom+4,bottom});
    const {width:cols,height:rows}=level.level.board,g=webBattleLayout(360*f.scale,f.h*f.scale,game.runtime.slots.length,aspect==='rescue'?2:0,cols,rows);
    assert(Math.abs(g.board.w/cols-g.board.h/rows)<1e-7);
    const controls=[...g.tools,...g.queue.flat(),g.board];for(const r of controls)assert(r.x>=0&&r.y>=0&&r.x+r.w<=360*f.scale+.1&&r.y+r.h<=f.h*f.scale+.1);
    await h.shot(width+'-'+aspect);
    const id=game.runtime.queue[col][0].id;await h.pick(col);assert(!(await h.session()).runtime.queue[col].some(b=>b.id===id));
    report.rows.push({width,height,capsuleBottom,bottom,aspect,levelId:level.levelId,cols,rows,unit:g.board.w/cols,slots:g.slots.length,rescueSlots:g.rescueSlots.length,selectedId:id});
   }
  }finally{await h.close();}
 }
 assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await browser.close();await writeFile(join(out,'screen-play.json'),JSON.stringify(report,null,2));}
