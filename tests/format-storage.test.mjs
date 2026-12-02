import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateLevel,assertLevel,loadCatalog,loadLevel } from '../packages/level-format/index.js';
import { KEYS,loadLegacyStorage,saveProgress,saveInventory,exportSave,importSave } from '../packages/storage/index.js';

const first=JSON.parse(fs.readFileSync(new URL('../levels/level-01.json',import.meta.url),'utf8'));
const clone=value=>JSON.parse(JSON.stringify(value));
function memory(initial={}){const data=new Map(Object.entries(initial));return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k),data};}

test('JSON protocol accepts all shipped levels and rejects inconsistent structure or capacities',()=>{
  for(let n=1;n<=30;n++){
    const level=JSON.parse(fs.readFileSync(new URL(`../levels/level-${String(n).padStart(2,'0')}.json`,import.meta.url),'utf8'));
    assert.equal(validateLevel(level).valid,true);
    assert.equal(assertLevel(level),level);
  }
  const mutations=[
    x=>{x.schemaVersion='2.0.0';},
    x=>{x.board.cells.pop();},
    x=>{x.board.cells[0]=6;},
    x=>{x.board.height++;},
    x=>{x.palette[0]='red';},
    x=>{x.queue[0][0].n++;},
    x=>{x.queue[0][0].id=x.queue[1][0].id;},
    x=>{x.queue[0][0].bond=99999;},
    x=>{x.rules.slotCapacity=6;},
    x=>{x.rules.bondMilestones=[.5,.25];},
    x=>{x.generation.seed=-1;},
    x=>{x.referenceSolution.path=[4];},
  ];
  for(const mutate of mutations){const invalid=clone(first);mutate(invalid);assert.equal(validateLevel(invalid).valid,false);assert.throws(()=>assertLevel(invalid));}
  for(const invalid of [null,[],42,'level',{}, {board:null,rules:null,queue:null}])assert.equal(validateLevel(invalid).valid,false);
});

test('catalog loads external JSON and fails clearly for missing files, bad data and changed save order',async()=>{
  const originalFetch=globalThis.fetch;
  const files=new Map();
  for(const file of fs.readdirSync(new URL('../levels/',import.meta.url)))files.set(file,JSON.parse(fs.readFileSync(new URL('../levels/'+file,import.meta.url),'utf8')));
  globalThis.fetch=async url=>{const name=new URL(url).pathname.split('/').at(-1);const value=files.get(name);return {ok:!!value,status:value?200:404,json:async()=>clone(value)};};
  try{
    const loaded=await loadCatalog(new URL('https://test.invalid/levels/index.json'));
    assert.equal(loaded.length,30);assert.deepEqual(loaded[0],first);
    await assert.rejects(loadLevel('https://test.invalid/levels/missing.json'),/404/);
    const saved=files.get('level-01.json');files.set('level-01.json',{...saved,order:2});
    await assert.rejects(loadCatalog(new URL('https://test.invalid/levels/index.json')),/顺序|ID/);
    files.set('level-01.json',{...saved,board:{}});
    await assert.rejects(loadCatalog(new URL('https://test.invalid/levels/index.json')),/board/);
  }finally{globalThis.fetch=originalFetch;}
});

test('legacy storage keys, valid progress, ninth-level fix and old two-tool inventory remain compatible',()=>{
  const store=memory({[KEYS.progress]:JSON.stringify({captured:[0,1,8,29,-1,30,'2'],unlocked:8}),[KEYS.tools]:JSON.stringify({undo:3,extra:0}),[KEYS.sound]:'off',[KEYS.music]:'on'});
  assert.deepEqual(loadLegacyStorage(store),{progress:{captured:[0,1,8,29],unlocked:10},inventory:{undo:3,extra:0,grab:1,net:1},soundOn:false,musicOn:true});
  saveProgress(store,{captured:[0,2],unlocked:4});saveInventory(store,{undo:0,extra:1,grab:2,net:3});
  assert.deepEqual(JSON.parse(store.getItem('animal-catcher-v018-progress')),{captured:[0,2],unlocked:4});
  assert.deepEqual(JSON.parse(store.getItem('animalCatcherToolsV019')),{undo:0,extra:1,grab:2,net:3});
  assert.deepEqual(Object.values(KEYS),['animal-catcher-v018-progress','animalCatcherToolsV019','captureSound','captureHomeMusic']);
});

test('malformed or inaccessible storage falls back safely without overwriting originals',()=>{
  const store=memory({[KEYS.progress]:'{broken',[KEYS.tools]:JSON.stringify({undo:-1,extra:1})});
  const before=[...store.data];
  const defaults={progress:{captured:[],unlocked:1},inventory:{undo:1,extra:1,grab:1,net:1},soundOn:true,musicOn:true};
  assert.deepEqual(loadLegacyStorage(store),defaults);assert.deepEqual([...store.data],before);
  const blocked={getItem(){throw new Error('denied');},setItem(){throw new Error('denied');}};
  assert.deepEqual(loadLegacyStorage(blocked),defaults);
  assert.doesNotThrow(()=>saveProgress(blocked,defaults.progress));
  assert.doesNotThrow(()=>saveInventory(blocked,defaults.inventory));
});

test('save transfer round-trips original raw keys and preserves unrelated application data',()=>{
  const original=memory({[KEYS.progress]:JSON.stringify({captured:[0,8],unlocked:10}),[KEYS.tools]:JSON.stringify({undo:2,extra:3}),[KEYS.sound]:'off',[KEYS.music]:'on'});
  const target=memory({unrelated:'keep me'}),backup=exportSave(original);
  importSave(target,backup);
  assert.deepEqual(exportSave(target),backup);assert.equal(target.getItem('unrelated'),'keep me');
  assert.equal(loadLegacyStorage(target).progress.unlocked,10);
  const empty=exportSave(memory());importSave(target,empty);
  assert.deepEqual(exportSave(target),empty);assert.equal(target.getItem('unrelated'),'keep me');
});

test('invalid save import is rejected before any write',()=>{
  const target=memory({[KEYS.sound]:'on',unrelated:'keep me'}),before=[...target.data];
  for(const patch of [
    {[KEYS.progress]:JSON.stringify({captured:[31],unlocked:1})},
    {[KEYS.tools]:JSON.stringify({undo:-1,extra:2})},
    {[KEYS.music]:'autoplay'},
    {[KEYS.sound]:13},
  ]){
    const candidate=exportSave(memory());Object.assign(candidate.values,patch);
    assert.throws(()=>importSave(target,candidate));assert.deepEqual([...target.data],before);
  }
  assert.throws(()=>importSave(target,{format:'other',values:{}}));
});

test('game retains the original embedded music and uses the external core/data/storage adapters',async()=>{
  const original=fs.readFileSync(new URL('../backup/animal-catcher-v0229-levels-15-30.html',import.meta.url),'utf8');
  const game=fs.readFileSync(new URL('../game/index.html',import.meta.url),'utf8');
  const script=fs.readFileSync(new URL('../game/game.js',import.meta.url),'utf8');
  const music=html=>html.match(/<audio[^>]*id="homeBgm"[\s\S]*?<\/audio>/)?.[0];
  assert.ok(music(original));assert.equal(music(game),music(original));
  // Follow the actual browser imports through the versioned rule selector.
  const {build}=await import('esbuild');
  const {metafile}=await build({entryPoints:['game/game.js'],bundle:true,format:'esm',platform:'browser',external:['*.css'],write:false,metafile:true});
  const imports=id=>metafile.inputs[id].imports.map(i=>i.path);
  assert.ok(imports('game/game.js').includes('packages/visible-bonds/index.mjs'));
  assert.ok(imports('packages/visible-bonds/index.mjs').includes('packages/core/index.js'));
  assert.ok(script.includes("../levels/index.json"));
  assert.ok(script.includes('loadLegacyStorage(gameStorage,levels.length)'));
  assert.ok(script.includes('isPreview?fallbackStorage:browserStorage'));
  assert.ok(script.includes('escapeHTML'));
});
