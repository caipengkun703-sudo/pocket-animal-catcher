const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),src=path.resolve(process.argv[2]);process.chdir(src);
(async()=>{const {chromium}=require(path.join(src,'node_modules/playwright-core'));const {openHost}=await import(pathToFileURL(path.join(src,'wechat-minigame/tests/operations-host.mjs')));
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files']});
const report={touches:[],errors:[],source:'v1.0.0 accepted binary, Windows Chrome offline WeChat Canvas host, isolated empty QA storage',viewport:[390,844]};
try{const h=await openHost(browser,{directory:path.join(src,'wechat-minigame/dist'),report,output:path.join(root,'evidence'),practiceStatus:'completed'});
await h.label('开始捕捉');await h.page.waitForTimeout(1300);await h.page.screenshot({path:path.join(root,'evidence/old-home.png')});await h.tap('开始捕捉');await h.label('捕捉槽位');await h.page.waitForTimeout(500);await h.page.screenshot({path:path.join(root,'evidence/old-battle.png')});await h.close();if(report.errors.length)throw Error(report.errors.join(';'));fs.writeFileSync(path.join(root,'evidence/baseline-screens.json'),JSON.stringify(report,null,2));}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
