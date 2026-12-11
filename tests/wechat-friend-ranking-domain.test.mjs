import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';

const source=new URL('../wechat-minigame/ranking-open-data/index.js',import.meta.url);
const code=await readFile(source,'utf8'), require=createRequire(source);
const {boardGeometry}=require('./geometry.js');
const KEY='animal_collection_count_v1';
const tick=()=>new Promise(r=>setImmediate(r));
const kv=n=>[{key:KEY,value:String(n)}];
const person=(id,n,name=id,url)=>({openid:id,nickname:name,avatarUrl:url,KVDataList:kv(n)});

function harness({data=[],own='self',cloud=0,overrides={},dpr=2,w=340,h=440}={}) {
  const labels=[],clips=[],colors=[],images=[],paints=[],calls=[],timers=new Set(),media=[],scales=[];
  let handler;
  const ctx={
    clearRect(){labels.length=clips.length=colors.length=paints.length=scales.length=0;},save(){},restore(){},
    scale(x,y){scales.push([x,y]);},fillRect(){},beginPath(){},moveTo(){},arc(){},arcTo(){},closePath(){},clip(){},
    fill(){colors.push(this.fillStyle);},rect(x,y,w,h){clips.push({x,y,w,h});},
    drawImage(...args){paints.push(args);},
    measureText(s){return {width:Array.from(s).length*7};},
    fillText(s,x,y){labels.push({t:s,x,y,color:this.fillStyle});},
  };
  const canvas=Object.freeze({width:w*dpr,height:h*dpr,getContext(){return ctx;}});
  const sdk={
    onMessage(fn){handler=fn;},getSharedCanvas(){return canvas;},
    getUserCloudStorage(o){calls.push('own');o.success({KVDataList:cloud===null?[]:kv(cloud)});},
    setUserCloudStorage(o){cloud=Number(o.KVDataList[0].value);calls.push('write:'+cloud);o.success({});},
    getFriendCloudStorage(o){calls.push('friends');o.success({data});},
    getUserInfo(o){calls.push('identify');assert.deepEqual([...o.openIdList],['selfOpenId']);o.success({data:[{openId:own}]});},
    createImage(){const image={};images.push(image);return image;},
    ...overrides,
  };
  const context=vm.createContext({wx:sdk,require,setTimeout(fn,ms){const t={fn,ms};timers.add(t);return t;},clearTimeout(t){timers.delete(t);}});
  vm.runInContext(code,context);
  const send=(type,props)=>handler({channel:'friend-ranking-v1',type,...props});
  return {labels,clips,colors,images,paints,calls,scales,canvas,timers,media,sdk,send,
    show:n=>send('show',{width:canvas.width,height:canvas.height,dpr,localCount:n,requestId:'qa',reviewDiagnostics:true}),
    texts:()=>labels.map(x=>x.t),
    expire(){for(const t of [...timers]){timers.delete(t);t.fn();}},
  };
}

test('formal podium gives both 125 leaders gold and the third 120 bronze; self uses openid and local count independently',async()=>{
  const x=harness({data:[person('a',125,'同名'),person('self',125,'同名'),person('c',120)],cloud:125});
  x.show(1);await tick();
  const podium=x.labels.filter(x=>/^第 \d 名$/.test(x.t));
  assert.deepEqual(podium.map(x=>x.t),['第 1 名','第 1 名','第 3 名']);
  assert.equal(podium[0].color,podium[1].color);assert.notEqual(podium[1].color,podium[2].color);
  assert.ok(x.texts().includes('我的排名：第1名'));assert.ok(x.texts().includes('已捕捉 1/125'));
  assert.ok(x.colors.filter(c=>c==='#dff2dd').length>=2);
});

test('zero, single friend, all-invalid rows and missing scope yield four distinct views',async()=>{
  for (const [data,expected,count] of [
    [[], '暂无好友成绩',0],[[person('a',0)],'第 1 名',1],
    [[person('bad',126)],'未取得有效好友成绩',0],
  ]) {
    const x=harness({data});x.show(0);await tick();
    assert.ok(x.texts().join('').includes(expected));assert.equal(x.texts().filter(x=>/^第 \d 名$/.test(x)).length,count);
  }
  const x=harness({overrides:{getFriendCloudStorage:o=>o.fail({errCode:101,errMsg:'scope denied'})}});
  x.show(0);await tick();assert.match(x.texts().join(''),/权限不足.*getFriendCloudStorage errCode=101/);
  assert.doesNotMatch(x.texts().join(''),/暂无好友成绩/);
});

test('large list clamps scroll in logical coordinates; footer stays put at 1×, 2×, 3×; long names ellipsize',async()=>{
  for(const dpr of [1,2,3]){
    const list=Array.from({length:110},(_,i)=>person('user-'+i,110-i,i===0?'友'.repeat(100):'朋友'+i));
    const x=harness({data:list,dpr,cloud:125});x.show(1);await tick();
    assert.ok(x.texts().some(t=>t.endsWith('…')));assert.ok(x.labels.length<45);
    const fixed=x.labels.find(l=>l.t.includes('已捕捉 ')).y, g=boardGeometry(340,440);
    assert.deepEqual(x.scales,[[dpr,dpr]]);
    assert.ok(x.clips.some(r=>r.y===g.listTop&&r.h===g.listBottom-g.listTop));
    x.send('scroll',{dy:1e7});assert.ok(x.texts().includes('朋友109'));
    assert.equal(x.labels.find(l=>l.t.includes('已捕捉 ')).y,fixed);
    x.send('scroll',{dy:-1e7});assert.ok(!x.texts().includes('朋友109'));
    x.send('resize',{width:340*dpr,height:440*dpr,dpr});assert.deepEqual(x.scales,[[dpr,dpr]]);
  }
});

test('avatar cache draws a default before load and on failure, drops untrusted URLs and ignores stale success',async()=>{
  const urls=['https://wx.qlogo.cn/avatar/1','https://thirdwx.qlogo.cn/avatar/2','https://example.org/avatar/3'];
  const x=harness({data:urls.map((u,i)=>person('u'+i,10-i,'朋友'+i,u))});
  x.show(1);await tick();assert.equal(x.images.length,2);assert.equal(x.paints.length,0);
  const [first,second]=x.images;const late=first.onload;
  first.onload();second.onerror();await tick();assert.ok(x.paints.some(p=>p[0]===first));
  assert.ok(!x.paints.some(p=>p[0]===second));
  x.send('hide');late();await tick();assert.deepEqual(x.texts(),[]);assert.equal(first.onload,null);
  assert.equal(second.onerror,null);
});

test('background sync is read-before-write and coalesces requests without retrieving any friends or identities',async()=>{
  const x=harness({cloud:0});
  x.send('sync',{localCount:1});x.send('sync',{localCount:30});x.send('sync',{localCount:12});
  await tick();assert.deepEqual(x.calls,['own','write:30']);assert.deepEqual(x.labels,[]);
  x.send('sync',{localCount:30});await tick();
  assert.deepEqual(x.calls,['own','write:30','own']);
});

test('suspend during background read invalidates writes until another eligible signal',async()=>{
  let hold;const x=harness({overrides:{getUserCloudStorage:o=>{hold=o;}}});
  x.send('sync',{localCount:90});await tick();x.send('suspend');hold.success({KVDataList:kv(0)});
  await tick();assert.deepEqual(x.calls,[]);assert.deepEqual(x.labels,[]);
});

test('unanswered friend requests time out; a superseded callback cannot repaint reopened page',async()=>{
  let hold;
  const x=harness({overrides:{getFriendCloudStorage:o=>{hold=o;}}});
  x.show(0);await tick();const late=hold;
  x.expire();await tick();assert.match(x.texts().join(''),/getFriendCloudStorage.*超时/);
  x.send('hide');x.show(0);await tick();hold.success({data:[person('new',2)]});await tick();
  late.success({data:[person('stale',125)]});await tick();
  assert.ok(x.texts().includes('new'));assert.ok(!x.texts().includes('stale'));
});

test('an unacknowledged write times out on the UI but later higher writes wait for the real native callback',async()=>{
  let stored=0;const writes=[];
  const x=harness({overrides:{
    getUserCloudStorage(o){o.success({KVDataList:kv(stored)});},
    setUserCloudStorage(o){writes.push(o);},
  }});
  x.show(3);await tick();assert.equal(writes.length,1);x.expire();await tick();
  assert.match(x.texts().join(''),/setUserCloudStorage.*超时/);
  x.send('hide');x.show(8);await tick();assert.equal(writes.length,1);
  stored=3;writes[0].success({});await tick();assert.equal(writes.length,2);
  assert.equal(writes[1].KVDataList[0].value,'8');stored=8;writes[1].success({});await tick();
  assert.ok(x.texts().join('').includes('暂无好友成绩'));
});

test('malformed input cannot submit; revoked page erases portraits and friend list immediately',async()=>{
  const x=harness({data:[person('self',7,'已授权的好友')]});
  for (const n of [-1,126,1.1,NaN,'1',null]) {x.show(n);x.send('sync',{localCount:n});}
  await tick();assert.deepEqual(x.calls,[]);
  x.show(7);await tick();assert.ok(x.texts().includes('已授权的好友'));
  x.send('suspend');assert.deepEqual(x.texts(),[]);
  x.send('scroll',{dy:20});await tick();assert.deepEqual(x.texts(),[]);
});

test('public view omits native permission errors, review view exposes only operation outcomes',async()=>{
  const x=harness({overrides:{getFriendCloudStorage:o=>o.fail({errno:1026,errMsg:'please go to mp to announce your privacy usage'})}});
  x.send('show',{localCount:19,dpr:1,width:340,height:440});await tick();
  assert.doesNotMatch(x.texts().join(''),/1026|getFriendCloudStorage/);
  x.show(19);await tick();x.send('diagnostics',{});
  const text=x.texts().join('');
  assert.match(text,/setUserCloudStorage.*跳过/);assert.match(text,/getFriendCloudStorage.*1026/);
});
