import {GAME_VERSION} from './web-version.mjs';

const fields=[
  ['fun','游戏趣味性',['1','2','3','4','5']],['smoothness','操作流畅度',['1','2','3','4','5']],
  ['art','美术表现',['1','2','3','4','5']],['difficulty','关卡难度',['太简单','偏简单','适中','偏难','太难']],
  ['returnIntent','愿意继续游玩吗',['愿意','不确定','不愿意']],['problems','遇到的问题'],['suggestions','建议及意见']
];
export const feedbackKey=scope=>'animal-catcher-feedback-v1:'+scope;
export function feedbackRecord(input){
  const answers={};
  for(const [key,label,choices] of fields){
    const value=input[key];
    if(typeof value!=='string'||(choices?!choices.includes(value):value.length>1000))throw Error('请检查'+label);
    answers[key]=value.trim();
  }
  return {format:'animal-catcher-feedback',version:1,gameVersion:GAME_VERSION,updatedAt:new Date().toISOString(),answers};
}
export function invitationLink(location){
  const url=new URL(location.href);
  if(!['https:','http:'].includes(url.protocol))throw Error('请从网页地址打开游戏后分享');
  const internal=url.searchParams.get('campaign')==='internal';
  url.search='';url.hash='';if(internal)url.searchParams.set('campaign','internal');
  return url.href;
}
export async function shareGame(url,nav,copy){
  if(nav.share){
    try{await nav.share({title:'口袋动物捕捉',url});return '已打开系统分享';}
    catch(error){if(error.name==='AbortError')return '已取消分享';}
  }
  await copy(url);return '已复制游戏链接';
}
export function mountResearch({panel,storage,scope,download}){
  const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text??''});
  const settings=el('section');settings.className='web-research';
  const status=el('p');status.setAttribute('role','status');
  const version=el('p','网页版 V'+GAME_VERSION);settings.append(version);
  function button(text,action,parent=settings){
    const b=el('button',text);b.type='button';b.className='front-button';
    b.onclick=async()=>{try{await action();}catch(e){status.textContent=e.message;}};parent.append(b);return b;
  }
  const dialog=el('dialog');dialog.className='research-dialog';dialog.setAttribute('aria-label','玩家反馈');document.body.append(dialog);
  const form=el('form'),intro=el('p','评分从 1 分到 5 分。请勿填写姓名、电话或联系方式。');
  const notice=el('p');notice.setAttribute('role','status');form.append(el('h2','玩家反馈'),intro);
  const inputs={};
  for(const [key,label,choices] of fields){
    const wrap=el('label',label),input=el(choices?'select':'textarea');input.name=key;
    if(choices){input.required=true;input.append(new Option('请选择',''),...choices.map(x=>new Option(x,x)));}
    else{input.maxLength=1000;input.rows=2;}
    inputs[key]=input;wrap.append(input);form.append(wrap);
  }
  const key=feedbackKey(scope),values=()=>Object.fromEntries(Object.entries(inputs).map(([k,n])=>[k,n.value]));
  function save(){const record={...feedbackRecord(values()),scope};storage.setItem(key,JSON.stringify(record));return record;}
  const actions=el('div');actions.className='research-actions';
  const submit=el('button','保存反馈');submit.type='submit';actions.append(submit);
  form.onsubmit=e=>{e.preventDefault();try{save();notice.textContent='反馈已保存在本机。';}catch(err){notice.textContent='保存失败：'+err.message;}};
  button('导出反馈',()=>{if(form.reportValidity()){try{download(save(),'animal-catcher-feedback.json');notice.textContent='已导出反馈文件。';}catch(e){notice.textContent=e.message;}}},actions);
  button('关闭',()=>dialog.close(),actions);form.append(actions,notice);dialog.append(form);
  button('玩家反馈',()=>{
    form.reset();notice.textContent='';const raw=storage.getItem(key);
    if(raw){
      try{const answers=feedbackRecord(JSON.parse(raw).answers).answers;for(const [k,v] of Object.entries(answers))inputs[k].value=v;}
      catch{notice.textContent='旧反馈无法读取，重新保存前仍会保留。';}
    }
    dialog.showModal();
  });
  const copy=async url=>{
    try{await navigator.clipboard.writeText(url);return;}catch{}
    const field=el('textarea');field.value=url;settings.append(field);field.select();
    if(document.execCommand('copy'))field.remove();else throw Error('请长按或选中上方网址，手动复制。');
  };
  button('复制游戏链接',async()=>{await copy(invitationLink(location));status.textContent='已复制游戏链接';});
  button('分享游戏',async()=>{status.textContent=await shareGame(invitationLink(location),navigator,copy);});
  settings.append(status);panel.append(settings);
  return ()=>storage.removeItem(key);
}
