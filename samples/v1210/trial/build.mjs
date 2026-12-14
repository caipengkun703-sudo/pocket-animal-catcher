// node samples/v1210/trial/build.mjs — self-contained browser trial, separate from every formal entry.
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
const preview=process.argv.slice(2);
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
    return {id,level,stats,proof:{path:proof.path,fingerprint:proof.fingerprint},
      pixel:data('../art/'+id+(mode==='old'?'-old':'')+'.png','image/png')};
  }
  const old=version('old'),current=version('new');
  assert.notEqual(old.proof.fingerprint,current.proof.fingerprint);
  return {id,old,new:current,order:row.order,name:row.name,animalId:row.animalId,
    theme:labels[row.animalId.split('-')[1]],
    image:data('../art/'+id+'-hd.png','image/png'),
    shadow:data('../art/'+id+'-shadow.png','image/png')};
});
const pack=JSON.stringify({samples,art,sound,mix:json(root+'music/mix-profile.json')}).replaceAll('<','\\u003c');
const js=await build({entryPoints:[resolve(here,'play.mjs')],write:false,bundle:true,format:'iife',platform:'browser',target:'es2022',minify:true});
const page=read('template.html','utf8')
  .replace('/* STYLE */',()=>read('play.css','utf8'))
  .replace('/* DATA */',()=>pack)
  .replace('/* BUNDLE */',()=>js.outputFiles[0].text.replaceAll('</script','<\\/script'));
writeFileSync(resolve(here,preview.length?'.draft-'+preview.join('-')+'.html':'../index.html'),page);
console.log('Built offline trial', Buffer.byteLength(page),'bytes');
