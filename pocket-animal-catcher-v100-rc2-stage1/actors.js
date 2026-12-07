// The 100x100 rig's parts are independently registered to toy joints.
const part=(name,cls)=>'<img class="part '+cls+'" src="'+art(name)+'" alt="" draggable="false">';
const chickRig=()=>'<div class="rig"><div class="feet">'+part('foot','foot left')+part('foot','foot right')+'</div><div class="trunk">'+part('tail','tail')+part('torso','torso')+part('wing','wing right')+part('wing','wing left')+'</div><div class="face">'+part('crest','crest')+part('head','head')+part('eyes','eyes')+part('beak','beak')+'</div></div>';
class Character{
 constructor(host,animal){
  this.host=host;this.animal=animal;this.time=0;this.since=0;this.nextSteal=21000+Math.random()*18000;this.nextBlink=2800;this.lastInput=0;this.cooldown=0;this.state='LOADING';
  host.innerHTML='<div class="shadow"></div><div class="actorBody">'+(animal.id==='animal-domestic-001'?chickRig():'<img class="guest" alt="" src="assets/gallery/'+animal.id+'.webp">')+'</div><div class="scraps"></div><div class="thief">'+img('closed')+'</div>'+img('cube','stolen-pixel')+'<div class="speech" hidden></div>';
  this.set('ASSEMBLE');this.last=performance.now();this.frame=this.frame.bind(this);this.raf=requestAnimationFrame(this.frame);
 }
 set(state){this.state=state;this.since=this.time;this.host.dataset.act=state;const scraps=this.host.querySelector('.scraps');scraps.replaceChildren();
  if(['ASSEMBLE','REASSEMBLE','MORPH','PIXEL_STEAL'].includes(state)){for(let i=0;i<12;i++){let n=document.createElement('i');n.style.setProperty('--fx',(Math.cos(i*2.4)*(40+(i%4)*12))+'px');n.style.setProperty('--fy',(Math.sin(i*2.4)*55)+'px');n.style.setProperty('--dt',(i%4)*35+'ms');scraps.append(n);}}fragments(this.host,state);}
 action(name){if(this.paused)return;this.lastInput=this.time; if(this.state==='SLEEP'){this.set('WAKE');return;} if(name==='PIXEL_STEAL'){if(this.time<this.cooldown)return;this.cooldown=this.time+3900;this.nextSteal=this.time+20000+Math.random()*20000;}
  this.set(name);let bubble=this.host.querySelector('.speech');bubble.hidden=!['JUMP','PIXEL_STEAL','CURIOUS'].includes(name);bubble.textContent=name==='PIXEL_STEAL'?'把像素还给我！':name==='CURIOUS'?'发现了什么？':'啾！';}
 frame(now){if(this.paused)return;this.time+=Math.min(80,now-this.last);this.last=now;const t=this.time-this.since;
  const limits={LOADING:0,ASSEMBLE:760,BLINK:200,CURIOUS:950,JUMP:720,SHAKE:680,PIXEL_STEAL:MOTION.steal,REASSEMBLE:620,WAKE:600,MORPH:600};
  if(this.state==='PIXEL_STEAL' && t>1750)this.host.querySelector('.speech').textContent='抓回来啦！';
  if(limits[this.state]!==undefined && t>=limits[this.state]){const prev=this.state;this.host.querySelector('.speech').hidden=true;this.set(prev==='PIXEL_STEAL'?'REASSEMBLE':'IDLE');}
  if(this.state==='IDLE'){if(this.time>=this.nextSteal){this.action('PIXEL_STEAL');}else if(this.time-this.lastInput>13000 && this.time+5000<this.nextSteal){this.set('SLEEP');}else if(this.time>this.nextBlink){this.nextBlink=this.time+2300+Math.random()*2600;this.set('BLINK');}}
  if(this.state==='SLEEP' && this.time>=this.nextSteal-900){this.lastInput=this.time;this.set('WAKE');}
  this.raf=requestAnimationFrame(this.frame);
 }
 suspend(){if(this.paused)return;this.paused=true;cancelAnimationFrame(this.raf);this.savedState=this.state;this.host.dataset.act='SUSPENDED';this.host.classList.add('paused');}
 resume(){if(!this.paused)return;this.paused=false;this.host.dataset.act=this.state;this.last=performance.now();this.host.classList.remove('paused');this.raf=requestAnimationFrame(this.frame);}
 destroy(){cancelAnimationFrame(this.raf);this.paused=true;this.host.replaceChildren();}
}
