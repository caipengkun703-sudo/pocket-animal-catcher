import './tutorial.css';
import { createCaptureAnimator } from './capture-animation.mjs';
import { createLesson, LESSONS, colorNames, tutorialProgress } from './tutorial-model.mjs';

function element(tag,cls,text) {
  const el=document.createElement(tag);
  if (cls) el.className=cls;
  if (text!==undefined) el.textContent=text;
  return el;
}
function action(label,fn,primary=false) {
  const b=element('button',primary?'tut-btn tut-primary':'tut-btn',label);
  b.type='button'; b.addEventListener('click',fn); return b;
}

export function mountTutorial({storage, scope='official', enabled=()=>true, onEvent=()=>{}}={}) {
  const progress=tutorialProgress(storage,scope);
  const dialog=element('dialog','tut-dialog');
  dialog.id='interactiveTutorial'; dialog.setAttribute('aria-labelledby','tut-title');
  const panel=element('div','tut-panel'), fx=element('div','tut-fx');
  fx.setAttribute('aria-hidden','true'); dialog.append(panel,fx); document.body.append(dialog);
  let scene=null, sessionId=null, offerCard=null, persistenceError='', finished=false;
  let latestBoard=null, latestZones={};
  const ballViews=new Map();
  function publish(type,lessonId,sid=sessionId) {
    onEvent(type,{lesson:lessonId,lessonId,levelId:lessonId,levelVersion:1,sessionId:sid??crypto.randomUUID()});
  }
  function remember(fn) {
    try { fn(); } catch { persistenceError='当前浏览器无法保存教学进度。'; }
  }
  function clearAnimations() { animator.cancel(); fx.replaceChildren(); ballViews.clear(); }
  const animator=createCaptureAnimator({
    limit:8,perBall:2,
    async play(event,signal) {
      const cell=latestBoard?.children[event.pixel], destination=latestZones[event.zone]?.children[event.slot];
      if (!cell||!destination||signal.aborted) return;
      const start=cell.getBoundingClientRect(),end=destination.getBoundingClientRect(),layer=fx.getBoundingClientRect();
      const p=element('i','tut-particle');p.dataset.ballId=String(event.ballId);p.dataset.zone=event.zone;
      p.style.background=scene.level.palette[event.color]; fx.append(p);
      const x=start.x+start.width/2-layer.x,y=start.y+start.height/2-layer.y;
      const toX=end.x+end.width/2-layer.x, toY=end.y+end.height/2-layer.y;
      const transform=(px,py,scale)=>'translate('+px+'px,'+py+'px) scale('+scale+')';
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      const flight=p.animate([
        {transform:transform(x,y,1),opacity:1},
        {transform:transform(x+(toX-x)*.46,y+(toY-y)*.36-9,.84),opacity:1},
        {transform:transform(toX,toY,.34),opacity:.65}
      ],{duration:reduced?1:160,easing:'ease-in'});
      const stop=()=>flight.cancel(); signal.addEventListener('abort',stop,{once:true});
      try { await flight.finished; const v=ballViews.get(event.ballId); if(v&&!signal.aborted){v.n=Math.min(v.n,event.remaining);renderSlots();} } catch { /* the dialog closed or the scene changed */ }
      finally { signal.removeEventListener('abort',stop);p.remove(); }
    },
    finish(id) {
      // Keep the landed ball visible during its last flight. A reused slot always
      // displays its current occupant ahead of a departing ball's residual view.
      ballViews.delete(id);
      if (scene&&dialog.open) renderSlots();
    }
  });
  function show() { if (!dialog.open) dialog.showModal(); }
  function close() { clearAnimations();scene=null;sessionId=null;dialog.close(); }
  function removeOffer() {offerCard?.remove();offerCard=null;}
  function skip() {
    const id=scene?.level.id??nextId();
    if (!finished) publish('tutorial_skip',id);
    remember(()=>progress.skip()); removeOffer(); close();
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();skip();});
  function nextId() {
    const p=progress.read();
    return LESSONS.find(l=>!p.completed.includes(l.id))?.id??LESSONS[0].id;
  }
  function header(title,meta) {
    const head=element('header','tut-head'),group=element('div');
    const h=element('h2','',title);h.id='tut-title';
    if(meta) group.append(element('span','tut-kicker',meta));
    group.append(h);head.append(group,action('跳过教学',skip));return head;
  }
  function picker() {
    if (!enabled()) return;
    clearAnimations(); scene=null; sessionId=null; finished=false;
    const done=progress.read().completed;
    panel.replaceChildren(header('互动教学',done.length+' / 5 已完成'));
    const list=element('div','tut-lessons');
    for (const l of LESSONS) {
      const b=action('',()=>start(l.id));
      b.dataset.lesson=l.id;
      b.append(element('span','tut-code',l.id),element('strong','',l.name),element('small','',done.includes(l.id)?'已完成 · 重玩':'开始'));
      list.append(b);
    }
    panel.append(list,action('返回游戏',close));
    show();
  }
  function start(id) {
    if (!enabled())return;
    clearAnimations();removeOffer();
    scene=createLesson(id); sessionId=crypto.randomUUID();finished=false;
    publish('tutorial_start',id);
    draw();show();
  }
  function next() {
    const index=LESSONS.findIndex(l=>l.id===scene.level.id);
    if(index<LESSONS.length-1)start(LESSONS[index+1].id);
    else if(progress.read().completed.length===LESSONS.length)close();
    else picker();
  }
  function ballFace(b) {
    const face=element('span','tut-face',String(b.n));
    face.style.setProperty('--tut-color',scene.level.palette[b.c]);
    return face;
  }
  function slotsFor(zone) {
    const balls=zone==='normal'?scene.state.slots:scene.state.rescueSlots;
    const row=latestZones[zone]; if (!row)return;
    const visible = balls.map((b,index) => b ?? [...ballViews.values()].find(item=>item.zone===zone&&item.slot===index));
    if(zone==='normal')row.previousElementSibling.textContent='捕捉槽 '+visible.filter(Boolean).length+' / '+balls.length;
    row.replaceChildren(...visible.map(b=>{
      const slot=element('div','tut-slot');
      if(b){slot.append(ballFace(b));slot.setAttribute('aria-label',colorNames[b.c]+'，容量 '+b.n);}
      else slot.setAttribute('aria-label','空槽');
      return slot;
    }));
  }
  function renderSlots(){slotsFor('normal');slotsFor('rescue');}
  function select(c,row) {
    const changed=scene.select(c,row);if(!changed)return;
    const actions=changed.events;
    // Each event is immutable evidence from settleRuntime. Only visual lifetime
    // is extended so an already logically complete ball can finish its flights.
    for(const e of actions)if(!ballViews.has(e.ballId))ballViews.set(e.ballId,{zone:e.zone,slot:e.slot,c:e.color,n:e.remaining+1});
    if(changed.outcome==='win'&&!finished){
      finished=true;remember(()=>progress.complete(scene.level.id));
      publish('tutorial_complete',scene.level.id);
    }
    draw();animator.enqueue(actions);
  }
  function boardView() {
    const board=element('div','tut-board');board.setAttribute('role','img');board.setAttribute('aria-label','练习像素画');
    board.style.setProperty('--tut-size',String(scene.level.board.width));
    for(const value of scene.state.grid) {
      const pixel=element('i','tut-cell');
      if(value>=0)pixel.style.background=scene.level.palette[value];
      board.append(pixel);
    }
    return board;
  }
  function queueView() {
    const grid=element('div','tut-queue');
    for(let r=0;r<Math.max(1,...scene.state.queue.map(q=>Math.min(3,q.length)));r++)for(let c=0;c<4;c++){
      const b=scene.state.queue[c][r];if(!b){grid.append(element('span','tut-empty'));continue;}
      const button=action('',()=>select(c,r));button.className='tut-ball';button.dataset.ballId=b.id;
      button.setAttribute('aria-label','第'+(c+1)+'列第'+(r+1)+'排 '+colorNames[b.c]+'球，容量 '+b.n+(b.bond?'，已绑定':''));
      button.disabled=!scene.allowed(c,r);button.append(ballFace(b));
      if(b.bond){
        const mateColumn=scene.state.queue.findIndex(q=>q[r]?.id===b.bond);
        if(mateColumn===c+1)button.classList.add('tut-link-right');
      }
      grid.append(button);
    }
    return grid;
  }
  function draw() {
    const {level,state,outcome}=scene;
    dialog.dataset.lesson=level.id;dialog.dataset.outcome=outcome;dialog.dataset.step=String(scene.step);
    const hint=element('p','tut-hint',scene.hint());hint.setAttribute('role','status');
    const board=boardView();latestBoard=board;
    const zones=element('div','tut-zones'); latestZones={};
    const zone=(key,title)=>{
      const shell=element('div','tut-zone');const row=element('div','tut-slots');row.dataset.zone=key;
      shell.append(element('span','tut-zone-name',title),row);zones.append(shell);latestZones[key]=row;
    };
    zone('normal','捕捉槽 '+state.slots.filter(Boolean).length+' / 5');
    if(scene.rescued)zone('rescue','救援槽');
    renderSlots();
    const foot=element('div','tut-actions');
    if(outcome==='win'){
      const label=level.id!=='T05'?'下一课':progress.read().completed.length===LESSONS.length?'完成教学':'返回课程目录';
      foot.append(action(label,next,true));if(label!=='返回课程目录')foot.append(action('课程目录',picker));
    }else if(outcome==='lose'){
      if(level.id==='T03')foot.append(action('再试一次',()=>{clearAnimations();scene.retry();draw();},true));
      else foot.append(action('练习救援',()=>{scene.rescue();draw();},true));
    }else if(scene.rescued&&!scene.grab&&!scene.usedGrab){
      foot.append(action('练习随手拿',()=>{scene.armGrab();draw();},true));
    }
    const content=[header(level.name,'第 '+level.order+' / 5 课'),hint,board,zones,queueView(),foot];
    if(persistenceError)content.push(element('p','tut-hint',persistenceError));
    panel.replaceChildren(...content);
  }
  function offer(container) {
    const p=progress.read();removeOffer();
    if(!enabled()||p.skipped||p.completed.length===LESSONS.length)return;
    const card=element('div','tut-offer');
    card.append(action(p.completed.length?'继续教学':'开始教学',()=>start(nextId())),action('跳过教学',()=>{
      remember(()=>progress.skip());publish('tutorial_skip',nextId(),crypto.randomUUID());removeOffer();
    }));
    if(container)container.append(card);
    else document.querySelector('#frontStart')?.after(card);
    offerCard=card;
  }
  return {open:picker,offer,progress:()=>progress.read(),
    reset(){if(scope!=='internal')return false;storage.removeItem('animal-catcher-tutorial-v1:'+scope);return true;},
    destroy(){removeOffer();clearAnimations();dialog.remove();scene=null;}
  };
}
