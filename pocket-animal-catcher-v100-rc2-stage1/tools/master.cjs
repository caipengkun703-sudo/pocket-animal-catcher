const fs=require('node:fs'),path=require('node:path'),url=require('node:url');
const {chromium}=require(path.join(process.argv[2],'node_modules/playwright-core'));
const root=path.resolve(__dirname,'..');
(async()=>{const browser=await chromium.launch({channel:'chrome'}),p=await browser.newPage({viewport:{width:1024,height:1024}});await p.goto(url.pathToFileURL(path.join(root,'index.html')).href);await p.evaluate(()=>{
 const parts=chickRig();document.body.innerHTML='<div id="master">'+parts+'</div>';let st=document.createElement('style');st.textContent='html,body{background:transparent!important}#master{position:relative;width:1024px;height:1024px}.rig,.face{animation:none}';document.head.append(st);});await p.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));await p.screenshot({path:path.join(root,'art/masters/chick-assembled-1024.png'),omitBackground:true});await browser.close();})().catch(e=>{console.error(e);process.exitCode=1});
