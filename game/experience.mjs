import {confirmDialog} from '../packages/ui/confirm-dialog.mjs';
import {releaseControls} from './release-status.mjs';
import {mountResearch} from './player-research.mjs';
import './player-web.css';
import {analyticsFor} from './analytics.mjs';
import {mountTutorial} from './tutorial.mjs';
import './experience.css';

function node(tag,text='',className=''){
  const el=document.createElement(tag);el.textContent=text;if(className)el.className=className;return el;
}
function download(data,name='animal-catcher-internal-backup.json',csv=false){
  const url=URL.createObjectURL(new Blob([csv?data:JSON.stringify(data,null,2)],{type:csv?'text/csv;charset=utf-8':'application/json'}));
  const link=node('a');link.href=url;link.download=name;
  link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function mountExperience({storage,internalTest,testStore,testProfile,hasLevels,online=false}){
  const panel=document.querySelector('#settingsPage .front-panel');
  const scope=internalTest?'internal':'official',analytics=analyticsFor(scope);
  if(typeof __PUBLIC_PLAYER__!=='undefined'&&__PUBLIC_PLAYER__)releaseControls(panel,window.playerWorkerRegistration);
  const resetFeedback=mountResearch({panel,storage,scope,download});
  const tutorial=mountTutorial({storage,scope,enabled:()=>testProfile?.tutorial??true,onEvent(type,d){
    void analytics.record(type,{lesson:d.lessonId},{id:d.sessionId,levelId:d.levelId,version:d.levelVersion});
  }});
  const message=node('p','','experience-status');message.setAttribute('role','status');
  function button(text,action,id){
    const b=node('button',text,'front-button');b.type='button';if(id)b.id=id;
    b.addEventListener('click',async()=>{
      b.disabled=true;
      try{message.textContent='';await action();}
      catch(err){message.textContent=err?.message??'操作失败，请重试';}
      finally{b.disabled=false;}
    });return b;
  }
  const replay=button('重新体验教学',()=>tutorial.open(),'replayTutorial');
  replay.disabled=testProfile?.tutorial===false;panel.prepend(replay);
  if((hasLevels||internalTest)&&(testProfile?.tutorial??true))tutorial.offer();
  const section=node('details','','experience-settings');section.append(node('summary','测试与数据'));
  section.append(node('p','匿名操作记录仅保存在当前浏览器，可导出供体验分析。'));
  const exports=node('div','','experience-actions');
  for(const format of ['json','csv'])exports.append(button('导出行为 '+format.toUpperCase(),()=>analytics.download(format)));
  section.append(exports,message);panel.append(section);
  const switchMode=node('a',internalTest?'返回正式百关':'进入内部玩家测试','front-button experience-switch');
  switchMode.href=internalTest?'?campaign=expert100-v2':'?campaign=internal';
  if(!internalTest){if(!online || (typeof __ONLINE_PLAYER__!=='undefined'&&!__ONLINE_PLAYER__))section.append(switchMode);return;}
  document.body.classList.add('internal-playtest');
  const badge=node('p','内部玩家测试 · 独立存档','internal-badge');
  document.querySelector('#front .front-head').after(badge);
  const group=node('fieldset');group.append(node('legend','内部测试选项'));
  const inputs={};
  for(const [key,label] of [['unlimitedEnergy','关闭体力限制'],['simulatedAds','启用模拟广告'],['tutorial','启用互动教学'],['anyLevel','允许任选关卡']]){
    const wrap=node('label'),input=node('input');input.type='checkbox';input.checked=testProfile[key];input.name=key;
    wrap.append(input,document.createTextNode(label));inputs[key]=input;group.append(wrap);
  }
  const admin=testStore.playtest;
  {
    for(const format of ['json','csv']){
      const output=button('导出测试摘要 '+format.toUpperCase(),async()=>{
        const {playtestSummary,summaryCsv}=await import('../packages/playtest/summary.mjs');
        const [backup,raw]=await Promise.all([admin.backup(),analytics.exportData()]);
        const report=playtestSummary(backup,raw.events);
        download(format==='csv'?summaryCsv(report):report,'animal-catcher-test-summary.'+format,format==='csv');
      });
      exports.append(output);
    }
  }
  group.append(button('应用内测选项',async()=>{
    const changes={revision:testProfile.revision};
    for(const [key,input] of Object.entries(inputs))changes[key]=input.checked;
    await admin.saveProfile(changes);location.reload();
  }));
  section.open=true;
  const reset=button('重置测试玩家存档',async()=>{
    if(!await confirmDialog('清空本浏览器的测试进度、库存、教学及匿名行为记录？此操作无法撤销。',{title:'重置测试玩家存档？'}))return;
    await admin.resetPlayer();await analytics.reset();tutorial.reset();resetFeedback();
    for(const key of ['captureSound','captureHomeMusic','captureVibration','animalCatcherToolsV019'])storage.removeItem('animal-catcher-internal:'+key);
    location.reload();
  });
  section.append(group,button('导出内测存档',async()=>{
    const data=await admin.backup();data.tutorial=tutorial.progress();download(data);
  }),reset,switchMode);
}
