import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = resolve(process.env.OFFLINE_RESULT || resolve(root, 'docs/v0240/local-browser/offline.json'));
const proof = JSON.parse(await readFile(resolve(root,'campaign/expert100-v2/proofs/001.json'),'utf8'));
const firstColumn = proof.path[0];
const started = new Date().toISOString();
let server, browser;
try {
  let origin;
  if (process.env.GAME_ORIGIN) {
    const url = new URL(process.env.GAME_ORIGIN);
    assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname), 'Use a local, static game server.');
    origin = url.origin;
  } else {
    server = await preview({configFile:resolve(root,'vite.config.ts'),preview:{host:'127.0.0.1',port:0},logLevel:'error'});
    origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  }
  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
  const context = await browser.newContext({serviceWorkers:'block',locale:'zh-CN'});
  const staticPaths = new Set(), forbidden = [], errors = [];
  let requests = 0;
  await context.route('**/*',route=>{
    const url = new URL(route.request().url());
    if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
    if (url.origin !== origin || /^\/api(?:\/|$)/.test(url.pathname)) {
      forbidden.push({protocol:url.protocol,path:url.pathname});
      return route.abort();
    }
    requests++;
    staticPaths.add(url.pathname);
    return route.continue();
  });
  await context.routeWebSocket('**/*',socket => {
    forbidden.push({protocol:'websocket',path:new URL(socket.url()).pathname});
    socket.close();
  });
  const page = await context.newPage();
  page.on('pageerror',error=>errors.push(error.name));
  page.setDefaultTimeout(12000);
  await page.goto(origin+'/game/?campaign=expert100-v2&diagnostics=1');
  await page.locator('#frontStart:not(:disabled)').click();
  await page.waitForFunction(()=>document.body.classList.contains('screen-game'));
  const state = () => page.locator('#runtimeInspection').textContent().then(JSON.parse);
  const opening = await state();
  const countBefore = opening.queue.flat().length;
  const selectedId = opening.queue[firstColumn][0].id;
  await page.locator('#queue > :nth-child(' + (firstColumn+1) + ')').click();
  await page.waitForFunction(count=>JSON.parse(document.querySelector('#runtimeInspection').textContent).queue.flat().length < count,countBefore);
  const after = await state();
  assert.equal(after.queue.flat().length, countBefore-1);
  assert.equal(after.queue.flat().some(ball => ball.id === selectedId), false);

  const draftName = '本机离线验收';
  await page.goto(origin+'/editor/');
  await page.getByRole('button',{name:'新建',exact:true}).click();
  await page.getByLabel('新草稿名称').fill(draftName);
  await page.getByLabel('新草稿尺寸').selectOption('28');
  await page.getByRole('button',{name:'创建草稿',exact:true}).click();
  async function readDraft() {
    await page.getByRole('tab',{name:'JSON 编辑'}).click();
    return JSON.parse(await page.getByLabel('关卡 JSON 源数据').inputValue());
  }
  const draft = await readDraft();
  assert.equal(draft.name, draftName);
  assert.equal(draft.board.width,28);
  assert.equal(draft.board.height,28);
  assert.equal(draft.board.cells.length,784);
  await page.getByRole('button',{name:'保存',exact:true}).click();
  await page.getByText('草稿已保存到当前浏览器。',{exact:true}).waitFor();
  await page.reload();
  assert.deepEqual(await readDraft(), draft);
  assert.deepEqual(forbidden,[]);
  assert.deepEqual(errors,[]);
  const result = {
    started, finished:new Date().toISOString(), browser:browser.version(), os:process.platform,
    localOrigin:origin, networkPolicy:'仅允许同源静态 HTTP 资源；拦截所有 /api、跨源和 WebSocket 请求；禁用 Service Worker。',
    officialGame:{level:'001',firstProofColumnIndex:firstColumn,selectedBallId:selectedId,queueBefore:countBefore,queueAfter:after.queue.flat().length},
    editor:{draftName,width:draft.board.width,height:draft.board.height,jsonMatchedAfterSaveAndReload:true},
    requests, distinctStaticPaths:staticPaths.size, staticPaths:[...staticPaths].sort(),
    forbiddenRequests:forbidden, pageErrors:errors
  };
  await mkdir(dirname(output),{recursive:true});
  await writeFile(output,JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({distinctStaticPaths:result.distinctStaticPaths, forbidden:forbidden.length, pageErrors:errors.length, editorRestored:true}));
} finally {
  await browser?.close();
  if (server) await new Promise(done=>server.httpServer.close(done));
}
