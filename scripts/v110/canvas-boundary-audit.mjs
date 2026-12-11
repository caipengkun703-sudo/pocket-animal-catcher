// Run with: node scripts/v110/canvas-boundary-audit.mjs <review build> <report.json>
import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile, writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';

const [directory, output] = process.argv.slice(2);
assert.ok(directory && output,'Pass the review build directory and output JSON path');
assert.equal(JSON.parse(await readFile(path.join(directory,'game.json'))).openDataContext,'ranking-open-data');

function enforceOpenDataCanvasRules() {
  const audit = window.canvasBoundary = {violations:[],radiuses:{enter:[],leave:[]},phase:'idle',sharedBlits:0};
  let main;
  const shared = document.createElement('canvas');
  function reject(action) { audit.violations.push(action); throw Error(action); }
  for (const canvasContext of [CanvasRenderingContext2D.prototype, OffscreenCanvasRenderingContext2D.prototype]) {
    for (const which of ['drawImage','createPattern','getImageData']) {
      const original = canvasContext[which];
      canvasContext[which] = function(...args) {
        if (which === 'getImageData' && (this.canvas === main || this.canvas === shared)) reject('read protected canvas');
        if (which !== 'getImageData' && args[0] === main) reject('copy main canvas');
        if (which !== 'getImageData' && args[0] === shared && (this.canvas !== main || which !== 'drawImage')) reject('copy shared canvas off-screen');
        return original.apply(this,args);
      };
    }
  }
  const getCanvas = wx.createCanvas;
  wx.createCanvas = function() {
    const c = getCanvas.call(wx); main = c;
    const ctx = c.getContext('2d'), draw = ctx.drawImage.bind(ctx), arc = ctx.arc.bind(ctx);
    // The existing host wraps drawImage on the main context itself.
    ctx.drawImage = (image,...rest) => {
      if (image === main) reject('copy main canvas');
      if (image === shared) audit.sharedBlits++;
      return draw(image,...rest);
    };
    let irisRadius;
    const begin = ctx.beginPath.bind(ctx), clip = ctx.clip.bind(ctx);
    ctx.beginPath = () => { irisRadius = undefined; return begin(); };
    ctx.arc = (x,y,r,...rest) => {
      if (Math.abs(x-innerWidth/2)<0.001 && Math.abs(y-innerHeight/2)<0.001) irisRadius=r;
      return arc(x,y,r,...rest);
    };
    ctx.clip = (...args) => {
      if (irisRadius !== undefined && audit.radiuses[audit.phase]) audit.radiuses[audit.phase].push(irisRadius);
      return clip(...args);
    };
    for (const name of ['toDataURL','toBlob']) c[name]=()=>reject('export main canvas');
    return c;
  };
  Object.assign(wx,{
    getAccountInfoSync:()=>({miniProgram:{envVersion:'trial'}}),
    getNetworkType:o=>o.success({networkType:'wifi'}),
    getPrivacySetting:o=>o.success({needAuthorization:false}),
    getSetting:o=>o.success({authSetting:{'scope.WxFriendInteraction':true}}),
    authorize:o=>o.success({}),
    getOpenDataContext:()=>({canvas:shared,postMessage(){}}),
  });
}

const report={environment:'Desktop Chrome, real candidate game.js and touch input; offline SDK boundary; no WeChat users or cloud calls.',errors:[],touches:[]};
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
try {
  const h=await openHost(browser,{directory,report,output:path.dirname(output),beforeGame:enforceOpenDataCanvasRules});
  try {
    await h.tap('排行榜');await h.tap('参与上榜');
    await h.page.waitForFunction(()=>canvasBoundary.sharedBlits>0);
    await h.tap('返回');await h.label('开始捕捉');
    await h.page.evaluate(()=>canvasBoundary.phase='enter');
    await h.tap('开始捕捉');await h.label('捕捉进度');await h.page.waitForTimeout(750);
    assert.ok(await h.session(),'normal challenge is active');
    await h.page.touchscreen.tap(365,90);await h.tap('退出挑战');await h.label('退出当前挑战？');
    await h.page.evaluate(()=>canvasBoundary.phase='leave');
    await h.tap('退出挑战');await h.label('开始捕捉');await h.page.waitForTimeout(750);
    await h.tap('玩法');await h.label('玩法说明');
    Object.assign(report,await h.page.evaluate(()=>window.canvasBoundary));
    const {enter,leave}=report.radiuses;
    assert.ok(enter.length>=2 && enter[0]<enter.at(-1), 'circle expands on enter');
    assert.ok(leave.length>=2 && leave[0]>leave.at(-1), 'circle contracts on exit');
    assert.deepEqual(report.violations,[]);assert.deepEqual(report.errors,[]);
    report.passed=true;
  } finally { await h.close(); }
} finally { await writeFile(output,JSON.stringify(report,null,2)+'\n');await browser.close(); }
console.log('PASS',report.binary.sha256,report.radiuses.enter.length,report.radiuses.leave.length,report.sharedBlits);
