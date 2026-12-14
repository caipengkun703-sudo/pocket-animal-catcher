// node samples/v1220/trial/build.mjs — self-contained browser trial, separate from every formal entry.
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
const roster=json('../analysis/roster.json');
const ids=roster.map(r=>r.id);
const batch=Number(process.argv[2]||0);
const preview=roster.filter(x=>!batch||Math.ceil(x.order/25)===batch).map(x=>x.id);
const reports=Array.from({length:5},(_,i)=>i+1).filter(n=>!batch||n===batch).flatMap(n=>json('../analysis/Batch0'+n+'.json').records);
const link=file=>batch?data('../art/'+file,'image/png'):'art/'+file;
assert.equal(preview.length,batch?25:125);

const easier=json('../analysis/reverse-review.json').ids;
const labels={domestic:'家养',forest:'森林',grassland:'草原',ocean:'海洋',zoo:'动物园'};
const samples=(preview.length?preview:ids).map(id=>{
  const row=roster.find(r=>r.id===id);
  assert.ok(row);
  function version(mode){
    const path='../data/'+mode+'/'+id;
    const level=assertLevel(json(path+'.json')),stats=json(path+'.stats.json'),proof=json(path+'.proof.json');
    assert.equal(level.id,row.levelId);
    assert.equal(stats.animalId,row.animalId);
    assert.equal(stats.order,row.order);
    assert.equal(stats.steps,proof.path.length);
    assert.equal(proof.fingerprint,stats.fingerprint);
    assert.ok(proof.path.every(c=>Number.isInteger(c)&&c>=0&&c<4));
    const m=reports.find(s=>s.id===id)[mode];
    assert.equal(m.fingerprint,proof.fingerprint);
    const {score,steps,peak,metrics,branches,policies,pairs,version,balls,pixels,highRatio,uniqueRatio,alternativeWins,solverMs}=stats;
    return {id,level,stats:{score,steps,peak,metrics,branches:{coverage:branches.coverage},policies,pairs,version,balls,pixels,highRatio,uniqueRatio,alternativeWins,solverMs,V2:m.V2,actualActivationsAvg:m.actualActivationsAvg,actualSelectionsAvg:m.actualSelectionsAvg},proof:{path:proof.path,fingerprint:proof.fingerprint},
      pixel:data('../art/'+id+(mode==='old'?'-old':'')+'.png','image/png')};
  }
  const old=version('old'),current=version('new');
  assert.notEqual(old.proof.fingerprint,current.proof.fingerprint);
  return {id,old,new:current,frozen:row.frozen,flags:[...reports.find(s=>s.id===id).flags,...(easier.includes(id)?['整体可能偏易']:[]),...(id==='R079'?['优先消除策略下降 32.35 点']:[])],order:row.order,name:row.name,animalId:row.animalId,
    theme:labels[row.animalId.split('-')[1]],
    image:link(id+'-hd.png'),
    shadow:link(id+'-shadow.png')};
});
const pack=JSON.stringify({samples,art,sound,mix:json(root+'music/mix-profile.json')}).replaceAll('<','\\u003c');
const js=await build({entryPoints:[resolve(here,'play.mjs')],write:false,bundle:true,format:'iife',platform:'browser',target:'es2022',minify:true});
const page=read('template.html','utf8')
  .replace('/* STYLE */',()=>read('play.css','utf8'))
  .replace('/* DATA */',()=>pack)
  .replace('/* BUNDLE */',()=>js.outputFiles[0].text.replaceAll('</script','<\\/script'));
writeFileSync(resolve(here,batch?'../batches/Batch0'+batch+'.html':'../index.html'),page);
console.log('Built offline trial', Buffer.byteLength(page),'bytes');
