const phone=el('phone'),home=el('home'),battle=el('battle'),pages=el('bookpage'),overlay=el('overlay');
let area='home',modal='',actor=null,detailActor=null,session=null,animal=ANIMALS[0],current=1,cat=0,chapter=0,chosen=animal,locked=false,switching=false,viewEpoch=0,toastTimer=0,switchTimer=0;
let completed=new Set(),collection=new Set(),demoInventory={undo:1,extra:1,grab:1,net:1},demoEnergy=5,energyAds=0;
const prefKey='pocket-animal.rc2.visual-prototype.settings';let pref={music:true,sound:true};try{Object.assign(pref,JSON.parse(localStorage.getItem(prefKey)||'{}'));}catch{}
const music=new Audio('assets/audio/home.mp3');music.loop=true;music.volume=.25;let activated=false;
function sound(name='click'){if(!pref.sound||document.hidden)return;let a=new Audio('assets/audio/'+name+'.mp3');a.volume=name==='click'?.65:.85;a.play().catch(()=>{});}
function syncMusic(){if(activated&&pref.music&&!document.hidden)music.play().catch(()=>{});else music.pause();}
document.addEventListener('pointerdown',()=>{activated=true;syncMusic();},{once:true});
function note(t){clearTimeout(toastTimer);el('toast').textContent=t;el('toast').classList.add('visible');toastTimer=setTimeout(()=>el('toast').classList.remove('visible'),1500);}
function actionButton(text,action,skin='green'){return '<button class="toybtn '+skin+'" data-action="'+action+'">'+text+'</button>';}
function iconButton(icon,text,action){return '<button class="iconbtn" aria-label="'+text+'" data-action="'+action+'">'+img(icon)+'<span>'+text+'</span></button>';}
const energyButton=()=>'<button class="energy-pill" aria-label="补充体力" data-action="energy">'+img('bolt')+'<b>'+demoEnergy+'/5</b><em>+</em></button>';
function currentLevel(){return Math.min(125,ANIMALS.findIndex(a=>!completed.has(a.levelId))+1||125);}
function owned(){return ANIMALS.filter(a=>collection.has(a.id));}
function chooseHome(){const set=owned();animal=set.length?set[Math.floor(Math.random()*set.length)]:ANIMALS[0];}
function homeScreen(random=true){area='home';if(random)chooseHome();actor?.destroy();
 home.innerHTML='<header class="top">'+energyButton()+'<div class="toolbar">'+iconButton('club','游戏圈','club')+iconButton('book','玩法','help')+iconButton('settings','设置','settings')+'</div></header>'+
 '<div class="logo">'+img('logo')+'</div><div class="home-stage"><div class="ambient"><i></i><i></i><i></i></div>'+img(animal.cat==='domestic'?'island':'base','island '+(animal.cat==='domestic'?'':'neutral'))+'<button class="animal-hit" aria-label="与'+animal.name+'互动"><div class="actor"></div></button>'+
 '<button class="switch prev" aria-label="上一个动物" data-action="prev">‹</button><button class="switch next" aria-label="下一个动物" data-action="next">›</button></div>'+
 '<div class="nameplate"><b>'+animal.name+'</b><span>已捕捉 '+collection.size+' / 125</span><div class="collect-meter"><i style="width:'+collection.size/125*100+'%"></i></div></div>'+
 '<div class="home-actions">'+actionButton('<small class="play-tri"></small>开始捕捉','start')+'<div class="pair">'+actionButton(img('map')+'关卡选择','levels','butter')+actionButton(img('album')+'我的动物','gallery','purple')+'</div></div>';
 actor=new Character(home.querySelector('.actor'),animal);
 for(const b of home.querySelectorAll('.switch'))b.disabled=owned().length<2;
 let start=null;const hit=home.querySelector('.animal-hit');hit.onpointerdown=e=>{start=e.clientX;hit.setPointerCapture(e.pointerId)};hit.onpointerup=e=>{if(start===null)return;const diff=e.clientX-start;start=null;if(Math.abs(diff)>32)swap(Math.sign(-diff));else{sound('land');if(actor.state==='SLEEP')actor.action('WAKE');else{actor.clicks=(actor.clicks||0)+1;actor.action(actor.clicks%3===0?'PIXEL_STEAL':actor.clicks%2?'JUMP':'CURIOUS');}}};hit.onpointercancel=()=>start=null;
}
function swap(dir){const list=owned();if(switching||!actor||list.length<2)return;switching=true;actor.action('MORPH');switchTimer=setTimeout(()=>{if(area==='home'){animal=list[(list.findIndex(a=>a.id===animal.id)+dir+list.length)%list.length];homeScreen(false);}switching=false;},370);}
function closeModal(){detailActor?.destroy();detailActor=null;overlay.hidden=true;overlay.replaceChildren();modal='';if(session)session.paused=false;if(area==='home')actor?.resume();}
function showMain(n){viewEpoch++;switching=false;clearTimeout(switchTimer);closeModal();if(n!=='home'){actor?.destroy();actor=null;}if(n!=='battle'){session?.dispose();session=null;}
 home.hidden=n!=='home';battle.hidden=n!=='battle';pages.hidden=!['gallery','levels'].includes(n);area=n;}
function battleScreen(n){closeModal();session?.dispose();session=null;current=clamp(n,1,125);
 battle.innerHTML='<header class="battle-top">'+energyButton()+'<div class="stage-tag"><strong id="stage-title"></strong><span id="stage-animal"></span></div>'+iconButton('settings','设置','settings')+'</header>'+
 '<div class="progressrow"><span>捕捉进度</span><div class="progress"><i id="battle-meter"></i></div><b id="pixel-count"></b></div>'+
 '<div class="playfield"><canvas id="board" aria-label="动物像素画、捕捉底座和三行四列球"></canvas><span id="slot-count"></span></div><div id="tools"></div>';
 session=new Battle(BOARDS[current-1],el('board'));session.paint();RC2Stats.starts++;
}
async function travel(to,n=currentLevel()){if(locked)return;locked=true;
 try{const needed=to==='battle'?['closed0','closed1','closed2','closed3','closed4','closed5','base',...TI]:['logo','island','sky','head','eyes','torso'];await Promise.all(needed.map(k=>texture(k).decode()));}catch{locked=false;note('画面资源加载失败，请重新打开');return;}
 RC2Stats.transitions++;closeModal();
 const source=area==='home'?home:area==='battle'?battle:pages;const dest=to==='home'?home:battle;
 if(to==='battle')battleScreen(n);else{if(session)session.paused=true;homeScreen();}
 dest.hidden=false;source.hidden=false;const growing=to==='battle',top=growing?dest:source;
 top.style.zIndex='8';const radius=Math.ceil(Math.hypot(phone.clientWidth,phone.clientHeight)/2)+2,small='circle(0px at 50% 50%)',big='circle('+radius+'px at 50% 50%)';phone.classList.add('travelling');
 const animation=top.animate([{clipPath:growing?small:big},{clipPath:growing?big:small}],{duration:MOTION.transition,easing:'cubic-bezier(.42,0,.2,1)',fill:'both'});
 animation.finished.catch(()=>{}).then(()=>{animation.cancel();top.style.zIndex='';phone.classList.remove('travelling');locked=false;
  source.hidden=source!==dest;pages.hidden=true;area=to;if(to==='home'){session?.dispose();session=null;}else{actor?.destroy();actor=null;}highlight();});
}
function progress(){return collection.size+' / 125';}
function fullPage(type){showMain(type);const isLevels=type==='levels',idx=isLevels?chapter:cat;
 pages.innerHTML='<header class="page-top"><button class="back" data-action="home" aria-label="返回首页">‹</button><h2>'+(isLevels?'关卡选择':'我的动物')+'</h2><span>'+(isLevels?completed.size+' / 125':progress())+'</span></header>'+
 '<div class="chapter-hero">'+img(isLevels?'island':'open-album')+'<div><small>'+(isLevels?'冒险地图':'玩具收藏册')+'</small><h3>'+(isLevels?'第 '+(idx+1)+' 章':catNames[idx]+'动物')+'</h3><p>'+(isLevels?'第 '+(idx*25+1)+' — '+((idx+1)*25)+' 关':'已捕捉 '+owned().filter(a=>a.cat===cats[idx]).length+' / 25')+'</p></div></div>'+
 '<div class="tabs">'+cats.map((c,i)=>'<button class="'+(i===idx?'on':'')+'" data-tab="'+i+'">'+(isLevels?'第'+['一','二','三','四','五'][i]+'章':catNames[i])+'</button>').join('')+'</div>'+
 (isLevels?'<div class="blocks">'+ANIMALS.slice(idx*25,idx*25+25).map(a=>'<button aria-label="第'+a.n+'关" class="'+(completed.has(a.levelId)?'clear':a.n===currentLevel()?'now':'shut')+'" data-level="'+a.n+'">'+a.n+'</button>').join('')+'</div>':
 '<div class="cards">'+ANIMALS.filter(a=>a.cat===cats[idx]).map(a=>'<button data-animal="'+a.id+'" class="'+(collection.has(a.id)?'caught':'unknown')+'"><small>'+String(a.n).padStart(3,'0')+'</small><img loading="lazy" alt="" src="assets/gallery/'+a.id+(collection.has(a.id)?'':'-locked')+'.webp"><b>'+(collection.has(a.id)?a.name:'未捕捉')+'</b></button>').join('')+'</div>');
 highlight();}
function panel(type){closeModal();modal=type;overlay.hidden=false;if(session)session.paused=true;if(area==='home')actor?.suspend();
 const body=(()=>{switch(type){
 case 'settings':return ['设置','settings','blue','<div class="toggle-list">'+[['music','背景音乐'],['sound','游戏音效']].map(([k,v])=>'<button data-toggle="'+k+'" role="switch" aria-checked="'+pref[k]+'"><b>'+v+'</b><i class="toggle '+(pref[k]?'on':'')+'"></i></button>').join('')+'</div>',area==='battle'?actionButton('继续挑战','close')+actionButton('返回首页','exit','plain'):actionButton('完成','close')];
 case 'exit':return ['退出当前挑战？','map','blue','<p>退出后将结束本次挑战。</p>',actionButton('继续挑战','close')+actionButton('退出挑战','home','plain')];
 case 'energy':return ['补充体力','bolt','gold','<div class="large-number">'+demoEnergy+' <small>/ 5</small></div><p>每 10 分钟恢复 1 点体力。<br>今日可通过视频补充 '+(5-energyAds)+' 次。</p>',actionButton('▸ 看视频　体力 +2','visual-ad')+actionButton('稍后再说','close','plain')];
 case 'rescue':return ['还有机会！','lifering','gold','<div class="rescue-pair">'+img('rescuebase')+img('rescuebase')+'</div><p>捕捉底座已满。<br>看视频启用两个救援底座，继续捕捉。</p>',actionButton('▸ 看视频继续捕捉','visual-ad')+'<div class="pair">'+actionButton('重新挑战','restart','butter')+actionButton('返回首页','home','plain')+'</div>'];
 case 'lose':return ['下次一定行！','heart','rose','<p>底座满了，试试另一种选球顺序。</p>','<div class="pair">'+actionButton('重新挑战','restart')+actionButton('返回首页','home','butter')+'</div>'];
 case 'win':{const a=ANIMALS[current-1],isLast=current===125;return [isLast?'全部关卡完成！':'捕捉成功！','','gold','<div class="celebrate">'+img('cube','spark s1')+img('cube','spark s2')+'<img class="reward-art" src="assets/gallery/'+a.id+'.webp">'+img('cube','spark s3')+'</div><h3>'+a.name+'</h3><p>'+(winFirst?'已加入动物图鉴':'挑战完成')+' · 已捕捉 '+(collection.size+(winFirst&&!collection.has(a.id)?1:0))+' / 125</p>',(isLast?'':actionButton('下一关','nextlevel'))+actionButton('返回首页','home',isLast?'green':'plain')];}
 case 'detail':return [chosen.name,'','purple','<div class="detail-stage"><div class="actor"></div></div><small>'+chosen.category+' · '+String(chosen.n).padStart(3,'0')+'</small><p>'+cssEscape(chosen.caption)+'</p>',actionButton('返回图鉴','gallery','purple')];
 case 'help':return ['玩法说明','book','blue','<p>选取列首的同色捕捉球，从画布底部吸附像素。可连续选球，让它们同时工作。</p><p>五个底座需要留出空间，绑定球必须一起进入。</p>',actionButton('知道了','close')];
 case 'club':return ['游戏圈','club','green','<p>正式游戏由微信打开本小游戏的官方游戏圈。</p>',actionButton('返回','close')];
 default:return ['','','','',''];}})();
 overlay.innerHTML='<article role="dialog" aria-label="'+body[0]+'" class="panel '+body[2]+' modal-'+type+'"><div class="panel-cap"></div>'+(body[1]?img(body[1],'panel-icon'):'')+'<h2>'+body[0]+'</h2>'+body[3]+'<div class="panel-actions">'+body[4]+'</div></article>';
 if(type==='detail')detailActor=new Character(overlay.querySelector('.actor'),chosen);highlight();}
let winFirst=true;
function onResult(outcome){if(outcome==='win'){const a=ANIMALS[current-1];winFirst=!collection.has(a.id);collection.add(a.id);completed.add(a.levelId);panel('win');}else panel(session?.rescueDemo?'lose':'rescue');}
function review(n){if(locked)return;closeModal();if(n==='home'){showMain('home');homeScreen();}else if(n==='battle'){showMain('battle');battleScreen(current);}else if(n==='levels'||n==='gallery'){if(n==='levels')chapter=Math.floor((currentLevel()-1)/25);fullPage(n);}else{if(n==='detail'){chosen=ANIMALS[0];fullPage('gallery');}else if(['win','rescue','lose'].includes(n)){showMain('battle');let sample=REVIEW_POSES[current]?current:(collection.size?33:1);battleScreen(sample);session.finished=true;session.s.runtime=structuredClone(REVIEW_POSES[sample][n==='win'?'won':'lost']);session.resetView();session.paint();winFirst=!collection.has(ANIMALS[sample-1].id);}panel(n);}highlight();}
function highlight(){for(const b of document.querySelectorAll('#pages button'))b.classList.toggle('sel',b.dataset.review===(modal||area));}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||locked||b.disabled)return;
 if(b.dataset.review){review(b.dataset.review);return;}if(b.dataset.act){if(!actor||area!=='home')review('home');actor.action(b.dataset.act);return;}if(b.dataset.tool){sound();session?.tool(b.dataset.tool);return;}if(b.dataset.toggle){const k=b.dataset.toggle;pref[k]=!pref[k];try{localStorage.setItem(prefKey,JSON.stringify(pref));}catch{}syncMusic();sound();panel('settings');return;}
 if(b.dataset.tab!==undefined){if(area==='levels')chapter=+b.dataset.tab;else cat=+b.dataset.tab;fullPage(area);return;}
 if(b.dataset.level){const n=+b.dataset.level;if(n!==currentLevel()&&!completed.has(ANIMALS[n-1].levelId)){note('完成前一关后解锁');return;}travel('battle',n);return;}
 if(b.dataset.animal){const a=ANIMALS.find(o=>o.id===b.dataset.animal);if(!collection.has(a.id)){note('完成第 '+a.n+' 关可捕捉');return;}chosen=a;panel('detail');return;}
 const a=b.dataset.action;if(!a)return;sound();if(a==='close')closeModal();else if(a==='home'){if(area==='battle')travel('home');else review('home');}else if(a==='start')travel('battle',currentLevel());else if(a==='nextlevel'){if(current<125){closeModal();battleScreen(current+1);}}else if(a==='restart'){closeModal();battleScreen(current);}else if(a==='prev'||a==='next')swap(a==='prev'?-1:1);
 else if(a==='gallery'||a==='levels'){if(a==='levels')chapter=Math.floor((currentLevel()-1)/25);fullPage(a);}else if(a==='visual-ad'){RC2Stats.shows++;note('视频入口演示 · 未请求广告');}else panel(a);highlight();});
function sample(returning){if(locked)return;const members=returning?ANIMALS.slice(0,32):[];completed=new Set(members.map(a=>a.levelId));collection=new Set(members.map(a=>a.id));demoInventory={undo:1,extra:1,grab:1,net:0};demoEnergy=returning?3:5;current=currentLevel();chosen=ANIMALS[0];review('home');}
el('fresh').onclick=()=>sample(false);el('returning').onclick=()=>sample(true);
el('pages').innerHTML=Object.entries(stageName).map(([k,n])=>'<button data-review="'+k+'">'+n+'</button>').join('');
el('acts').innerHTML=[['JUMP','跳跃'],['ASSEMBLE','重组'],['PIXEL_STEAL','偷像素'],['SLEEP','困倦']].map(([a,n])=>'<button data-act="'+a+'">'+n+'</button>').join('');
document.addEventListener('visibilitychange',()=>{syncMusic();if(document.hidden){actor?.suspend();detailActor?.suspend();if(session)session.paused=true;}else{if(!modal)actor?.resume();detailActor?.resume();if(session)session.paused=!!modal;}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!locked){if(modal)closeModal();else if(area==='battle')panel('settings');else review('home');}});
if(new URLSearchParams(location.search).has('play'))document.body.classList.add('player-only');
sample(false);
