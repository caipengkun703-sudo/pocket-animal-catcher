const el=(tag,text='',cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls});
const button=(text,fn)=>{const b=el('button',text,'economy-button');b.type='button';b.onclick=fn;return b;};
function dialog(title){const d=el('dialog','','economy-dialog');d.append(el('h2',title));document.body.append(d);return d;}
export function simulatedAdAdapter(){return {kind:'simulated',play({signal,onState}){return new Promise(resolve=>{
  const d=dialog('测试广告 · 不是真实商业广告'),status=el('p','加载中…'),bar=el('progress');bar.max=4;bar.value=0;
  let ended=false,timer,loading;
  const end=value=>{if(ended)return;ended=true;clearTimeout(loading);clearInterval(timer);signal.removeEventListener('abort',abort);d.close();d.remove();resolve(value);};
  const abort=()=>end('closed');signal.addEventListener('abort',abort,{once:true});d.oncancel=e=>{e.preventDefault();end('closed');};
  const failure=button('模拟加载失败',()=>end('load-failed')),playFail=button('模拟播放失败',()=>end('play-failed'));playFail.disabled=true;
  d.append(status,bar,el('p','完整观看4秒后发放奖励。提前关闭或失败没有奖励。'),button('提前关闭',()=>end('closed')),failure,playFail);d.showModal();
  loading=setTimeout(async()=>{if(ended)return;try{await onState('playing');if(ended)return;failure.disabled=true;playFail.disabled=false;status.textContent='播放中 · 4秒';let n=0;timer=setInterval(()=>{bar.value=++n;status.textContent=`播放中 · ${4-n}秒`;if(n===4)end('completed');},1000);}catch{end('load-failed');}},700);
});}};}
