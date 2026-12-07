// Run with the accepted checkout and a target folder. Source files are read only.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {pathToFileURL}=require('node:url');
const [root, out] = process.argv.slice(2);
const read = p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const sha = b=>crypto.createHash('sha256').update(b).digest('hex');
async function run(){
  const content=await import(pathToFileURL(path.join(root,'scripts/v0300/stage2-content.mjs')));
  const entries=await content.readOfficialEntries(), zoo=await content.readZooRelease();
  const src=read('assets/cartoon-gallery/catalog.json').animals;
  const byId=new Map(src.map(a=>[a.animalId,{...a,src:'assets/cartoon-gallery/'+a.animalId}]));
  for(const z of zoo)byId.set(z.animal.animalId,{...z.animal,categoryId:'zoo',category:'动物园动物',src:z.assetBase});
  const data=entries.map((e,i)=>{const a=byId.get(e.animalId);return {n:i+1,id:a.animalId,levelId:e.levelId,name:a.name,category:a.category,cat:a.categoryId,caption:a.caption,src:a.src};});
  const resources=data.map(a=>({...a,files:['collection','silhouette'].map(role=>{const p=a.src+'/'+role+'.png',b=fs.readFileSync(path.join(root,p));return {path:p,bytes:b.length,sha256:sha(b)}})}));
  const paths= ['packages/core','packages/visible-bonds','packages/runtime-rescue'];
  const hashes={};
  for(const base of paths)for(const f of fs.readdirSync(path.join(root,base),{recursive:true})){
    const p=path.join(base,f);if(fs.statSync(path.join(root,p)).isFile())hashes[p.replaceAll('\\','/')]=sha(fs.readFileSync(path.join(root,p)));
  }
  const verified=read('docs/v100-release/verified-build.json');
  fs.writeFileSync(path.join(out,'evidence/baseline.json'),JSON.stringify({commit:'57cb3ee9a1f824813ac7aadb38f5e3acaaf8d9fd',tag:'v1.0.0',resources,engineFiles:hashes,levels:verified.levels,ads:verified.rewardedVideo,buildBytes:verified.buildBytesIncludingProjectConfig,mainBytes:verified.mainPackageBytesIncludingProjectConfig,subpackages:verified.subpackages,gameJS:verified.gameJsSha256},null,2));
  fs.writeFileSync(path.join(out,'data.js'),'window.ANIMALS='+JSON.stringify(data.map(({src,...rest})=>rest))+';\nwindow.BOARDS='+JSON.stringify(entries.map(({levelId,animalId,version,level})=>({levelId,animalId,version,level})))+';\n');
  // The prototype uses the shipped selection/settlement module with an isolated in-memory storage adapter.
  const build=require(path.join(root,'node_modules/esbuild')).buildSync;
  build({entryPoints:[path.join(root,'wechat-minigame/src/session.ts')],bundle:true,format:'iife',globalName:'PreviewRules',target:'es2020',outfile:path.join(out,'preview-rules.js'),minify:true});
}
run().catch(e=>{console.error(e);process.exitCode=1});
