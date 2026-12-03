// Verify archived observations produced by real browser UI actions. This script
// does not drive a browser and never fabricates browser observations.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {readArchivedPackage,emptyLibrary} from '../packages/operations/model.mjs';
import {createRules} from '../packages/core/index.js';
const read=p=>JSON.parse(fs.readFileSync(new URL('../'+p,import.meta.url),'utf8'));
const dir='docs/acceptance-v0236/browser/';
const checks=[];
const check=(name,fn)=>{fn();checks.push({name,passed:true});console.log('PASS:',name);};
for(const name of ['browser-release','browser-final-test-release','archived-test-release'])await readArchivedPackage(read(`examples/v0236-acceptance/${name}.json`));
check('real UI exported packages have valid integrity, assets and enabled-level proofs',()=>assert.equal(emptyLibrary().entries.length,0));
const source=read('examples/v0236-acceptance/browser-final-test-release.json').payload,roundtrip=read(dir+'release-roundtrip.json').payload;
check('complete package UI import/export preserves all content except workspace revision',()=>assert.deepEqual({...source,revision:0},{...roundtrip,revision:0}));
const before=read(dir+'player-records.json'),after=read(dir+'player-after-preview-and-loss.json');
check('three official wins unlock exactly two animals, including a tool-assisted win',()=>{assert.equal(Object.keys(before.completed).length,3);assert.equal(Object.keys(before.unlocked).length,2);assert.equal(before.completed['acceptance-1'].usedTools,true);});
check('repeated win, preview wins, reordered version and actual failure preserve collection records',()=>assert.deepEqual(before,after));
for(const [file,balls,pixels] of [['first-win-state',3,9],['five-desktop-state',5,25],['five-mobile-state',5,25],['bound-two-state',2,4],['bound-official-state',2,4],['same-color-state',3,9]]){
 const s=read(dir+file+'.json');
 check(file+' records simultaneous lanes, exclusive pixel ownership and stable win',()=>{assert.equal(s.done,true);assert.equal(s.active,0);assert.equal(s.arrivals,0);assert.ok(s.grid.every(v=>v===-1));assert.ok(s.slots.every(v=>v===null));assert.equal(s.animationAudit.peakBalls,balls);assert.ok(s.animationAudit.peakParticles<=12);assert.equal(s.animationAudit.duplicatePixels,0);assert.equal(s.animationAudit.events.length,pixels);assert.equal(new Set(s.animationAudit.events.map(e=>e.pixel)).size,pixels);});
}
check('official and preview use identical bound-ball events and final state',()=>{const a=read(dir+'bound-official-state.json'),b=read(dir+'bound-two-state.json');for(const key of ['grid','queue','slots','done'])assert.deepEqual(a[key],b[key]);assert.deepEqual(a.animationAudit.events,b.animationAudit.events);});
check('restart and exit remove every visual effect without late win dialog',()=>{assert.deepEqual(read(dir+'restart-cleanup.json'),{count:'0 / 4 像素',effects:0,queue:'剩余捕捉球：2 个',slots:'+++++'});assert.deepEqual(read(dir+'exit-cleanup.json'),{effects:0,endHidden:true,game:false});});
check('undo restores three waiting balls, two queued balls and untouched pixels',()=>{const s=read(dir+'undo-cleanup.json');assert.equal(s.slots.filter(Boolean).length,3);assert.equal(s.queue.flat().length,2);assert.equal(s.grid.filter(c=>c>=0).length,25);assert.equal(s.active,0);assert.equal(s.arrivals,0);});
check('actual loss is independently classified as lose by the unchanged engine',()=>{const s=read(dir+'loss-state.json'),rules=createRules({size:3,levelIndex:3,bondMilestones:[]});assert.equal(s.done,true);assert.equal(rules.outcome({a:s.grid,q:s.queue,ss:s.slots.filter(Boolean)},5),'lose');});
check('new analysis workspace successfully completes three strategies and a winning engine replay',()=>{const report=read(dir+'analysis-regression.json');assert.equal(report.status,'complete');assert.equal(report.branches.coverage,1);assert.equal(report.simulations.length,3);assert.equal(report.replay.frames.at(-1).status,'win');});
const archived=read('examples/v0236-acceptance/archived-test-release.json').payload;
check('test catalog finishes with zero enabled entries and all three used IDs archived',()=>{assert.equal(archived.entries.filter(e=>e.enabled).length,0);assert.equal(archived.entries.length,3);assert.ok(archived.entries.every(e=>e.archived));});
fs.writeFileSync(new URL('../docs/acceptance-v0236/browser-verification.json',import.meta.url),JSON.stringify({verifiedAt:new Date().toISOString(),source:'Archived real browser UI observations; verification only',checks},null,2)+'\n');
