// node samples/v1230/trial/build.mjs — self-contained browser trial, separate from every formal entry.
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {build} from 'esbuild';
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs';
import {strict as assert} from 'node:assert';

const here=dirname(fileURLToPath(import.meta.url));
const read=(f,encoding)=>readFileSync(resolve(here,f),encoding);
const json=f=>JSON.parse(read(f,'utf8').replace(/^\uFEFF/,''));
const data=(f,mime)=>'data:'+mime+';base64,'+read(f).toString('base64');
const root='../../../wechat-minigame/';
const textures=['logo','sky','open-album','book'];
const art=Object.fromEntries(textures.map(key=>[key,data(root+'art/rc2/textures/'+key+'.webp','image/webp')]));
const sound=Object.fromEntries(['click','open','land','hit-1','hit-2','hit-3','suck-1','suck-2','suck-3','close','full','bond','fail','win'].map(key=>[
  key,data(root+'music/'+(key==='win'?'pixel-magic/victory_pixel_magic_runtime':'leveled-cues/'+key)+'.mp3','audio/mpeg')
]));

const roster=json('../review/verified-history.json').results;
const next=json('../proposals/REPORT.json').records;
const fields=json('../paths/summary.json');
const alt=json('../paths/proposals.json');
const folder='../remaster-125-v2-candidate/';
const labels={domestic:'家养',forest:'森林',grassland:'草原',ocean:'海洋',zoo:'动物园'};
const samples=roster.map((r,i)=>{
  const {id,name,order,animalId,group32,hard,beginner,prior}=r;
  const option=next.find(v=>v.id===id)
  function get(tuned){
    const load=(dir,suffix)=>json((tuned?'../proposals/data/':folder+dir+'/')+id+suffix+'.json');
    const level=assertLevel(load('levels','')),proof=load('proofs','.proof'),s=load('stats','.stats');
    const analysis=tuned?option.new:r
    const path=(tuned?alt:fields).find(row=>row.id===id)
    assert.equal(level.id,r.levelId);
    assert.equal(level.order,r.internalOrder);
    for(const item of [s,path,analysis])assert.equal(item.fingerprint,proof.fingerprint);
    assert.equal(s.steps,proof.path.length);
    const stats={version:s.version,steps:s.steps,balls:s.balls,pixels:s.pixels,peak:s.peak,V1:analysis.V1,V2:analysis.V2,win:analysis.win,pressure:analysis.pressure,
        activated:tuned?analysis.actualActivationsAvg:r.all.avgActivation,
        picks:tuned?analysis.actualSelectionsAvg:r.all.avgPair,diag:path};
    return {id,level,stats,proof:{path:proof.path,fingerprint:proof.fingerprint}};
  }
  const current=get(false),suggested=option?get(true):null;
  if(suggested){
   assert.deepEqual(current.level.palette,suggested.level.palette);
   assert.deepEqual(current.level.board,suggested.level.board);
   assert.notEqual(current.proof.fingerprint,suggested.proof.fingerprint);
   assert(!prior)
  }
  const media='remaster-125-v2-candidate/art/'+id;
  return {id,name,order,animalId,theme:labels[r.category],group32,hard,beginner,frozen:prior,change:option?.change,
    reason:option?.reason,old:current,new:suggested,image:media+'-hd.png',shadow:media+'-shadow.png'};
});
assert.equal(samples.length,125);
assert.equal(samples.filter(x=>x.new).length,next.length);
const pack=JSON.stringify({samples,art,sound,mix:json(root+'music/mix-profile.json')}).replaceAll('<','\\u003c');
const js=await build({entryPoints:[resolve(here,'play.mjs')],write:false,bundle:true,format:'iife',platform:'browser',target:'es2022',minify:true});
const page=read('template.html','utf8')
  .replace('/* STYLE */',()=>read('play.css','utf8'))
  .replace('/* DATA */',()=>pack)
  .replace('/* BUNDLE */',()=>js.outputFiles[0].text.replaceAll('</script','<\\/script'));
writeFileSync(resolve(here,'../play.html'),page);
console.log('Built offline trial', Buffer.byteLength(page),'bytes');
