import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

const {outputFiles}=await build({entryPoints:['wechat-minigame/src/game-club.ts'],bundle:true,format:'esm',write:false});
const {HomeGameClub,homeHeaderLayout,gameClubWindowRect}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const rect={x:151,y:82,w:44,h:44};

function fixture(overrides={}) {
  const calls=[];
  let button,options,tap;
  const host={createGameClubButton(o){
    calls.push('create');options=o;
    button={style:{...o.style},show(){calls.push('show');},hide(){calls.push('hide');},
      destroy(){calls.push('destroy');},onTap(f){tap=f;},...overrides};
    return button;
  }};
  const club=new HomeGameClub(host,()=>calls.push('gesture'));
  return {calls,club,get button(){return button;},get options(){return options;},tap(){tap();}};
}
test('Home requests one official image button and leaves circle routing to WeChat',()=>{
  const f=fixture();
  assert.equal(f.club.sync(null),false);assert.deepEqual(f.calls,[]);
  assert.equal(f.club.sync(rect),true);
  assert.equal(f.options.type,'image');assert.equal(f.options.icon,'green');assert(!('openlink' in f.options));
  assert.deepEqual([f.options.style.left,f.options.style.top],[151,82]);
  f.tap();
  for(let i=0;i<60;i++)f.club.sync({...rect});
  for(let i=0;i<5;i++)f.club.sync(null);
  f.club.sync(rect);assert.deepEqual(f.calls,['create','show','gesture','hide','show']);
});
test('A single button follows window changes while hidden and visible',()=>{
  const f=fixture();f.club.sync(rect);f.club.sync(null);f.club.sync({...rect,x:80});
  f.club.sync({...rect,x:90,h:31});assert.equal(f.button.style.left,90);assert.equal(f.button.style.height,31);
  assert.deepEqual(f.calls,['create','show','hide','show']);
});
test('Missing or failing optional native capability leaves the game usable',()=>{
  assert.equal(new HomeGameClub({},()=>{}).sync(rect),false);
  let attempts=0;
  const club=new HomeGameClub({createGameClubButton(){attempts++;throw Error('unsupported');}},()=>{});
  for(let i=0;i<10;i++)assert.equal(club.sync(rect),false);
  assert.equal(attempts,1);
  for(const method of ['show','hide']){
    const f=fixture({[method](){throw Error(method);}});
    f.club.sync(rect);f.club.sync(null);assert.equal(f.club.sync(rect),false);
    assert.deepEqual(f.calls.filter(x=>x==='destroy'),['destroy']);
    assert.equal(f.calls.filter(x=>x==='create').length,1);
  }
});
for(const [width,height,top,bottom,left,right,dpr] of [
  [320,568,54,0,0,0,2],[360,640,55,8,0,0,1],[375,667,63,10,0,0,2],
  [390,844,77,34,0,0,3],[393,852,82,34,0,0,3],[430,932,85,34,0,0,3],
  [844,390,50,21,47,47,3],[1024,1366,89,24,0,0,2]]){
  test('Club, energy, book and settings fit the safe area at '+width+'×'+height,()=>{
    const view={width,height,top,bottom,left,right,pixelRatio:dpr};
    const scale=Math.min((width-left-right)/360,(height-top-bottom)/550,1.55);
    const fitWidth=360*scale;
    const {energy,club,book,settings}=homeHeaderLayout(fitWidth,true);
    assert(club);assert(energy.x+energy.w<club.x);assert(club.x+club.w<book.x);assert(book.x+book.w<settings.x);
    const actual=gameClubWindowRect(view);
    assert.equal(actual.x,club.x+left+(width-left-right-fitWidth)/2);
    assert.equal(actual.y,club.y+top+((height-top-bottom)-Math.min(815,(height-top-bottom)/scale)*scale)/2);
    assert(actual.y>=top && actual.y+actual.h<=height-bottom);
    assert.equal(actual.w,book.w);assert.equal(actual.h,settings.h*72/45);
    assert.deepEqual(actual,gameClubWindowRect({...view,pixelRatio:1}));
  });
}
