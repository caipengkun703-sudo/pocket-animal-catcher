// Save untouched screenshots from both installed player builds at identical CSS dimensions.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {servePlayer} from '../v0242/serve-player.mjs';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';

const [phase,project='.',only]=process.argv.slice(2);
assert(['before','after'].includes(phase));
const base=resolve(project),output=resolve('docs/v0263.1/ui',phase);
const size={width:390,height:844},display={top:47,bottom:34,capsuleBottom:75,dpr:2};
await mkdir(output,{recursive:true});
const sha=b=>createHash('sha256').update(b).digest('hex');
const browser=await chromium.launch({channel:'chrome'});

async function shoot(page,report,platform,screen){
  const name=platform+'-'+screen+'.png',file=join(output,name);
  const bytes=await page.screenshot({path:file,scale:'css'});
  assert.equal(bytes.readUInt32BE(16),size.width);assert.equal(bytes.readUInt32BE(20),size.height);
  report.screens.push({name,width:size.width,height:size.height,bytes:bytes.length,sha256:sha(bytes)});
}
async function captureWx(){
  const report={platform:'Windows Chrome offline Canvas with the emitted game.js, emulated WeChat platform interfaces',phase,version:browser.version(),size,display,touches:[],screens:[],errors:[]};
  const directory=join(base,'wechat-minigame/dist'),h=await openHost(browser,{output,report,size,display,directory});
  try{
    await h.label('开始捕捉');
    await h.page.waitForFunction(()=>testProbe.art.length>0);
    report.home=(await h.labels()).map(l=>l.t);
    await shoot(h.page,report,'wechat','home');
    await h.tap('开始捕捉');await h.label('捕捉槽位');await h.page.waitForTimeout(200);
    const session=await h.session();assert.equal(session.runtime.slots.length,5);
    report.stage={id:session.levelId,queueBalls:session.runtime.queue.flat().length,remaining:session.runtime.grid.filter(c=>c>=0).length};
    report.battle=(await h.labels()).map(l=>l.t);
    await shoot(h.page,report,'wechat','battle');
    assert.deepEqual(report.errors,[]);report.passed=true;
  } finally {await writeFile(join(output,'wechat.json'),JSON.stringify(report,null,2)+'\n');await h.close();}
}
async function captureWeb(){
  const directory=join(base,'player-dist'),site=await servePlayer({port:0,directory});
  const context=await browser.newContext({viewport:size,deviceScaleFactor:display.dpr,isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const page=await context.newPage(),report={platform:'Windows Chrome mobile touch emulation, stand-alone production player served over local HTTP',phase,version:browser.version(),size,screens:[],errors:[]};
  const log=async()=>page.locator('body').innerText();
  page.on('pageerror',e=>report.errors.push(e.message));
  try{
    await page.goto(site.origin+'/play/');await page.locator('#frontStart').waitFor();
    if(phase==='before'){
      await page.locator('#replayTutorial').waitFor({state:'attached'});
      const skip=page.getByRole('button',{name:'跳过教学',exact:true});
      if(await skip.isVisible()){await skip.tap();report.dismissedHistoricalTutorial=true;}
    }
    await page.waitForFunction(()=>{const b=document.getElementById('frontStart');return b&&!b.disabled&&b.textContent.includes('开始');});
    await page.evaluate(async()=>{await document.fonts.ready;const visible=[...document.images].filter(e=>e.getClientRects().length);await Promise.all(visible.map(e=>e.decode().catch(()=>{})));});
    await page.waitForTimeout(180);report.documentTitle=await page.title();
    report.entrySha256=sha(await readFile(join(directory,'index.html')));report.home=await log();
    await shoot(page,report,'web','home');
    await page.locator('#frontStart').tap();await page.locator('#board .pixel').first().waitFor();await page.waitForTimeout(240);
    report.battle=await log();await shoot(page,report,'web','battle');
    assert.deepEqual(report.errors,[]);report.passed=true;
  } finally{await writeFile(join(output,'web.json'),JSON.stringify(report,null,2)+'\n');await context.close();await site.close();}
}
try {
  if(!only||only==='wechat')await captureWx();
  if(!only||only==='web')await captureWeb();
}finally{await browser.close();}
