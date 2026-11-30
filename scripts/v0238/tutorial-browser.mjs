import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {fileURLToPath} from 'node:url';
import {EXPERT_DATABASE} from '../../game/expert-content.mjs';

const root=process.env.GAME_ORIGIN??'http://127.0.0.1:5258';
const out=new URL('../../docs/v0238/tutorial/',import.meta.url);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??'chrome'});
try {
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:1});
  const page=await ctx.newPage(),errors=[],steps=[];
  page.on('pageerror',e=>errors.push(e.message));
  const dialog=page.locator('#interactiveTutorial');
  const within=label=>dialog.getByRole('button',{name:label,exact:true});
  const save=async name=>page.screenshot({path:fileURLToPath(new URL(name+'.png',out))});
  const playerSnapshot=()=>page.evaluate(async dbName=>{
    const db=await new Promise((ok,no)=>{const req=indexedDB.open(dbName);req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);});
    try {
      const result={};
      await Promise.all(['economy','player'].map(store=>new Promise((ok,no)=>{
        const req=db.transaction(store).objectStore(store).get('current');
        req.onsuccess=()=>{const v=req.result;
          result[store]=store==='player'?v??null:{energy:v.energy.value,inventory:v.inventory,sessions:v.sessions,ads:v.ads,ledger:v.ledger};
          ok();};req.onerror=()=>no(req.error);
      })));
      return result;
    } finally {db.close();}
  },EXPERT_DATABASE);
  async function click(id) {
    const btn=dialog.locator('[data-ball-id="'+id+'"]');
    await btn.tap();
    steps.push({lesson:await dialog.getAttribute('data-lesson'),tapBall:id,step:Number(await dialog.getAttribute('data-step')),result:await dialog.getAttribute('data-outcome')});
  }
  async function action(label){await within(label).tap();steps.push({button:label});}
  const progress=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('animal-catcher-tutorial-v1:official')));
  await page.goto(root+'/game/?campaign=expert100-v2');
  await page.locator('#frontStart:not(:disabled)').waitFor();
  const initial=await playerSnapshot();
  await page.getByRole('button',{name:'开始教学',exact:true}).tap();
  await click(1);await click(2);assert.equal(await dialog.getAttribute('data-outcome'),'win');await save('t01-match');
  await action('下一课');await click(1);
  assert.equal(await dialog.locator('[data-zone=normal] .tut-slot .tut-face').innerText(),'8');
  assert.equal(await dialog.locator('.tut-cell[style]').count(),16);
  await save('t02-inner-before-outer');
  await page.reload();await page.locator('#frontStart:not(:disabled)').waitFor();
  assert.deepEqual((await progress()).completed,['T01']);
  await page.getByRole('button',{name:'继续教学',exact:true}).tap();
  assert.equal(await dialog.getAttribute('data-lesson'),'T02');assert.equal(await dialog.getAttribute('data-step'),'0');
  await click(1);await click(2);
  await action('下一课');for(const id of [1,2,3,4,5])await click(id);
  assert.equal(await dialog.getAttribute('data-outcome'),'lose');
  assert.equal(await dialog.locator('[data-zone=normal] .tut-face').count(),5);
  await save('t03-five-slots-full');await action('再试一次');
  for(const id of [6,1,2,3,4,5])await click(id);
  assert.equal(await dialog.getAttribute('data-outcome'),'win');
  await action('下一课');
  // Observe the actual simultaneously visible flight DOM independently of the
  // engine test. Touch events drive choices through the same public buttons.
  await page.evaluate(()=>{
    const data={peak:0,peakWhileLastSelectable:0,maxParticles:0,distinctBallGroups:[]};
    const observer=new MutationObserver(()=>{
      const particles=[...document.querySelectorAll('#interactiveTutorial .tut-particle')];
      const ids=[...new Set(particles.map(p=>p.dataset.ballId))];
      data.peak=Math.max(data.peak,ids.length);data.maxParticles=Math.max(data.maxParticles,particles.length);
      if(document.querySelector('#interactiveTutorial [data-ball-id="4"]:enabled'))data.peakWhileLastSelectable=Math.max(data.peakWhileLastSelectable,ids.length);
      if(ids.length>=3&&!data.distinctBallGroups.includes(ids.sort().join(',')))data.distinctBallGroups.push(ids.join(','));
    });
    observer.observe(document.querySelector('#interactiveTutorial .tut-fx'),{childList:true});
    window.tutorialMotion={data,observer};
  });
  await click(1);await click(2);await click(3);
  await page.waitForFunction(()=>window.tutorialMotion.data.peakWhileLastSelectable>=3);
  await save('t04-parallel');await click(4);
  const motion=await page.evaluate(()=>{window.tutorialMotion.observer.disconnect();return window.tutorialMotion.data;});
  assert.ok(motion.peak>=3&&motion.maxParticles<=8);
  await action('下一课');await save('t05-bond');
  for(const id of [1,3,4,5])await click(id);
  assert.equal(await dialog.getAttribute('data-outcome'),'lose');await action('练习救援');
  assert.equal(await dialog.locator('[data-zone=rescue] .tut-face').count(),2);
  assert.equal(await dialog.locator('[data-zone=normal] .tut-face').count(),3);
  await action('练习随手拿');
  const layouts=[];
  for(const [width,height] of [[360,640],[375,667],[390,844],[393,852],[430,932]]){
    await page.setViewportSize({width,height});
    const layout=await dialog.evaluate(d=>{
      const bounds=d.getBoundingClientRect();
      const controls=[...d.querySelectorAll('button:not(:disabled)')].filter(b=>b.offsetWidth).map(b=>b.getBoundingClientRect());
      return {horizontalOverflow:d.scrollWidth>d.clientWidth||document.documentElement.scrollWidth>innerWidth,
        allVisible:controls.every(r=>r.x>=0&&r.y>=0&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5),
        overlaps:controls.some((a,i)=>controls.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)),
        height:Math.round(bounds.height)};
    });
    assert.ok(!layout.horizontalOverflow&&layout.allVisible&&!layout.overlaps);layouts.push({width,height,...layout});
  }
  await page.setViewportSize({width:390,height:844});await save('t05-rescue-grab');
  // Sample inside the page from the moment of selection. An overloaded host may
  // return from a touch command after a short, genuine flight has already landed.
  await page.evaluate(()=>{
    window.tutorialRescueZones=[];
    const observer=new MutationObserver(()=>{
      const zones=[...new Set([...document.querySelectorAll('#interactiveTutorial .tut-particle')].map(p=>p.dataset.zone))];
      if(zones.length===2){window.tutorialRescueZones=zones;observer.disconnect();}
    });
    observer.observe(document.querySelector('#interactiveTutorial .tut-fx'),{childList:true});
  });
  await Promise.all([
    click(7),
    page.waitForFunction(()=>window.tutorialRescueZones.length===2).then(()=>save('t05-mixed-zone-flights'))
  ]);
  const rescueFlightZones=await page.evaluate(()=>window.tutorialRescueZones);
  assert.deepEqual(rescueFlightZones.sort(),['normal','rescue']);
  await click(6);assert.equal(await dialog.getAttribute('data-outcome'),'win');
  await action('完成教学');
  assert.deepEqual((await progress()).completed,['T01','T02','T03','T04','T05']);
  assert.deepEqual(await playerSnapshot(),initial);
  await page.reload();await page.locator('#frontStart:not(:disabled)').waitFor();
  assert.deepEqual((await progress()).completed,['T01','T02','T03','T04','T05']);
  assert.equal(await page.getByRole('button',{name:'开始教学',exact:true}).count(),0);
  await page.locator('#frontSettings').tap();await page.locator('#replayTutorial').tap();
  await dialog.locator('[data-lesson="T04"]').tap();await click(1);await click(2);await click(3);
  assert.ok(await dialog.locator('.tut-particle').count()>0);
  await action('跳过教学');
  assert.equal(await dialog.locator('.tut-particle').count(),0);assert.equal(await dialog.isVisible(),false);
  assert.equal((await progress()).skipped,true);assert.deepEqual(await playerSnapshot(),initial);
  const tutorialEvents=await page.evaluate(async()=>{
    const db=await new Promise((ok,no)=>{const q=indexedDB.open('animal-catcher-analytics-v1-official');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});
    try{return await new Promise((ok,no)=>{const q=db.transaction('events').objectStore('events').getAll();q.onsuccess=()=>ok(q.result.filter(r=>r.type.startsWith('tutorial_')));q.onerror=()=>no(q.error);});}
    finally{db.close();}
  });
  const starts=tutorialEvents.filter(e=>e.type==='tutorial_start'),ends=tutorialEvents.filter(e=>e.type==='tutorial_complete');
  assert.equal(starts.length,7);assert.deepEqual(ends.map(e=>e.levelId),['T01','T02','T03','T04','T05']);
  for(const e of ends)assert.ok(starts.some(s=>s.sessionId===e.sessionId&&s.levelId===e.levelId));
  assert.equal(tutorialEvents.filter(e=>e.type==='tutorial_skip').length,1);
  assert.deepEqual(errors,[]);
  const evidence={environment:{browser:browser.version(),platform:process.platform,emulation:'390×844 CSS px, touch input, headless Chrome; no physical phone'},
    origin:root,actualHomeAndSettings:true,steps,motion,rescueFlightZones,layouts,tutorialEvents,resumedIncompleteLessonAtStart:true,skipCancelledActiveParticles:true,completed:(await progress()).completed,
    skipFromSettings:true,restoredAfterRefresh:true,officialLedgerInventoryEnergyAndCollectionUnchanged:true,
    officialPlayerBefore:initial,errors};
  await writeFile(new URL('record.json',out),JSON.stringify(evidence,null,2)+'\n');
  console.log('PASS: five interactive lessons, actual multi-lane flights',JSON.stringify(motion),'and isolated performance of all teaching actions.');
}finally{await browser.close();}
