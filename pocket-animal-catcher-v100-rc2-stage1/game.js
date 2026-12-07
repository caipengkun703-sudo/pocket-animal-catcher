const TI=['undo','extra','grab','net'],TN=['撤回','增加槽位','随手拿','捕捉网'];
const textures=new Map();
function texture(name){if(!textures.has(name)){let im=new Image;im.src=art(name);textures.set(name,im);}return textures.get(name);}
for(const n of ['base','rescuebase','closed','opened',...Array.from({length:6},(_,i)=>['closed'+i,'opened'+i]).flat(),...TI])texture(n);
function ink(hex){const v=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(a=>a<=.04045?a/12.92:((a+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2]>.179?'#000000':'#ffffff'}
function pic(c,n,x,y,w,h){let im=texture(n);if(im.complete&&im.naturalWidth){let k=Math.min(w/im.width,h/im.height);c.drawImage(im,x-im.width*k/2,y-im.height*k/2,im.width*k,im.height*k);}}
function round(c,x,y,w,h,r,color){c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,Math.min(r,w/2,h/2));c.fill();}
function ball(c,b,x,y,d,palette,opened=false){const shell=opened?'opened':'closed';if(palette[b.c].toLowerCase()===defaultPalette[b.c])pic(c,shell+b.c,x,y,d,d);else dynamicShell(c,shell,palette[b.c],x,y,d);const color=palette[b.c],cy=y+d*(opened?.14:.07);round(c,x-d*.215,cy-d*.14,d*.43,d*.28,d*.1,color);c.fillStyle=ink(color);c.font='900 '+Math.max(9,d*.235)+'px "Arial",sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(b.n,x,cy+.5);}
function drawTile(c,x,y,z,color){c.fillStyle=color;c.fillRect(x,y,z,z);if(z<4)return;const edge=Math.max(1,Math.floor(z*.10));c.fillStyle='rgba(255,255,255,.34)';c.fillRect(x,y,z,edge);c.fillStyle='rgba(0,22,36,.22)';c.fillRect(x,y+z-edge,z,edge);if(z>7){c.fillStyle='rgba(255,255,255,.13)';c.fillRect(x,y+edge,1,z-2*edge);}}
class Battle{
 constructor(entry,canvas){this.e=entry;this.cv=canvas;this.ctx=canvas.getContext('2d');this.mem=new Map;this.s=new PreviewRules.GameSession([entry],{get:k=>this.mem.get(k),set:(k,v)=>this.mem.set(k,v)});this.s.start(entry.levelId);
 this.slots=[];this.flights=[];this.removed=new Set;this.time=0;this.active=true;this.finished=false;this.serial=0;this.rowShifts=new Map;this.usedExtra=false;this.rescueDemo=false;this.resetView();this.tick=this.tick.bind(this);this.last=performance.now();this.frame=requestAnimationFrame(this.tick);
 canvas.onpointerdown=e=>{const box=canvas.getBoundingClientRect();const x=e.clientX-box.left,y=e.clientY-box.top;for(const t of this.targets||[])if(Math.hypot(t.x-x,t.y-y)<t.d*.54){this.pick(t.col,t.row);break;}};
 }
 resetView(){this.flights=[];this.removed.clear();this.slots=(this.s.runtime?.slots||[]).map(b=>b?{...b,display:b.n,enter:-10000,end:Infinity}:null);this.rowShifts.clear();this.refresh();}
 get free(){return this.slots.filter(b=>!b).length;}
 refresh(){if(!this.s.runtime)return;const n=this.e.level.order;el('stage-title').textContent='第 '+n+' 关';el('stage-animal').textContent=ANIMALS[n-1].name;
 const tools=el('tools');tools.innerHTML=TI.map((id,i)=>{const n=demoInventory[id];return '<button data-tool="'+id+'" class="tool t-'+id+'">'+img(id)+'<strong>'+TN[i]+'</strong><small class="'+(n?'stock':'video')+'">'+(n?'×'+n:'▸ 看视频')+'</small></button>';}).join('');}
 pick(col,row){if(!this.active||this.paused||this.s.outcome!=='play'||!this.s.canSelect(col,row))return false;
 const before=this.s.runtime.queue.map(c=>c.slice());const selected=before[col][row];if(!selected)return false;
 const count=selected.bond!=null?2:1;if(this.free<count)return false;
 const action=this.s.pick(col,row);if(!action.ok)return false;
 const remain=new Set(this.s.runtime.queue.flat().map(b=>b.id));const picked=before.flat().filter(b=>!remain.has(b.id));
 for(const b of picked){const i=this.slots.indexOf(null);const column=before.findIndex(q=>q.some(x=>x.id===b.id));const oldRow=before[column].findIndex(x=>x.id===b.id);this.slots[i]={...b,display:b.n,enter:this.time,end:Infinity,column,oldRow};for(const next of this.s.runtime.queue[column].slice(0,3))this.rowShifts.set(next.id,{t:this.time,delta:Math.max(0,before[column].findIndex(x=>x.id===next.id)-this.s.runtime.queue[column].findIndex(x=>x.id===next.id))});}
 this.addEvents(action.events);RC2Stats.picks+=picked.length;if(this.s.grabMode===false&&this.choosing){demoInventory.grab=Math.max(0,demoInventory.grab-1);this.choosing=false;this.refresh();}return true;}
 addEvents(events){const rank=new Map;for(const ev of events){const b=this.slots.find(it=>it?.id===ev.ballId);if(!b)continue;const index=rank.get(b.id)||0;rank.set(b.id,index+1);let from=Math.max(this.time,b.enter+MOTION.enter+MOTION.open,(b.lastStart??0)+22);
 b.lastStart=from;const end=from+MOTION.pixel;this.flights.push({...ev,from,end,arrived:false});if(this.removed.has(ev.pixel))RC2Stats.duplicates++;this.removed.add(ev.pixel);if(ev.remaining===0)b.end=end+MOTION.complete+MOTION.exit;}}
 tool(id){if(this.paused||this.finished||this.s.outcome!=='play')return;if(this.flights.length||this.slots.some(b=>b&&Number.isFinite(b.end))){note('色块归位后可用');return;}
 const blocked=this.s.toolUnavailable(id,this.free);if(blocked||id==='extra'&&this.usedExtra){note(blocked||'本局已增加槽位');return}
 if(!demoInventory[id]){RC2Stats.shows++;note('视频入口演示 · 未请求广告');return;}
 const z=this.s.tool(id,this.free);if(!z.ok){note(z.message);return;}
 if(id==='grab'){this.choosing=this.s.grabMode;note(this.choosing?'请选择一颗可见捕捉球':'已取消选取');return;}
 demoInventory[id]--;if(id==='extra')this.usedExtra=true;this.resetView();note({extra:'已增加一个底座',undo:'已撤回上一步',net:'捕捉网已使用'}[id]);}
 dimensions(){const w=this.cv.clientWidth,h=this.cv.clientHeight,bw=this.e.level.board.width,bh=this.e.level.board.height;
 const gTop=5,gH=h*.52;const z=Math.max(1,Math.floor(Math.min((w-28)/bw,(gH-12)/bh)));const bx=Math.round((w-bw*z)/2),by=Math.round(gTop+(gH-bh*z)/2);const sy=h*.604,qt=h*.693,qh=(h-qt)/3,qd=Math.min(w*.185,qh*.95);return {w,h,bw,bh,z,bx,by,sy,qt,qh,qd};}
 tick(now){if(!this.active)return;if(!this.paused){this.time+=Math.min(75,now-this.last);this.paint();}this.last=now;this.frame=requestAnimationFrame(this.tick);}
 paint(){const g=this.dimensions(),{w,h,z,bx,by,bw,bh,sy,qt,qh,qd}=g;if(!w||!h)return;const dpr=Math.min(devicePixelRatio||1,3),cv=this.cv;
 if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);}const c=this.ctx;c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);const st=this.s.runtime, pal=this.e.level.palette;if(!st)return;
 const xslot=i=>(w-12)*(i+.5)/this.slots.length+6, sx=col=>w*(col+.5)/4, rowY=r=>qt+(r+.5)*qh;
 const pending=new Map(this.flights.filter(f=>f.from>this.time).map(f=>[f.pixel,f.color]));
 round(c,bx-7,by-5,bw*z+14,bh*z+13,13,'#5badd0');round(c,bx-7,by-8,bw*z+14,bh*z+13,13,'#e6f9fa');round(c,bx-3,by-4,bw*z+6,bh*z+6,7,'#c9e4df');
 for(let i=0;i<st.grid.length;i++){let color=pending.has(i)?pending.get(i):st.grid[i];if(color>=0)drawTile(c,bx+(i%bw)*z,by+Math.floor(i/bw)*z,z,pal[color]);}
 const d=Math.min(w/this.slots.length*.85,h*.105);for(let i=0;i<this.slots.length;i++){pic(c,'base',xslot(i),sy+d*.13,d*1.04,d*.71);}
 if(this.rescueDemo)for(let i=0;i<2;i++)pic(c,'rescuebase',w*(.40+i*.20),sy+d*.54,d*.65,d*.3);
 let concurrent=new Set,alive=0;
 for(const f of this.flights){const i=this.slots.findIndex(b=>b?.id===f.ballId);if(i<0)continue;let p=(this.time-f.from)/MOTION.pixel;if(p<0)continue;if(!f.started){f.started=true;RC2Stats.launches++;}
 if(p>=1){if(!f.arrived){f.arrived=true;this.slots[i].display=f.remaining;RC2Stats.arrivals++;}continue;}
 concurrent.add(f.ballId);let x=bx+(f.pixel%bw+.5)*z,y=by+(Math.floor(f.pixel/bw)+.5)*z,tx=xslot(i),ty=sy-d*.12;
 c.strokeStyle=pal[f.color];c.lineWidth=Math.max(1,z*.28);c.globalAlpha=.43;c.beginPath();let prev=Math.max(0,p-.075);c.moveTo(x+(tx-x)*prev,y+(ty-y)*prev);c.lineTo(x+(tx-x)*p,y+(ty-y)*p);c.stroke();c.globalAlpha=1;let sz=z*(1-.48*p);drawTile(c,x+(tx-x)*p-sz/2,y+(ty-y)*p-sz/2,sz,pal[f.color]);}
 RC2Stats.maxParallel=Math.max(RC2Stats.maxParallel,concurrent.size);
 this.flights=this.flights.filter(f=>!f.arrived);
 for(let i=0;i<this.slots.length;i++){const b=this.slots[i];if(!b)continue;if(this.time>=b.end){this.slots[i]=null;RC2Stats.freed++;continue;}alive++;let p=clamp((this.time-b.enter)/MOTION.enter,0,1);let dx=p<1?sx(b.column)+(xslot(i)-sx(b.column))*p:xslot(i),dy=p<1?rowY(b.oldRow)+(sy-d*.10-rowY(b.oldRow))*p:sy-d*.10;
 let size=d*(1-clamp((this.time-(b.end-MOTION.exit))/MOTION.exit,0,1));if(size>1)ball(c,{...b,n:b.display},dx,dy,size,pal,concurrent.has(b.id));}
 const points=new Map;this.targets=[];for(let col=0;col<4;col++)for(let row=0;row<3;row++){const b=st.queue[col][row];if(!b)continue;let shift=this.rowShifts.get(b.id),y=rowY(row);if(shift)y+=shift.delta*qh*(1-clamp((this.time-shift.t)/MOTION.advance,0,1));let d=qd*(row===0?1:row===1?.83:.76);points.set(b.id,{x:sx(col),y,d,col,row,b});}
 for(const [id,a] of points){const b=points.get(a.b.bond);if(!b||id>b.b.id)continue;let side=Math.sign(b.x-a.x),x1=a.x+side*a.d*.36,x2=b.x-side*b.d*.36,y1=a.y+a.d*.26,y2=b.y+b.d*.26;
 c.lineJoin='round';c.lineCap='round';for(const [width,color] of [[8,'#845126'],[5,'#e4a842'],[2,'#ffe9a7']]){c.lineWidth=width;c.strokeStyle=color;c.beginPath();c.moveTo(x1,y1);c.lineTo(x1,y1+7);c.lineTo(x2,y1+7);c.lineTo(x2,y2);c.stroke();}}
 for(const t of points.values()){const paired=t.b.bond!=null;const blocked=this.free<(paired?2:1)||(t.row===0&&!this.s.canSelect(t.col,t.row));ball(c,t.b,t.x,t.y,t.d*(blocked?.85:1),pal);this.targets.push(t);}
 const left=st.grid.filter(x=>x>=0).length+this.flights.length;const total=this.e.level.board.cells.filter(c=>c>=0).length;
 el('battle-meter').style.width=(100*(total-left)/total)+'%';el('pixel-count').textContent=Math.max(0,total-left)+' / '+total;el('slot-count').textContent=alive+' / '+this.slots.length;
 if(this.s.outcome!=='play'&&!this.flights.length&&!this.slots.some(b=>b&&Number.isFinite(b.end))&&!this.finished){this.finished=true;onResult(this.s.outcome);}}
 dispose(){this.active=false;cancelAnimationFrame(this.frame);this.cv.onpointerdown=null;this.flights=[];this.slots=[];}
}
