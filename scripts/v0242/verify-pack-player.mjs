// Supply the management-download ZIP as the only source of content for an unmodified player build.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {unzipSync} from 'fflate';
const base=new URL('../../',import.meta.url);
const root=new URL('player-dist/',base),out=new URL('docs/v0242/resources/',base);
const zip=await readFile(new URL('animal-catcher-content-R1.zip',out));
const members=unzipSync(zip), requests=new Set(), forbidden=[], errors=[];
const server=createServer(async(req,res)=>{
  try{
    const u=new URL(req.url,'http://localhost');
    if(!u.pathname.startsWith('/play/')) {if(u.pathname!=='/favicon.ico')forbidden.push(u.pathname);res.writeHead(404).end();return;}
    const key=u.pathname.slice('/play/'.length)||'index.html';
    const file=new URL(key,root);
    if(!file.href.startsWith(root.href))throw Error('outside player directory');
    const content=key.startsWith('content/')?members[key]:await readFile(file);
    if(!content)throw Error('missing member');
    requests.add(key);
    res.writeHead(200,{'Content-Type':({html:'text/html;charset=UTF-8',css:'text/css',mp3:'audio/mpeg',png:'image/png',js:'application/javascript',json:'application/json'})[key.split('.').at(-1)]||'application/octet-stream'}).end(content);
  }catch{res.writeHead(404).end();}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
try {
  const page=await browser.newPage({locale:'zh-CN',viewport:{width:430,height:932}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/play/?diagnostics=1');
  await page.waitForFunction(()=>document.querySelector('#bundledContentStatus')?.dataset.offlineReady==='true');
  const skip=page.getByRole('button',{name:'跳过教学',exact:true});if(await skip.isVisible())await skip.click();
  const original=JSON.parse(await readFile(new URL('public/expert100-v2/release.json',base),'utf8')).payload.entries.sort((a,b)=>a.sortOrder-b.sortOrder)[0];
  assert.equal(await page.locator('#levelCards [data-level-id]').count(),100);
  await page.locator('#frontStart:not(:disabled)').click();
  await page.waitForSelector('body.screen-game');
  const runtime=async()=>JSON.parse(await page.locator('#runtimeInspection').textContent());
  const before=(await runtime()).queue.flat().length;
  await page.locator('#queue > *').nth(original.proof.path[0]).click();
  await page.waitForFunction(n=>JSON.parse(document.querySelector('#runtimeInspection').textContent).queue.flat().length<n,before);
  const boards=[...requests].filter(p=>p.startsWith('content/levels/')).length;
  const png=[...requests].filter(p=>p.endsWith('.png')).length;
  assert.equal(boards,100);assert.equal(png,500);assert.deepEqual(forbidden,[]);assert.deepEqual(errors,[]);
  const report={testedUTC:new Date().toISOString(),browser:browser.version(),source:'actual admin ZIP, no disk fallback for content/',
    zipSHA256:createHash('sha256').update(zip).digest('hex'),boards,png,stableLevel:original.levelId,
    queueBefore:before,queueAfter:(await runtime()).queue.flat().length,forbidden,errors,passed:true};
  await writeFile(new URL('export-consumed.json',out),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
}finally{await browser.close();server.closeAllConnections();await new Promise(ok=>server.close(ok));}
