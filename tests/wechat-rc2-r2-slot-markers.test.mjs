import test from 'node:test';
import assert from 'node:assert/strict';
import {mount,withSlots,card} from './helpers/rescue-canvas.mjs';
import {importTypeScript} from '../scripts/v0300/difficulty-audit-save.mjs';

const {MOTION,RESCUE_RING_FADE_MS,RESCUE_REFLOW_MS}=await importTypeScript('wechat-minigame/src/capture-timeline.ts');
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const white='#fffdf1',toolGold='#e5b331',rescueGold='#e9b339';
const left={id:301,c:1,n:7},right={id:302,c:2,n:8};
const extra={id:303,c:3,n:9};
const energy={enabled:true,value:2,maximum:5,remainingMs:312000};
const release=MOTION.fly+MOTION.pulse+MOTION.depart;
const close=(a,b)=>Math.abs(a-b)<.001;

for(const count of [5,6]){
  test('R2 · '+count+'个常规区域槽及救援各状态仅移除占用小字',()=>{
    for(const rescue of [[null,null],[left,null],[null,right],[left,right]]){
      const {draw}=mount(),state=withSlots(count,rescue);
      state.slots[0]={id:300,c:0,n:14};
      const frame=draw(state,0,'play',{economy:{energy}});
      const texts=frame.marks.filter(m=>m.type==='text').map(m=>m.text);
      assert.deepEqual(texts.filter(t=>/^\d+\s*\/\s*\d+$/.test(t)),['2 / 5'],'only the energy counter remains');
      for(const t of ['5:12','捕捉进度','0%','14'])assert.ok(texts.includes(t),t);
      assert.deepEqual(frame.normal.map(p=>p.color),[...Array(5).fill(white),...(count===6?[toolGold]:[])]);
      assert.deepEqual(frame.rings.map(p=>p.color),rescue.filter(Boolean).map(()=>rescueGold));
    }
  });
}

test('R2 · 道具操作真实增加第六槽，撤回后恢复五个白圈',()=>{
  const game=new OperationsSession([card],new Map());
  assert.equal(game.start(card.levelId).ok,true);
  const {draw}=mount();
  assert.deepEqual(draw(game.runtime,0).normal.map(p=>p.color),Array(5).fill(white));
  assert.equal(game.pick(0).ok,true);
  assert.equal(game.tool('extra').ok,true);
  assert.deepEqual(draw(game.runtime,1).normal.map(p=>p.color),[...Array(5).fill(white),toolGold]);
  assert.equal(game.tool('undo').ok,true);
  assert.deepEqual(draw(game.runtime,2).normal.map(p=>p.color),Array(5).fill(white));
});

test('R2 · 有球时仅在外缘补画金色描边，原色色球、中央容量数字和五个普通槽不被涂改',()=>{
  const {draw}=mount(),state=withSlots(6,[left,right]);
  state.slots[0]={id:304,c:4,n:12};state.slots[5]=extra;
  const frame=draw(state,0),rims=frame.marks.filter(m=>m.type==='rim');
  assert.deepEqual(rims.map(m=>m.color),[toolGold,rescueGold,rescueGold]);
  for(const [i,ball] of [extra,left,right].entries()){
    const ring=[frame.normal[5],...frame.rings][i],rim=rims[i];
    const digit=frame.marks.find(m=>m.type==='text'&&m.text===String(ball.n)&&close(m.x,ring.x)&&Math.abs(m.y-ring.y)<1);
    assert.ok(digit && frame.marks.indexOf(rim)>frame.marks.indexOf(digit),'rim is painted after its own shell and capacity');
    assert.ok(close(rim.x,ring.x)&&close(rim.y,ring.y)&&close(rim.r+rim.width/2,ring.r));
    assert.ok(rim.r-rim.width/2>=ring.r*.89 && rim.width>=1.8,'visible border is confined to the outer edge');
    assert.ok(frame.shells.some(s=>close(s.x,ring.x)&&close(s.y,ring.y)&&s.r>ring.r*.87));
  }
});

for(const removed of [0,1]){
  test('R2 · 救援槽 '+removed+' 先退场，金色标记始终跟随稳定槽号',()=>{
    const {view,draw}=mount(),before=withSlots(6,[left,right]);
    before.slots[5]=extra;
    const after=structuredClone(before),losing=before.rescueSlots[removed],surviving=before.rescueSlots[1-removed];
    after.rescueSlots[removed]=null;
    after.grid[3]=-1;
    draw(before,0);
    view.animatePick(before,after,[{pixel:3,color:losing.c,remaining:0,zone:'rescue',slot:removed,ballId:losing.id}],0);
    for(const t of [release+75,release+RESCUE_RING_FADE_MS+65,release+RESCUE_RING_FADE_MS+RESCUE_REFLOW_MS+1]){
      const frame=draw(after,t),anchors=view.geometry.layout;
      assert.deepEqual(anchors.slots.map(p=>[p.slot,p.kind]),[0,1,2,3,4,5].map(i=>[i,i===5?'extra':'normal']));
      assert.equal(frame.normal[5].color,toolGold);
      const anchor=anchors.rescueSlots.find(p=>p.slot===1-removed);
      assert.equal(anchor.kind,'rescue');
      const x=frame.origin.x+anchor.x;
      assert.ok(frame.rings.some(p=>close(p.x,x)&&p.color===rescueGold&&p.alpha===1));
      assert.ok(frame.marks.some(m=>m.type==='rim'&&m.color===rescueGold&&close(m.x,x)));
      assert.ok(frame.marks.some(m=>m.type==='text'&&m.text===String(surviving.n)&&close(m.x,x)));
      assert.ok(!frame.marks.some(m=>m.type==='text'&&/^\d+\s*\/\s*\d+$/.test(m.text)));
    }
    const last=structuredClone(after);last.rescueSlots[1-removed]=null;
    const start=1000;
    view.animatePick(after,last,[{pixel:6,color:surviving.c,remaining:0,zone:'rescue',slot:1-removed,ballId:surviving.id}],start);
    const final=draw(last,start+release+RESCUE_RING_FADE_MS+RESCUE_REFLOW_MS+10);
    assert.equal(final.rings.length,0);
    assert.deepEqual(final.normal.map(p=>p.color),[...Array(5).fill(white),toolGold]);
    assert.deepEqual(final.marks.filter(m=>m.type==='rim').map(m=>m.color),[toolGold]);
  });
}
