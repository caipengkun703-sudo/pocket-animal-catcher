import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {importTypeScript} from '../scripts/v0300/difficulty-audit-save.mjs';

const {rankingHomeEntry,rankingPageLayout,drawRankingPage}=await importTypeScript('wechat-minigame/src/ranking-view.ts');
const {showRankingShare,rankingShareImage}=await importTypeScript('wechat-minigame/src/ranking-share.ts');
const {homeLayout}=await importTypeScript('wechat-minigame/src/home-scene.ts');
const {fitPage}=await importTypeScript('wechat-minigame/src/layout.ts');
const {homeHeaderLayout}=await importTypeScript('wechat-minigame/src/game-club.ts');
const catalog=JSON.parse(await readFile(new URL('../wechat-minigame/art/rc2/visuals.json',import.meta.url)));
const sizes=[[360,640,65,0],[375,667,68,12],[390,844,79,32],[393,852,88,29],[430,932,91,34]];
const overlaps=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
const translated=(r,x,y)=>({...r,x:x+r.x,y:y+r.y});

test('trophy has a safe tap target beneath energy and clears the logo, collection subject, island and carousel',()=>{
  for(const [width,height,top,bottom] of sizes){
    const v={width,height,top,bottom,left:3,right:2},frame=fitPage(v),w=360*frame.scale,h=frame.h*frame.scale;
    const tap=rankingHomeEntry(v),inside=r=>translated(r,frame.x,frame.y);
    const header=homeHeaderLayout(w,true);
    assert(tap.x>=v.left&&tap.y>=inside(header.energy).y+header.energy.h&&tap.w>=44&&tap.h>=44);
    for(const [id,biome] of Object.entries(catalog.animals)){
      const layout=homeLayout(w,h,id,biome),arrow={x:8,y:layout.animal.y+layout.animal.h*.5,w:34,h:38};
      for(const protectedRect of [layout.logo,layout.animalInk,layout.islandInk,arrow,header.book,header.settings]){
        assert(!overlaps(tap,inside(protectedRect)),`${width}×${height}/${id}: ${JSON.stringify(protectedRect)}`);
      }
      assert(tap.y+tap.h<frame.y+layout.caption-layout.nameSize);
    }
  }
});

test('safe area, shared content, scroll area, fixed personal row and invitation keep distinct hit regions',()=>{
  for(const [width,height,top,bottom] of sizes){
    const v={width,height,top,bottom,left:7,right:3};
    const {content,scrollRegion,invite,local,back,retry}=rankingPageLayout(v);
    assert(back.y>=top&&back.x>=v.left);
    assert(!overlaps(back,retry)&&!overlaps(retry,content)&&!overlaps(back,content));
    assert(scrollRegion.y>content.y&&scrollRegion.y+scrollRegion.h<=local.y+.001);
    assert(invite.y>=local.y+local.h&&invite.y+invite.h<=height-bottom);
  }
});

test('a shared canvas blit failure releases the nested clip and restores the game drawing state',()=>{
  let depth=0,clipCount=0;
  const noop=()=>{};
  const ctx=new Proxy({save:()=>depth++,restore:()=>depth--,clip:()=>clipCount++,
    drawImage:()=>{throw Error('shared canvas expired');},createLinearGradient:()=>({addColorStop:noop})},
    {get:(obj,k)=>k in obj?obj[k]:noop,set:(obj,k,v)=>(obj[k]=v,true)});
  assert.throws(()=>drawRankingPage(ctx,{width:375,height:667,top:70,left:0,bottom:12,right:0},
    {state:'shared',score:10,total:125,sharedCanvas:{},canShare:true,canRetry:true}),/shared canvas expired/);
  assert.equal(clipCount,1);assert.equal(depth,0);
});

test('invitation only contains the actual local score and the approved share image',()=>{
  const calls=[],wx={shareAppMessage:payload=>calls.push(payload)};
  for(const count of [0,1,125])assert.equal(showRankingShare(wx,count,125),true);
  assert.deepEqual(calls.map(x=>x.title),[0,1,125].map(n=>`我已经捕捉了${n}种动物，你能超过我吗？`));
  for(const card of calls){assert.deepEqual(Object.keys(card).sort(),['imageUrl','title']);assert.equal(card.imageUrl,rankingShareImage);}
  for(const invalid of [-1,126,1.5,NaN])assert.equal(showRankingShare(wx,invalid,125),false);
  assert.equal(calls.length,3);assert.equal(showRankingShare({},3,125),false);
  assert.equal(showRankingShare({shareAppMessage:()=>{throw Error('unavailable');}},3,125),false);
});
