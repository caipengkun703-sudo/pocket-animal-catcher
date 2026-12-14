import {GameSession} from '../../../wechat-minigame/src/session.ts';
import {PresentationClock} from '../../../wechat-minigame/src/presentation-clock.ts';
import {BoardTexture} from '../../../wechat-minigame/src/board-texture.ts';
import {BallAtlas} from '../../../wechat-minigame/src/ball-atlas.ts';
import {CaptureTimeline,drawCaptureMotion,MOTION} from '../../../wechat-minigame/src/capture-timeline.ts';
import {webBall,slotRing,surface} from '../../../wechat-minigame/src/web-paint.ts';
import {theme} from '../../../wechat-minigame/src/rc2-theme.ts';
import {queueBondDisplay,bondRoute,roundedBond} from '../../../game/bond-display.mjs';
import {circle} from '../../../wechat-minigame/src/paint.ts';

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
const buttons=samples.map(({id,level,image,theme},index)=>{
  const button=document.createElement('button');
  button.className='sample';button.dataset.id=id;
  button.innerHTML=`<img alt="" src="${image}"><span><small>${id} · ${theme}</small><b>${level.name}</b></span>`;
  button.onclick=()=>{if(selected!==index)start(index)};
  $('#samples').append(button);return button;
});
const columns=Array.from({length:4},(_,i)=>{
  const b=document.createElement('button');b.dataset.column=i;
  b.onclick=()=>pick(i);$('#picks').append(b);return b;
});
function start(i){
  quiet();clearTimeout(toastTimer);$('#toast').hidden=true;
  timeline.reset();cancelAnimationFrame(raf);
  selected=i;sample=samples[i];
  const {level,id,theme:area}=sample;
  const t=performance.now();
  entry={levelId:id,animalId:id,level,version:1};
  // Isolated one-entry catalog. No player storage, ad host, network or ranking API.
  game=new GameSession([entry],{get:()=>undefined,set:()=>{}},false);
  const result=game.start(id);
  if(!result.ok)throw Error(result.message);
  field.dataset.initMs=(performance.now()-t).toFixed(3);
  total=level.board.cells.filter(c=>c>=0).length;
  buttons.forEach((b,index)=>b.setAttribute('aria-current',index===selected));
  $('#level-id').textContent=id;$('#title').textContent=level.name;
  $('#area').textContent=area;
  $('#curtain').hidden=true;$('#picks').hidden=false;
  events=[];ended=false;stepStart=undefined;priorSlots=-1;
  field.dataset.status='play';field.dataset.level=id;field.dataset.flyMs=MOTION.fly;
  field.dataset.playMs='0';field.dataset.step='0';field.dataset.remaining=total;
  field.dataset.peak='0';field.dataset.parallel='0';field.dataset.activeFrames='0';
  update();resize();journal();
}
$('#restart').onclick=$('#again').onclick=()=>start(selected);
$('#next').onclick=()=>start((selected+1)%samples.length);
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
  $('#prize').src=win?sample.image:sample.shadow;
  $('article h2').textContent=win?'捕捉成功！':'本次挑战结束';
  const seconds=(t-stepStart)/1000;
  field.dataset.status=game.outcome;field.dataset.playMs=Math.round(seconds*1000);
  $('article p').textContent=win?`${entry.level.name} · ${events.length} 步 · ${seconds.toFixed(1)} 秒`:
    `还剩 ${events.at(-1).remaining} 个像素，换个顺序再试吧！`;
  $('#next').textContent=selected===samples.length-1?'回到首关':'下一关';cue(win?'win':'fail');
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
  surface(ctx,{x:box.x-7,y:box.y-7,w:box.w+14,h:box.h+14},12,theme.board,'#e7fbff',3,'#7cb6be',3);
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
  if(tab==='art'){
    const images=[[sample.image,'高清原画'],[sample.pixel,'原生像素画'],[sample.shadow,'剪影']];
    panel.innerHTML=`<div class="art-items">${images.map(([src,txt])=>`<figure><img alt="${level.name}${txt}" src="${src}"><figcaption>${txt}</figcaption></figure>`).join('')}</div>
      <hr><h3>${sample.id} · ${level.name}</h3>`+fields([['画布',level.board.width+' × '+level.board.height],['有效像素',total],['捕捉球',level.queue.flat().length+' 颗'],['证明路径触发绑定',stats.pairs+' 对']])+`
      <details><summary>六色容量与完整队列</summary><table><tr><th>颜色</th><th>像素</th><th>总容量</th></tr>
      ${level.palette.map((hex,c)=>`<tr><td>${paint(c)}${hex}</td><td>${level.board.cells.filter(v=>v===c).length}</td><td>${level.queue.flat().reduce((s,b)=>s+(b.c===c?b.n:0),0)}</td></tr>`).join('')}</table>
      ${level.queue.map((q,i)=>`<h4>第 ${i+1} 列 · 从前到后</h4><table><tr><th>编号</th><th>容量</th><th>预设伙伴</th></tr>${q.map(b=>`<tr><td>${paint(b.c)}#${b.id}</td><td>${b.n}</td><td>${b.bond?'#'+b.bond:'—'}</td></tr>`).join('')}</table>`).join('')}</details>
      <hr><h3>操作提示</h3><ol><li>选第一排的球，优先吸附每列最底部的同色像素。</li>
      <li>可连续选球，最多容纳五颗。绑定球都到首排后，占两个空槽。</li>
      <li>切换样例会重新开局。电脑可按数字键 1 至 4 选列。</li></ol>`;
  }
  if(tab==='difficulty'){
    const names=['随机选择','优先释放','像素优先','三步前瞻'];
    panel.innerHTML=`<p>分析器实测难度</p><div class="metric">${stats.score}<small>分　目标 ${stats.target} 分</small></div>
      ${fields([['通关路径',stats.steps+' 步'],['最大占槽',stats.peak+' / 5'],['唯一正确决策',stats.uniqueCount+' 次 · '+percent(stats.uniqueRatio)],['四槽压力占比',percent(stats.highRatio)]])}
      <hr><h3>四种模拟策略</h3>
      <table><tr><th>策略</th><th>通关率</th><th>平均步数</th><th>余像素</th></tr>
      ${stats.policies.map((p,i)=>`<tr><td>${names[i]}</td><td>${(p.winRate*100).toFixed(2)}%</td><td>${p.averageSteps.toFixed(1)}</td><td>${p.averageRemaining.toFixed(1)}</td></tr>`).join('')}</table>
      <br><p>每种策略使用两组种子，共 ${stats.policies[0].runs} 局。均值计入通关和失败，模拟通关率不代表真实玩家表现。</p>
      <p>唯一正确决策占比以有两个及以上合法操作的节点为分母。四槽压力按通关路径每步结算后的占用统计。</p>`;
  }
  if(tab==='proof'){
    let matched=true;
    const path=proof.path.map((c,i)=>{
      if(i<events.length&&events[i].column!==c+1)matched=false;
      const kind=i<events.length?(matched?'done':'different'):matched&&i===events.length?'ahead':'';
      return `<span class="${kind}">${c+1}</span>`;
    }).join('');
    panel.innerHTML=`<h3>五槽无道具 · ${proof.path.length} 步</h3>
      <p>数字代表从左到右第 1 至 4 列，顺序从左至右、逐行向下。绑定球同时取走，只记一次点击。</p>
      <div class="path">${path}</div>
      <p>${matched?(events.length===proof.path.length?'已完成整条路径。':'黄色框是这条路径的下一步。'):'当前操作已偏离这条路径，仍可能有其他解。'}</p>
      <hr><p>关卡指纹</p><code>${proof.fingerprint}</code>
      <hr><p>逐步状态、绑定触发和剩余像素见交付目录</p><code>data/${sample.id}.proof.json</code>`;
  }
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
  if(e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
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
start(0);
new ResizeObserver(resize).observe(field);

