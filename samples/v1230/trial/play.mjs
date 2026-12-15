import {GameSession} from '../../../wechat-minigame/src/session.ts';
import {PresentationClock} from '../../../wechat-minigame/src/presentation-clock.ts';
import {BoardTexture} from '../../../wechat-minigame/src/board-texture.ts';
import {BallAtlas} from '../../../wechat-minigame/src/ball-atlas.ts';
import {CaptureTimeline,drawCaptureMotion,MOTION} from '../../../wechat-minigame/src/capture-timeline.ts';
import {webBall,slotRing,surface} from '../../../wechat-minigame/src/web-paint.ts';
import {theme as gameTheme} from '../../../wechat-minigame/src/rc2-theme.ts';
import {queueBondDisplay,bondRoute,roundedBond} from '../../../game/bond-display.mjs';
import {circle} from '../../../wechat-minigame/src/paint.ts';

import {fitPage} from '../../../wechat-minigame/src/layout.ts';
import {webBattleLayout} from '../../../wechat-minigame/src/web-layout.ts';
const $=s=>document.querySelector(s);
const {samples,art,sound,mix}=JSON.parse($('#pack').textContent);
$('#pack').remove();
document.body.style.setProperty('--sky','url('+art.sky+')');
$('#logo').src=art.logo;
$('#book').src=art['open-album'];
$('#journal-icon').src=art.book;
const canvas=$('#canvas'),ctx=canvas.getContext('2d'),field=$('#field');
const make=(width,height)=>Object.assign(document.createElement('canvas'),{width,height});
const board=new BoardTexture(make),spheres=new BallAtlas(make);
const clock=new PresentationClock(()=>performance.now());
const time=()=>clock.now();
let selected=0,sample,entry,game,events,total,stepStart,geometry,ended,tab='art',raf;
let muted=false,voicePool=[],variant=0,toastTimer,priorSlots;
const lastCue=new Map();
function quiet(){
  for(const voice of voicePool)voice.pause();
  lastCue.clear();
}
function cue(kind){
  if(muted||clock.paused||!sound)return;
  const suction=kind==='capture'||kind==='hit';
  const shell=['open','land','close'].includes(kind);
  const group=suction?'suction':shell?'shell':kind;
  const gap=suction?130:shell?110:kind==='full'?115:55;
  const t=performance.now();
  if(t-(lastCue.get(group)??-Infinity)<gap)return;
  lastCue.set(group,t);
  const key=suction?(kind==='hit'?'hit-':'suck-')+(variant++%3+1):kind;
  if(!sound[key])return;
  let voice=voicePool.find(a=>a.paused||a.ended);
  if(!voice && voicePool.length>=4){
    if(!['win','fail','full'].includes(kind))return;
    voice=voicePool[0];voice.pause();
  }
  if(!voice){voice=new Audio();voicePool.push(voice)}
  voice.src=sound[key];
  voice.volume=(mix.eventVolume[kind]??.7)*.8;
  voice.play().catch(()=>{});
}
const timeline=new CaptureTimeline(cue);
function soundIcon(){
  $('#sound').innerHTML='<svg viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3Z"/><path d="'+(muted?'M16 9l6 6M16 15l6-6':'M16 8q4 4 0 8M19 5q7 7 0 14')+'"/></svg>';
  $('#sound').setAttribute('aria-label',muted?'开启音效':'关闭音效');
}
soundIcon();
$('#sound').onclick=()=>{muted=!muted;quiet();soundIcon();cue('click')};
const query=new URLSearchParams(location.search);let mode=query.get('v')==='compare'?'new':'old',blind=false,pair;
const modeLabel=()=>mode==='new'?'建议配置':'当前配置';
const buttons=samples.map(({id},index)=>{
  const button=document.createElement('button');
  button.className='sample';button.dataset.id=id;
  button.onclick=()=>{if(selected!==index)start(index)};
  $('#samples').append(button);return button;
});
const storageKey='pocket-animal.stage2.3.queue-review.1'
const notes=Object.create(null)
let persistent=true
try{Object.assign(notes,JSON.parse(localStorage.getItem(storageKey)||'{}'))}catch{persistent=false}
const key=s=>s.old.proof.fingerprint+(s.new?'-'+s.new.proof.fingerprint:'')
const status=s=>notes[key(s)]?.result||'待验'
const theme=$('#theme'),jump=$('#jump')
let activeFilter=query.get('group')==='compare'?'switch':''
function fillMenu(){
  theme.replaceChildren(new Option('全部 125 关',''))
  if(blind)activeFilter=''
  if(!blind){
    for(const label of ['家养','森林','草原','海洋','动物园'])if(samples.some(s=>s.theme===label))theme.add(new Option(label,label))
    theme.add(new Option('8 关对照','switch'))
    theme.add(new Option('32 关复核','flag'))
    theme.add(new Option('前十关','early'))
    theme.add(new Option('高难十关','hard'))
    theme.add(new Option('锁定十关','frozen'))
  }
  theme.value=activeFilter;theme.disabled=blind
  jump.replaceChildren()
  for(const [i,s] of samples.entries()){
    const show=!activeFilter||s.theme===activeFilter||activeFilter==='switch'&&s.new||activeFilter==='flag'&&s.group32||activeFilter==='hard'&&s.hard||activeFilter==='early'&&s.beginner||activeFilter==='frozen'&&s.frozen
    buttons[i].hidden=!show
    if(show)jump.add(new Option('第 '+s.order+' 关'+(s.new?' ★':'')+(blind?'':' · '+s.name),String(i)))
  }
  jump.value=String(selected)
}
theme.onchange=()=>{
 activeFilter=theme.value;fillMenu()
 if(buttons[selected].hidden)start(Number(jump.options[0].value))
}
jump.onchange=()=>start(Number(jump.value))
function review(panel){
 panel.innerHTML='<h3>第 '+pair.order+' 关 · '+(modeLabel())+'</h3><p id="risk"></p><label>试玩结论<select id="opinion"></select></label><label>试玩感受及决定<textarea id="memo" maxlength="800" rows="5" placeholder="例如第几步开始卡住、换位后是否仍有挑战"></textarea></label><div id="actions"><button id="save">保存记录</button><button id="export">导出记录</button></div><p id="saved" role="status"></p>'
 $('#risk').textContent=pair.new?'同一关两版共享一条验收记录。保存时会记录当前试玩的配置。':'本关无换位建议。'
 const input=$('#opinion'),memo=$('#memo'),saved=$('#saved')
 for(const s of (pair.new?['待验','保留当前','建议采用换位','还需调整','需要复测']:['待验','保留当前','需要复测']))input.add(new Option(s,s))
 input.value=status(pair)
 memo.value=notes[key(pair)]?.text||''
 function hint(message=''){saved.textContent=message+(persistent?'仅保存在当前浏览器。':'仅本次打开有效，请导出。')+' 已记录 '+samples.filter(s=>notes[key(s)]).length+' / '+samples.length}
 hint()
 $('#save').onclick=()=>{
  notes[key(pair)]={result:input.value,text:memo.value,time:new Date().toISOString(),mode:modeLabel()}
  try{localStorage.setItem(storageKey,JSON.stringify(notes));persistent=true}catch{persistent=false}
  buttons[selected].dataset.review=status(pair)
  hint('已保存。')
 }
 $('#export').onclick=()=>{
  const list=samples.map(s=>({order:s.order,id:s.id,fingerprint:key(s),...notes[key(s)]}))
  const a=document.createElement('a');a.download='stage23-review.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(list,null,2)],{type:'application/json'}))
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }
}

function identity(){
  fillMenu();
  const label=blind?'猜猜是谁':pair.name;
  $('body').classList.toggle('blind',blind);
  $('#chart').href='index.html?level='+pair.order;

  $('#title').textContent=label;
  $('#area').textContent=blind?'辨识盲测':pair.theme+' · 第 '+pair.order+' 关';
  buttons.forEach((b,i)=>{
    const {id,image,name}=samples[i];
    b.dataset.review=status(samples[i]);b.dataset.change=Boolean(samples[i].new);
    if(b.dataset.blind!==String(blind)){
    b.dataset.blind=String(blind);
    b.innerHTML=blind?'<b>'+id+'</b>':'<img loading="lazy" alt="" src="'+image+'"><span><small>'+id+(samples[i].new?' ★':'')+'</small><b>'+name+'</b></span>';
    }
    b.setAttribute('aria-current',String(i===selected));
  });
  const tile=buttons[selected],nav=$('#samples')
  if(!tile.hidden&&tile.offsetTop<nav.scrollTop||!tile.hidden&&tile.offsetTop+tile.offsetHeight>nav.scrollTop+nav.clientHeight)nav.scrollTop=tile.offsetTop-5
  $('#prize').hidden=blind;
  if(ended)resultText();
}

for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{
  if(b.dataset.mode!==mode){mode=b.dataset.mode;start(selected)}
};
const columns=Array.from({length:4},(_,i)=>{
  const b=document.createElement('button');b.dataset.column=i;
  b.onclick=()=>pick(i);$('#picks').append(b);return b;
});
function start(i){
  quiet();clearTimeout(toastTimer);$('#toast').hidden=true;
  timeline.reset();cancelAnimationFrame(raf);
  selected=i;pair=samples[i];
  if(!pair.new)mode='old'
  const alternate=$('[data-mode=new]')
  alternate.disabled=!pair.new;alternate.textContent=pair.new?'建议配置':'无建议版'
  sample=pair[mode];
  const {level,id}=sample;
  board.release();spheres.release();
  for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
  field.dataset.mode=mode;
  const t=performance.now();
  entry={levelId:level.id,animalId:pair.animalId,level,version:sample.stats.version};
  // Isolated one-entry catalog. No player storage, ad host, network or ranking API.
  game=new GameSession([entry],{get:()=>undefined,set:()=>{}},false);
  const result=game.start(entry.levelId);
  if(!result.ok)throw Error(result.message);
  field.dataset.initMs=(performance.now()-t).toFixed(3);
  total=level.board.cells.filter(c=>c>=0).length;
  $('#level-id').textContent=id;
  $('#curtain').hidden=true;$('#picks').hidden=false;
  events=[];ended=false;stepStart=undefined;priorSlots=-1;
  field.dataset.status='play';field.dataset.level=id;field.dataset.flyMs=MOTION.fly;
  field.dataset.playMs='0';field.dataset.step='0';field.dataset.remaining=total;
  field.dataset.peak='0';field.dataset.parallel='0';field.dataset.activeFrames='0';
  identity();update();resize();journal();
}
$('#restart').onclick=$('#again').onclick=()=>start(selected);
$('#next').onclick=()=>{
 const choices=Array.from(jump.options,x=>Number(x.value))
 start(choices[(choices.indexOf(selected)+1)%choices.length])
};
function tell(text){
  $('#toast').textContent=text;$('#toast').hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,1500);
}
function pick(c){
  if(clock.paused||game.outcome!=='play')return;
  const before=game.runtime,t=time(),ball=before.queue[c][0];
  if(!ball)return;
  const free=timeline.freeNormalSlots(before,t);
  if(free<(ball.bond!=null?2:1))return;
  if(!game.canSelect(c,0)){if(ball.bond!=null)tell('两颗绑定球都到首排后才能选取');return}
  const pickTime=performance.now();
  const result=game.pick(c,0);
  if(!result.ok){tell(result.message);return}
  const after=game.runtime;
  if(!timeline.pick(before,after,result.events,t))throw Error('可见槽位与选球结果不匹配');
  const chosen=before.queue.map(q=>q[0]).filter(b=>b&&(b.id===ball.id||b.id===ball.bond));
  stepStart??=t;
  events.push({at:Math.round(t-stepStart),column:c+1,chosen:chosen.map(b=>({id:b.id,c:b.c,n:b.n})),
    captured:result.events.length,slots:after.slots.filter(Boolean).length,
    remaining:after.grid.filter(c=>c>=0).length,pickMs:+(performance.now()-pickTime).toFixed(2)});
  $('#toast').hidden=true;cue(chosen.length===2?'bond':'click');
  field.dataset.step=events.length;
  field.dataset.pickMs=events.at(-1).pickMs;
  field.dataset.remaining=events.at(-1).remaining;
  field.dataset.chosen=chosen.map(b=>b.id).sort((a,b)=>a-b).join(',');
  priorSlots=-1;update();paintFrame();
  if(tab==='record'||tab==='proof')journal();
}
function update(){
  $('#steps').textContent=events.length;
  $('#balls').textContent=game.runtime.queue.flat().length;
  const percent=Math.floor(100*(total-game.runtime.grid.filter(c=>c>=0).length)/total);
  $('#progress b').textContent=percent+'%';
  $('#progress i').style.width=percent+'%';
}
function stop(t){
  if(ended)return;ended=true;
  const win=game.outcome==='win';
  $('#picks').hidden=true;$('#curtain').hidden=false;
  $('#prize').src=win?pair.image:pair.shadow;
  $('article h2').textContent=win?'捕捉成功！':'本次挑战结束';
  const seconds=(t-stepStart)/1000;
  field.dataset.status=game.outcome;field.dataset.playMs=Math.round(seconds*1000);
  resultText();
  $('#next').textContent=selected===Number(jump.options[jump.options.length-1].value)?'回到首关':'下一关';cue(win?'win':'fail');
}
function resultText(){
  $('article p').textContent=game.outcome==='win'?
    (blind?pair.id:pair.name)+' · '+events.length+' 步 · '+(+field.dataset.playMs/1000).toFixed(1)+' 秒':
    '还剩 '+events.at(-1).remaining+' 个像素，换个顺序再试吧！';
}
function resize(){
  const w=field.clientWidth,h=field.clientHeight,ratio=Math.min(3,window.devicePixelRatio||1);
  if(!w||!h)return;
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  const {width,height}=entry.level.board;
  const rowH=Math.min(w*.155,h*.089,65),slotH=Math.min(w*.16,h*.105,68);
  const queueTop=h-rowH*3-8,slotTop=queueTop-slotH-10,boardH=slotTop-18;
  const unit=Math.floor(Math.min((w-24)/width,(boardH-14)/height)*ratio)/ratio;
  const bw=unit*width,bh=unit*height;
  const box={x:Math.round((w-bw)*ratio/2)/ratio,y:Math.round((boardH-bh+8)*ratio/2)/ratio,w:bw,h:bh};
  const queue=columns.map((b,col)=>Array.from({length:3},(_,row)=>({
    x:6+col*(w-12)/4,y:queueTop+row*rowH,w:(w-12)/4,h:rowH})));
  const slots=Array.from({length:5},(_,i)=>({x:5+(w-10)*(i+.5)/5,y:slotTop+slotH*.54}));
  geometry={w,h,ratio,width,height,board:box,slots,queue,
    ballRadius:Math.min((w-12)/4*.34,rowH*.408),
    slotRadius:Math.min((w-10)/5*.405,slotH*.437),queueTop};
  columns.forEach((b,i)=>{
    const hit=queue[i][0];
    Object.assign(b.style,{left:hit.x+'px',top:hit.y+'px',width:hit.w+'px',height:hit.h+'px'});
  });
  field.dataset.canvas=JSON.stringify({w,h,dpr:ratio,board:box,width,height,unit});
  paintFrame();
}
function drawLink(points){
  ctx.beginPath();
  for(const [cmd,...p] of roundedBond(points)){
    if(cmd==='M')ctx.moveTo(...p);else if(cmd==='Q')ctx.quadraticCurveTo(...p);else ctx.lineTo(...p);
  }
  ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#855020';ctx.lineWidth=2.5;ctx.stroke();
  for(const p of [points[0],points.at(-1)])circle(ctx,p.x,p.y,2.4,'#fff3cf','#805321');
}
function paintFrame(){
  cancelAnimationFrame(raf);
  if(!geometry||clock.paused)return;
  const t=time(),state=game.runtime,g=geometry;
  const visual=timeline.frame(state,t,true);
  const palette=entry.level.palette,box=g.board;
  const start=performance.now();
  ctx.clearRect(0,0,g.w,g.h);
  surface(ctx,{x:box.x-7,y:box.y-7,w:box.w+14,h:box.h+14},12,gameTheme.board,'#e7fbff',3,'#7cb6be',3);
  if(!board.paint(ctx,entry,visual.grid,box,{x:0,y:0},g.ratio,true))throw Error('画布缓存不可用');
  g.slots.forEach((p,i)=>{
    slotRing(ctx,p.x,p.y,g.slotRadius,'normal');
    const b=visual.slots[i];
    if(!b?.visible)return;
    ctx.save();ctx.globalAlpha*=b.alpha;
    webBall(ctx,p.x,p.y+b.dy,g.slotRadius*b.scale,palette[b.color],b.remaining,{open:b.open,impact:b.impact});ctx.restore();
  });
  const visible=new Map(),free=timeline.freeNormalSlots(state,t);
  surface(ctx,{x:0,y:g.queueTop-4,w:g.w,h:g.h-g.queueTop+2},21,'#fafff4','#c5e5de',2,'#a6d2ce',2);
  for(let c=0;c<4;c++)for(let row=0;row<3;row++){
    const b=state.queue[c][row];if(!b)continue;
    const rect=g.queue[c][row],x=rect.x+rect.w/2,y=rect.y+rect.h/2+visual.queueOffset(c,row);
    const room=free>=(b.bond!=null?2:1),can=room&&game.canSelect(c,row);
    const r=g.ballRadius*(row===0?1:row===1?.83:.76)*(room?1:.86);
    ctx.save();
    if(can||b.bond){
      ctx.beginPath();ctx.arc(x,y,r+(can?2:1),0,Math.PI*2);
      ctx.strokeStyle=can?'#48a46e':'#e7bf77';ctx.lineWidth=can?2:1.5;ctx.stroke();
    }
    ctx.translate(x,y);ctx.scale(r/g.ballRadius,r/g.ballRadius);
    if(!room)ctx.globalAlpha=.6;
    spheres.draw(ctx,0,0,g.ballRadius,palette[b.c],b.n,g.ratio);
    ctx.restore();
    visible.set(b.id,{x,y,r,id:b.id});
  }
  const routes=[];
  for(const {from,to} of queueBondDisplay(state.queue).pairs){
    const points=bondRoute(visible.get(from.ball.id),visible.get(to.ball.id),[...visible.values()],routes,true);
    routes.push(points);drawLink(points);
  }
  drawCaptureMotion(ctx,visual,g,palette,webBall);
  const renderMs=performance.now()-start;
  if(free!==priorSlots){
    priorSlots=free;
    columns.forEach((button,c)=>{
      const b=state.queue[c][0];
      button.disabled=!b||free<(b.bond!=null?2:1)||game.outcome!=='play';
      button.dataset.legal=String(!button.disabled&&game.canSelect(c,0));
      button.setAttribute('aria-label',`第${c+1}列${b?'，容量'+b.n:''}`);
    });
  }
  const active=new Set(visual.flights.map(p=>p.ballId)).size;
  field.dataset.free=free;
  field.dataset.active=visual.active?'1':'0';
  field.dataset.air=active;
  field.dataset.peak=Math.max(+field.dataset.peak,active);
  field.dataset.renderMs=renderMs.toFixed(2);
  if(visual.active){
    field.dataset.activeFrames=+field.dataset.activeFrames+1;
    if(active>1)field.dataset.parallel=+field.dataset.parallel+1;
    raf=requestAnimationFrame(paintFrame);
  }else if(game.outcome!=='play')stop(t);
}

const percent=x=>(x*100).toFixed(1)+'%';
const fields=rows=>'<dl>'+rows.map(([k,v])=>`<dt>${k}</dt><dd>${v}</dd>`).join('')+'</dl>';
const paint=c=>`<i class="swatch" style="--paint:${entry.level.palette[c]}"></i>`;
function journal(){
  const {level,proof,stats}=sample;
  const panel=$('#panel');
  for(const b of document.querySelectorAll('#tabs button'))b.setAttribute('aria-pressed',b.dataset.tab===tab);
  const versions=pair.new?[pair.old,pair.new]:[pair.old];
  const compare=rows=>'<table><tr><th>指标</th><th>当前</th>'+(pair.new?'<th>建议</th>':'')+'</tr>'+rows.map(([label,fn])=>
      '<tr><td>'+label+'</td>'+versions.map(v=>'<td>'+fn(v.stats,v.level)+'</td>').join('')+'</tr>').join('')+'</table>';
  if(tab==='art'){
    const swap=pair.change;
    panel.innerHTML=(swap?'<p class="patch"><strong>第 '+swap.column+' 列 · 第 '+swap.from+' 与第 '+swap.to+' 颗换位</strong>'+pair.reason+'</p>':'<p class="stay">'+(pair.frozen?'已验收锁定，本关不调整。':'保留当前配置，未设置对照队列。')+'</p>')+
      '<h4>'+modeLabel()+' · 从前排到后排</h4><table><tr><th>排</th><th>列 1</th><th>列 2</th><th>列 3</th><th>列 4</th></tr>'+
      Array.from({length:Math.max(...level.queue.map(x=>x.length))},(_,i)=>'<tr><td>'+(i+1)+'</td>'+level.queue.map((lane,c)=>{
       const b=lane[i],highlight=swap&&c+1===swap.column&&[swap.from,swap.to].includes(i+1)
       return '<td class="'+(highlight?'swap':'')+'">'+(b?'<span class="swatch" style="background:'+level.palette[b.c]+'"></span>'+b.n+(b.bond?'<b>⁕</b>':''):'')+'</td>'
      }).join('')+'</tr>').join('')+'</table>'+
      '<p>色点旁为容量，⁕ 表示有预设伙伴，实际激活以斜对角规则为准。'+(swap?'金色标出交换的两颗球。':'')+'</p>'+
      '<p>点列首或按 1 到 4 选球。双选需要两个空槽。切换配置会重开本关。数据仅用于验收。</p>';
  }
  if(tab==='difficulty'){
    panel.innerHTML='<h3>四种策略通关率</h3>'+
     compare(['随机选择','优先释放','优先消除','三步前瞻'].map((t,k)=>[t,s=>s.win[k].toFixed(2)+'%']))+'<hr><h3>决策与槽位</h3>'+
     compare([['V1 分数',s=>s.V1],['V2 均分',s=>s.V2],['开局两步有解',s=>s.diag.twoSafe+'/'+s.diag.twoTotal],['偏离后可解',s=>s.diag.recoverPct+'%'],['证明步数',s=>s.steps],['压力',s=>s.pressure+'%'],['连续高压',s=>s.diag.highRun],['连续唯一',s=>s.diag.uniqueRun],['双槽不足步数',s=>s.diag.blockedTurns],['释放步数',s=>s.diag.releaseSteps],['每局激活',s=>s.activated.toFixed(3)],['每局双选',s=>s.picks.toFixed(3)]])+
     '<p>每种策略每版 2,000 局。当前版复核历史逐局记录，建议版为本轮独立试算。模拟不代表玩家胜率。偏离后可解指沿证明改选另一个合法动作后仍能通关的比例。</p>';
  }
  if(tab==='proof'){
    let matched=true;
    const path=proof.path.map((c,i)=>{
      if(i<events.length&&events[i].column!==c+1)matched=false;
      const kind=i<events.length?(matched?'done':'different'):matched&&i===events.length?'ahead':'';
      return `<span class="${kind}">${c+1}</span>`;
    }).join('');
    panel.innerHTML=`<h3>${modeLabel()} · 五槽无道具 · ${proof.path.length} 步</h3>
      <p>数字代表从左到右第 1 至 4 列，顺序从左至右、逐行向下。绑定球同时取走，只记一次点击。</p>
      <div class="path">${path}</div>
      <p>${matched?(events.length===proof.path.length?'已完成整条路径。':'黄色框是这条路径的下一步。'):'当前操作已偏离这条路径，仍可能有其他解。'}</p>
      <hr><p>关卡指纹</p><code>${proof.fingerprint}</code>
      <hr><p>逐步状态、绑定触发和剩余像素见交付目录</p><code>${mode==='old'?'remaster-125-v2-candidate/proofs':'proposals/data'}/${sample.id}.proof.json</code>`;
  }
  if(tab==='review') review(panel);
  if(tab==='record'){
    panel.innerHTML=`<h3>本局操作 · ${events.length} 步</h3>
      <p>按选球时的引擎结算记录，最新操作在前。重新开局会清空记录。</p>
      ${events.length?'':'<hr><p>选取首排的捕捉球后，这里会显示选球、吸附和剩余像素。</p>'}
      ${events.slice().reverse().map((row,i)=>`<div class="record"><strong>${events.length-i}. 第 ${row.column} 列<span>${(row.at/1000).toFixed(1)} 秒</span></strong>
        <span>${row.chosen.map(b=>paint(b.c)+' #'+b.id+' × '+b.n).join(' + ')}</span>
        <br>吸附 ${row.captured} · 余 ${row.remaining} 像素 · 占槽 ${row.slots}/5</div>`).join('')}`;
  }
  panel.scrollTop=0;
}
for(const button of document.querySelectorAll('[data-tab]')){
  button.onclick=()=>{tab=button.dataset.tab;journal()};
}
function showBook(open){
  document.body.classList.toggle('show-book',open);
  $('#arena').inert=$('#catalog').inert=open;
  if(open)$('#close').focus();else $('#journal-button').focus();
}
$('#journal-button').onclick=()=>showBook(true);
$('#close').onclick=()=>showBook(false);
document.addEventListener('keydown',e=>{
  if(e.target.matches('input,textarea,select')||e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
  if(document.body.classList.contains('show-book')){
    if(e.key==='Escape')showBook(false);return;
  }
  if(/^[1-4]$/.test(e.key))pick(Number(e.key)-1);
});
matchMedia('(max-width: 1000px)').addEventListener('change',e=>{if(!e.matches)showBook(false)});
function suspend(){clock.pause('background');cancelAnimationFrame(raf);quiet()}
function resume(){clock.resume('background');resize()}
document.addEventListener('visibilitychange',()=>document.hidden?suspend():resume());
window.addEventListener('pagehide',suspend);
window.addEventListener('pageshow',()=>{if(!document.hidden)resume()});
const requested=samples.findIndex(s=>s.order===Number(query.get('level'))&&(!activeFilter||s.new))
start(requested>=0?requested:activeFilter?samples.findIndex(s=>s.new):9);
new ResizeObserver(resize).observe(field);
