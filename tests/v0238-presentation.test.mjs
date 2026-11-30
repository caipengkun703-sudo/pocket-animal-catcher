import test from 'node:test';
import assert from 'node:assert/strict';
import {createFeedback,flightFrames} from '../game/feedback.mjs';
import {campaignStorage} from '../game/scoped-storage.mjs';

function memory(){
 const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
}
function harness(storage=memory()){
 let at=1000;const tones=[],pulses=[];
 const feedback=createFeedback({storage,clock:()=>at,vibrate:p=>pulses.push(p),playTone:event=>tones.push(event)});
 return {feedback,pulses,tones,advance:ms=>{at+=ms;},storage};
}
test('mobile feedback: five parallel hits share a single suction envelope',()=>{
 const {feedback,tones,advance}=harness();
 for(let ball=0;ball<5;ball++){feedback.play('suck');feedback.play('hit');}
 assert.deepEqual(tones,['suck']);advance(129);assert.equal(feedback.play('hit'),false);
 advance(1);assert.equal(feedback.play('hit'),true);
});
test('mobile feedback: a bond and an unlock have distinct audible cues independent of suction',()=>{
 const {feedback,tones}=harness();['suck','bond','open','full','win','unlock'].forEach(e=>feedback.play(e));
 assert.deepEqual(tones,['suck','bond','open','full','win','unlock']);
});
test('mobile feedback: haptics are opt-in, persisted, throttled, cancellable independently of audio',()=>{
 const {feedback,pulses,tones,advance,storage}=harness();
 feedback.play('click');assert.deepEqual(pulses,[]);
 feedback.setHaptics(true);advance(90);feedback.play('bond');feedback.play('full');assert.equal(pulses.length,1);
 assert.equal(harness(storage).feedback.haptics,true);
 feedback.setHaptics(false);advance(1000);feedback.play('fail');
 assert.equal(pulses.at(-1),0);assert.ok(tones.includes('fail'));assert.equal(harness(storage).feedback.haptics,false);
});
test('mobile feedback: trajectories diverge and both terminate on the pixel target ball',()=>{
 const left=flightFrames(60,-120,1),right=flightFrames(60,-120,2);
 assert.notEqual(left[1].transform,right[1].transform);assert.deepEqual(left[0],right[0]);assert.deepEqual(left.at(-1),right.at(-1));
 assert.equal(left.at(-1).transform,'translate(60px,-120px) scale(.22)');
 assert.ok(flightFrames(0,0,2).every(frame=>!frame.transform.includes('NaN')));
});
test('mobile feedback: official, internal and editor audio and haptic settings are isolated',()=>{
 const shared=memory(),a=campaignStorage(shared,memory(),true),i=campaignStorage(shared,memory(),true,true),preview=campaignStorage(shared,memory(),false);
 for(const key of ['captureSound','captureHomeMusic','captureVibration']){a.setItem(key,'off');i.setItem(key,'on');preview.setItem(key,'preview');assert.equal(a.getItem(key),'off');assert.equal(i.getItem(key),'on');assert.equal(shared.getItem('animal-catcher-internal:'+key),'on');}
});

