import {confirmDialog} from '../packages/ui/confirm-dialog.mjs';
import {openBrowserSave} from '../packages/player-save/browser.mjs';
import {createPlayerSave} from '../packages/player-save/model.mjs';

function element(tag,text,cls) {
  const el=document.createElement(tag);
  if(text)el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
function download(file,name) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(file)],{type:'application/json'}));
  const a=element('a');a.href=url;a.download=name+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function describe(data) {
  return '已通关 '+Object.keys(data.player.completed).length+' 关，已收集 '+Object.keys(data.player.unlocked).length+
    ' 种动物，累计签到 '+(data.economy?.signIn.count ?? 0)+' 天';
}
export async function mountPlayerSave({databaseName,storage}) {
  let save,error;
  try {
    save=createPlayerSave(await openBrowserSave({name:databaseName,storage}));
    await save.start();
  } catch(e){error=e;}
  const panel=element(error?'section':'details',null,'player-save-panel');
  const title=element(error?'h2':'summary',error?'本地存档需要恢复':'本地存档'); panel.append(title);
  if(error) {
    panel.setAttribute('role','alert');
    panel.append(element('p','已保留原数据。'+error.message));
    document.body.replaceChildren(panel);
  }else {
    document.querySelector('#settingsPage .front-panel').append(panel);
    panel.append(element('p','备份含通关与收藏、体力与道具、未结束的挑战、教学及设置。'));
  }
  const status=element('p');status.setAttribute('role','status');
  const controls=element('div',null,'player-save-actions');panel.append(controls,status);
  let busy=false;
  async function run(action) {
    if(busy)return; busy=true;
    try {status.textContent='';await action();}catch(e){status.textContent=e.message;}finally{busy=false;}
  }
  function button(label,action) {
    const b=element('button',label,'front-button');b.type='button';b.onclick=()=>run(action);controls.append(b);return b;
  }
  if(save) {
    async function apply(prepared) {
      if(!await confirmDialog((prepared.migration?prepared.migration+'。\n':'')+describe(prepared.data)+
        '。恢复此存档并重新载入游戏？替换前的记录会保存在本机。',{title:'恢复本地存档？'}))return;
      await save.restore(prepared);location.reload();
    }
    if(!error)button('导出完整存档',async()=>{
      download(await save.export(),'animal-catcher-player-backup');status.textContent='完整存档已导出。';
    });
    const input=element('input');input.type='file';input.accept='.json,application/json';input.hidden=true;
    input.setAttribute('aria-label','完整存档文件');panel.append(input);
    input.onchange=()=>run(async()=>{
      const file=input.files?.[0];input.value='';if(!file)return;
      let json;try{json=JSON.parse(await file.text());}catch{throw Error('文件无法解析为存档 JSON，原数据已保留');}
      await apply(await save.prepare(json));
    });
    button('从文件恢复存档',()=>input.click());
    button('恢复导入前的记录',async()=>apply(await save.prepareRecovery('before-import')));
    if(error){
      button('恢复上一次自动存档',async()=>apply(await save.prepareRecovery('checkpoint')));
      button('导出损坏数据',async()=>download(await save.diagnostic(),'animal-catcher-save-diagnostic'));
    }
  }
  if(error){
    button('重新读取',()=>location.reload());
    return false;
  }
  return true;
}
