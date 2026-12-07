// Read the release, compare its frozen data and write only to the prototype evidence folder.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const [checkout, archive] = process.argv.slice(2);
const dest = fileURLToPath(new URL('../evidence/', import.meta.url));
const base = JSON.parse(readFileSync(join(dest,'baseline.json'),'utf8'));
const git = (...args) => execFileSync('git',['-C',checkout,...args],{encoding:'utf8'}).trim();
const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const at = file => pathToFileURL(resolve(checkout,file)).href;
const {readOfficialEntries} = await import(at('scripts/v0300/stage2-content.mjs'));
const {fingerprint} = await import(at('packages/analysis/index.mjs'));
const entries = await readOfficialEntries();
assert.equal(entries.length,125);
for (const [i,e] of entries.entries()) {
  const ref = base.levels[i];
  assert.equal(e.levelId,ref.levelId);
  assert.equal(e.animalId,ref.animalId);
  assert.equal(await fingerprint(e.level),ref.fingerprint);
  assert.equal(e.proof.fingerprint,ref.fingerprint);
}
for (const [path,hash] of Object.entries(base.engineFiles)) assert.equal(digest(join(checkout,path)),hash);
const files=base.resources.flatMap(a=>a.files);
for (const f of files) assert.equal(digest(join(checkout,f.path)),f.sha256);
const dist=join(checkout,'wechat-minigame/dist');
const buildBytes=readdirSync(dist,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).reduce((n,f)=>n+readFileSync(join(f.parentPath??f.path,f.name)).length,0);
const expectedFiles=JSON.parse(readFileSync(join(checkout,'docs/v100-release/production-sha256.json'),'utf8'));
const localDifferences=[];
for(const [name,sha] of Object.entries(expectedFiles)) if(digest(join(dist,name))!==sha) localDifferences.push(name);
assert(localDifferences.every(name=>name==='project.config.json'));
const auditArchive = [
  'import hashlib,json,sys,zipfile',
  'checks=json.load(open(sys.argv[2], encoding="utf8"))',
  'prefix="wechat-minigame/dist/"',
  'with zipfile.ZipFile(sys.argv[1]) as z:',
  ' files={f.filename[len(prefix):]:f for f in z.infolist() if f.filename.startswith(prefix) and not f.is_dir()}',
  ' assert files.keys()==checks.keys()',
  ' assert all(hashlib.sha256(z.read(files[name])).hexdigest()==sha for name,sha in checks.items())',
  ' print(sum(f.file_size for f in files.values()))'
].join('\n');
const archivedBuildBytes=Number(execFileSync('python',['-c',auditArchive,archive,join(checkout,'docs/v100-release/production-sha256.json')],{encoding:'utf8'}));
assert.equal(archivedBuildBytes,base.buildBytes);
assert.equal(digest(join(dist,'game.js')),base.gameJS);
const hash=createHash('sha256');
for await (const block of createReadStream(archive)) hash.update(block);
const archiveSha256=hash.digest('hex');
assert.equal(archiveSha256,readFileSync(archive+'.sha256','utf8').trim().split(/\s+/)[0]);
assert.equal(git('rev-parse','HEAD'),base.commit);
assert.equal(git('status','--porcelain'),'');
const record={stableCommit:base.commit,tag:base.tag,cleanCheckout:true,matchedLevelFingerprints:entries.length,matchedGalleryArtwork:files.length,matchedEngineFiles:Object.keys(base.engineFiles).length,productionGameJsSha256:base.gameJS,archivedBuildBytes,archivedFilesVerified:Object.keys(expectedFiles).length,localImportFolderBytes:buildBytes,localDifferences,localPrivateConfigBytes:readFileSync(join(dist,'project.private.config.json')).length,adConfigurationSha256:digest(join(checkout,'wechat-minigame/ad-units.production.json')),archiveSha256};
writeFileSync(join(dest,'protection.json'),JSON.stringify(record,null,2)+'\n');
console.log(JSON.stringify(record));
