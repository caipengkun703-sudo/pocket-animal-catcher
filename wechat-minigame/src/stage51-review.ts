// Included only by the isolated --stage51 review entry. No network or real save keys.
import {emptyPlayer} from '../../packages/operations/model.mjs';
import {newEconomy} from '../../packages/economy/model.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';
import {SaveJournal} from './operations-save';
import {readDisplay,wxStorage,type WxPlatform,type Touches} from './platform';
import type {SaveStorage} from './session';
import type {Stage} from './content';
import {badgeForScore} from '../../game/level-badges.mjs';

type LocalHost=WxPlatform&{
  offTouchEnd?:(callback:(e:Touches)=>void)=>void;
  offWindowResize?:(callback:()=>void)=>void;
}
export interface Review { canvas:HTMLCanvasElement; storage:SaveStorage; direct?:string }
const family='pocket.animals.51.local:';
const groups=['domestic','forest','grassland','ocean','zoo','prehistoric','insect'];
const names=['家养','森林','草原','海洋','动物园','史前','昆虫'];

// Keep at most two private test generations. The active one is untouched until the new seed is ready.
function bank(host:WxPlatform,id:'a'|'b',reset:boolean){
  const db=wxStorage(host,family+id+':');
  const keys=new Set<string>(JSON.parse(db.get('keys')??'[]'));
  if(reset){
    for(const key of keys)db.remove(key);
    keys.clear();db.set('keys','[]');
  }
  return {...db,set(key:string,value:string){
    if(!keys.has(key)){
      keys.add(key);
      try{db.set('keys',JSON.stringify([...keys]));}catch(err){keys.delete(key);throw err;}
    }
    db.set(key,value);
  }};
}
function seed(host:WxPlatform,stages:Stage[],mode:number){
  const meta=wxStorage(host,family),was=meta.get('last');
  if(mode===-1)return bank(host,was==='b'?'b':'a',false);
  const id=was==='a'?'b':'a',storage=bank(host,id,true);
  if(mode!==0){
    const now=Date.now(),firstAt=new Date(now).toISOString(),player=emptyPlayer();
    // -2 is a V1.1.0 fixture. A direct jump simulates completion of the exact global prefix.
    for(const a of stages.slice(0,mode===-2?125:mode-1)){
      const version=mode===-2?a.version-1:a.version;
      player.completed[a.levelId]={animalId:a.animalId,version,firstAt};
      player.unlocked[a.animalId]={levelId:a.levelId,firstAt};
    }
    const economy=newEconomy({...DEFAULT_CONFIG,simulatedAds:false},now);
    new SaveJournal(storage).write({version:2,player,economy,settlements:{},reviveAds:{},legacyCompleted:[],legacyCollected:[]},true);
  }
  meta.set('last',id);
  return storage;
}
export function chooseStage(host:LocalHost,stages:Stage[],launch:(review:Review)=>void){
  const canvas=host.createCanvas(),c=canvas.getContext('2d')!;
  let active=true,selected=0;
  let buttons:Array<{x:number;y:number;w:number;h:number;code:number}>=[];
  function draw(){
    if(!active)return;
    const {view:v,dpr}=readDisplay(host);
    const w=v.width,h=v.height,left=v.left+10,top=v.top+9,width=w-left-v.right-10;
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    c.scale(canvas.width/w,canvas.height/h);
    const sky=c.createLinearGradient(0,0,0,h);
    sky.addColorStop(0,'#bfe7fc');sky.addColorStop(.74,'#e0f4ef');sky.addColorStop(1,'#fff1ce');
    c.fillStyle=sky;c.fillRect(0,0,w,h);
    buttons=[];
    function text(t:string,x:number,y:number,size:number,color:string,max:number,bold=false){
      c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;
      c.font=(bold?'700 ':'500 ')+size+'px sans-serif';c.fillText(t,x,y,max);
    }
    function tile(x:number,y:number,bw:number,bh:number,code:number,fill:string,edge:string){
      buttons.push({x,y,w:bw,h:bh,code});
      const r=Math.min(12,bh*.27);
      c.beginPath();c.moveTo(x+r,y);c.arcTo(x+bw,y,x+bw,y+bh,r);c.arcTo(x+bw,y+bh,x,y+bh,r);
      c.arcTo(x,y+bh,x,y,r);c.arcTo(x,y,x+bw,y,r);c.closePath();
      c.fillStyle=fill;c.fill();c.lineWidth=1.25;c.strokeStyle=edge;c.stroke();
    }
    text('口袋动物捕捉',w/2,top+13,21,'#244c5e',width,true);
    text('V1.2.0  ·  210 关本地验收',w/2,top+39,13,'#446472',width);
    const quick=(width-12)/3;
    ['新玩家','旧档 125','继续试玩'].forEach((name,i)=>{
      const x=left+i*(quick+6);
      tile(x,top+57,quick,40,-i,'#fff6dd','#d4ae60');
      text(name,x+quick/2,top+77,15,'#65451f',quick-6,true);
    });
    const tw=(width-12)/4;
    names.forEach((name,i)=>{
      const x=left+(i%4)*(tw+4)+(i>=4?(tw+4)/2:0),y=top+111+36*Math.floor(i/4);
      tile(x,y,tw,31,-10-i,i===selected?'#337759':'#ffffff','#9ac6ab');
      text(name,x+tw/2,y+16,14,i===selected?'white':'#365c50',tw-4,true);
    });
    const y0=top+190,gap=5,bw=(width-4*gap)/5,bh=(h-v.bottom-y0-45-5*gap)/6;
    stages.filter(a=>a.categoryId===groups[selected]).sort((a,b)=>a.categoryOrder!-b.categoryOrder!).forEach((a,i)=>{
      const x=left+(i%5)*(bw+gap),y=y0+Math.floor(i/5)*(bh+gap),badge=badgeForScore(a.V2!)!;
      tile(x,y,bw,bh,a.sortOrder!,badge.fill,badge.edge);
      text(a.sortOrder!+' · '+badge.label,x+bw/2,y+bh*.31,Math.min(12,bh*.27),badge.ink,bw-6,true);
      text(a.name,x+bw/2,y+bh*.68,Math.min(14,bh*.29),'#283e50',bw-6,true);
    });
    text('点关卡直达 · 新建模拟进度 · 不影响正式存档',w/2,h-v.bottom-21,12,'#495f60',width);
  }
  function end(e:Touches){
    if(!active||e.touches.length||e.changedTouches.length!==1)return;
    const p=e.changedTouches[0],hit=buttons.find(t=>p.clientX>=t.x&&p.clientY>=t.y&&p.clientX<t.x+t.w&&p.clientY<t.y+t.h);
    if(!hit)return;
    const code=hit.code;
    if(code<=-10){selected=-code-10;draw();return;}
    const mode=code===-1?-2:code===-2?-1:code;
    try{
      const storage=seed(host,stages,mode);
      active=false;host.offTouchEnd?.(end);host.offWindowResize?.(draw);
      launch({canvas,storage,direct:mode>0?stages[mode-1].levelId:undefined});
    }catch{
      host.showModal?.({title:'无法打开本地试玩',content:'请检查本地存储空间，再重新打开。',showCancel:false});
    }
  }
  draw();host.onWindowResize?.(draw);host.onTouchEnd(end);
}
