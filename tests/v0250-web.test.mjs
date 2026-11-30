import test from 'node:test';
import assert from 'node:assert/strict';
import {feedbackRecord,feedbackKey,invitationLink,shareGame} from '../game/player-research.mjs';
import {contentReader} from '../game/content-reader.mjs';
import {bundledKeys} from '../game/remote-cache.mjs';
import {playerContentFiles} from '../scripts/v0243/player-content.mjs';
import {levelPath,assetPath,manifestPath,pointerPath} from '../packages/offline-content/layout.mjs';

test('feedback only stores seven validated fields and is isolated by scope',()=>{
 const good={fun:'1',smoothness:'5',art:'4',difficulty:'偏难',returnIntent:'不愿意',problems:' x ',suggestions:'',phone:'ignored'};
 const {answers}=feedbackRecord(good);assert.equal(answers.problems,'x');assert.equal(answers.phone,undefined);
 assert.notEqual(feedbackKey('internal'),feedbackKey('official'));
 for(const bad of [{art:'6'},{difficulty:'9'},{problems:'x'.repeat(1001)}])assert.throws(()=>feedbackRecord({...good,...bad}));
});
test('invitation preserves the deployment directory and only the explicit test scope',()=>{
 assert.equal(invitationLink({href:'https://example.test/sub/?diagnostics=1&campaign=internal#s'}),'https://example.test/sub/?campaign=internal');
 assert.equal(invitationLink({href:'https://example.test/?version=1'}),'https://example.test/');
 assert.throws(()=>invitationLink({href:'file:///index.html'}));
});
test('native share, cancellation and clipboard fallbacks have independent outcomes',async()=>{
 let copies=0,calls=0;const copy=async()=>copies++;
 assert.match(await shareGame('https://example.test/',{share:async v=>{calls++;assert.ok(v.url);}},copy),/系统/);
 assert.match(await shareGame('url',{share:async()=>{throw Object.assign(Error(),{name:'AbortError'});}},copy),/取消/);
 await shareGame('url',{},copy);await shareGame('url',{share:async()=>{throw Error();}},copy);
 assert.equal(calls,1);assert.equal(copies,2);
});
test('on fresh install all playable boards are verified first, a failed gallery never promotes the release',async()=>{
 const files=await playerContentFiles(),json=key=>JSON.parse(new TextDecoder().decode(files.get(key)));
 const pin=json(pointerPath),manifest=json(manifestPath(pin.releaseId));
 const map=new Map(),cache={read:key=>map.get(key),readMany:async keys=>keys.map(k=>map.get(k)),commit:async rows=>rows.forEach(r=>map.set(...r))};
 let staged=0,images=0;const source={manifest:async()=>manifest,board:async(_,row)=>({...row,level:json(levelPath(row.sha256))}),
   image:async(_,row)=>{assert.equal(staged,1);if(++images===2)throw Error('offline');const bytes=files.get(assetPath(row.sha256));return Uint8Array.from(bytes).buffer;}};
 const hooks={boards:r=>{assert.equal(r.library.entries.length,100);staged++;},image(){}};
 await assert.rejects(contentReader(cache,source,bundledKeys)(pin,true,true,hooks),/offline/);
 assert.equal(map.has(bundledKeys.current),false);assert.equal(map.get(bundledKeys.catalog(pin)).entries.length,100);
});

test('static site serves relative assets from both the origin and a nested directory',async t=>{
 const {staticHost}=await import('../scripts/v0250/static-host.mjs');
 const {mkdtemp,writeFile,rm}=await import('node:fs/promises');
 const {join}=await import('node:path'),{tmpdir}=await import('node:os');
 const directory=await mkdtemp(join(tmpdir(),'animal-catcher-static-'));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 await writeFile(join(directory,'index.html'),'<script src="./app.js"></script>');
 await writeFile(join(directory,'app.js'),'export default 1');
 for(const prefix of ['/','/games/animals/']){
   const site=await staticHost({directory,prefix});
   try{
     const home=await fetch(site.url);
     assert.equal(home.status,200);
     const script=new URL((await home.text()).match(/src="([^"]+)"/)[1],home.url);
     const chunk=await fetch(script);
     assert.equal(await chunk.text(),'export default 1');
     assert.match(chunk.headers.get('content-type'),/javascript/);
     assert.equal((await fetch(new URL('missing.js',home.url))).status,404);
   }finally{await site.close();}
 }
});
