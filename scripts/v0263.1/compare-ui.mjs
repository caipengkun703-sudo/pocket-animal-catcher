// Lay out the original screenshots at native CSS resolution, without redrawing any game scene.
import assert from 'node:assert/strict';
import {join,resolve} from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
const root=resolve('docs/v0263.1/ui'),browser=await chromium.launch({channel:'chrome'}),titles={wechat:'微信小游戏',web:'网页玩家端',home:'首页',battle:'挑战界面'};
try{
  for(const scene of ['home','battle']){
    const page=await browser.newPage({viewport:{width:1624,height:940},deviceScaleFactor:1});
    const cards=[];
    for(const platform of ['wechat','web'])for(const phase of ['before','after']){
      const asset=join(root,phase,platform+'-'+scene+'.png'),data=await readFile(asset);
      assert.equal(data.readUInt32BE(16),390);assert.equal(data.readUInt32BE(20),844);
      cards.push('<figure><figcaption>'+titles[platform]+' · '+(phase==='before'?'V0.26.3':'V0.26.3.1')+'</figcaption><img src="data:image/png;base64,'+data.toString('base64')+'"></figure>');
    }
    await page.setContent('<meta charset=utf-8><style>*{box-sizing:border-box}body{background:#eff4ef;color:#284d38;font:600 18px system-ui;margin:12px}h1{font-size:23px;margin:0 0 10px}main{display:flex;gap:12px;}figure{margin:0;}figcaption{margin-bottom:6px;}img{display:block;border:none;width:390px;height:844px;}</style><h1>'+titles[scene]+' · 同尺寸实测对照</h1><main>'+cards.join('')+'</main>');
    await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));await page.screenshot({path:join(root,scene+'-comparison.png')});await page.close();
  }
}finally{await browser.close();}
