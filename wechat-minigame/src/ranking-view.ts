import {boardGeometry} from '../ranking-open-data/geometry.js';
import {homeHeaderLayout} from './game-club';
import {homeLayout} from './home-scene';
import {fitPage,PAGE_WIDTH} from './layout';
import {circle,label,line,plate,roundPath,type Ctx} from './paint';
import {surface,vertical,webButton} from './web-paint';
import type {Rect,Viewport} from './view-model';

declare const __RANK_RELEASE__:boolean;
export type RankingState='idle'|'loading'|'shared'|'denied'|'network'|'unavailable'|'error';
export interface RankingViewState {
  diagnostic?:boolean;state:RankingState;message?:string;score:number;total:number;
  sharedCanvas?:CanvasImageSource;canShare:boolean;canRetry:boolean;
}
const ink='#284956',green='#346c60';
const rect=(x:number,y:number,w:number,h:number):Rect=>({x,y,w,h});
export function rankingHomeEntry(v:Viewport):Rect {
  const frame=fitPage(v),w=PAGE_WIDTH*frame.scale,h=frame.h*frame.scale;
  const {energy}=homeHeaderLayout(w,true);
  const {logo,animal}=homeLayout(w,h,'animal-forest-001','forest');
  const width=Math.min(50,w*.145);
  const x=frame.x+8;
  // Wide logos need their own row. The side rail underneath them leaves the animal free.
  const y=frame.y+Math.max(energy.y+energy.h+6,logo.x>=8+width+3?0:logo.y+logo.h+3);
  const height=Math.min(59,Math.max(46,animal.y+animal.h*.50-(y-frame.y)-3));
  return rect(x,y,width,height);
}

// Bevelled gold cup with stepped handles and foot, drawn from one design at both sizes.
function trophy(c:Ctx,cx:number,cy:number,size:number){
  c.save();c.translate(cx,cy);c.scale(size/48,size/48);c.translate(-24,-24);
  function polygon(points:number[][],fill:string|CanvasGradient){
    c.beginPath();c.moveTo(points[0][0],points[0][1]);
    for(const p of points.slice(1))c.lineTo(p[0],p[1]);
    c.closePath();c.fillStyle=fill;c.fill();
  }
  for(const x of [0,1]){
    c.save();if(x){c.translate(48,0);c.scale(-1,1);}
    line(c,[[12,12],[4,12],[4,19],[7,24],[13,26]],'#9a591a',4);
    line(c,[[12,11],[5,11],[5,18],[8,22],[12,23]],'#ffd868',2.8);c.restore();
  }
  polygon([[10,8],[38,8],[37,19],[34,25],[29,29],[26,30],[26,34],[30,35],[32,38],[34,39],[34,43],[14,43],[14,39],[17,38],[18,35],[22,34],[22,30],[18,29],[13,24],[11,19]],'#966025');
  polygon([[11,8],[37,8],[35,20],[31,25],[26,28],[25,34],[28,35],[30,38],[18,38],[20,35],[23,34],[22,28],[17,25],[13,19]],vertical(c,8,25,'#ffeb8b','#efa91f'));
  polygon([[12,9],[17,9],[17,16],[19,22],[16,21],[14,17]],'#fff3af');
  polygon([[32,10],[36,10],[35,19],[31,24],[27,26],[30,21]],'#d7881f');
  plate(c,10,6,28,4,1.5,'#ffe188','#b7762e');
  polygon([[17,38],[31,38],[33,40],[15,40]],'#ffdf73');
  polygon([[15,40],[33,40],[33,42],[15,42]],'#df9b25');c.restore();
}
export function drawRankingEntry(c:Ctx,v:Viewport){
  const r=rankingHomeEntry(v),cx=r.x+r.w/2,size=Math.min(r.w-7,r.h-17);
  c.save();
  surface(c,rect(cx-size/2,r.y,size,size),10,'#fff7de','#cba768',1,'#caad75',2);
  trophy(c,cx,r.y+size/2,size*.88);
  label(c,'排行榜',cx,r.y+size+10,Math.min(13,r.w/3.4),'#3d5e58',650,'center');c.restore();
}

export function rankingPageLayout(v:Viewport){
  const usableWidth=v.width-v.left-v.right,usableHeight=v.height-v.top-v.bottom;
  const margin=Math.max(8,Math.min(18,usableWidth*.036));
  const width=Math.min(usableWidth-2*margin,580),x=v.left+(usableWidth-width)/2;
  const top=v.top+6,bottom=v.top+usableHeight-9,headH=45,inviteH=Math.min(47,Math.max(36,usableHeight*.077));
  const back=rect(x,top,Math.min(59,width*.20),37);
  const retry=rect(x+width-Math.min(82,width*.25),top,Math.min(82,width*.25),37);
  const inviteW=Math.min(340,width*.80),invite=rect(x+(width-inviteW)/2,bottom-inviteH,inviteW,inviteH);
  const panel=rect(x,top+headH,width,Math.max(35,invite.y-12-top-headH));
  const content=rect(panel.x+5,panel.y+5,panel.w-10,panel.h-10);
  const board=boardGeometry(content.w,content.h);
  const scrollRegion=rect(content.x,content.y+board.listTop,content.w,board.listBottom-board.listTop);
  const local=rect(content.x,content.y+board.footerTop,content.w,board.footerHeight);
  return {back,retry,invite,panel,content,local,scrollRegion};
}
const statusText:Record<Exclude<RankingState,'shared'>,[string,string]>={
  idle:['加入好友排行榜','参与后，微信将托管你的正式收藏数量，用于和已参与的好友排名。'],
  loading:['正在加载好友成绩',''],
  denied:['尚未获得授权','你可以继续捕捉动物，稍后再来。'],
  network:['网络连接异常','请稍后重试。'],
  unavailable:['排行榜暂不可用','你可以返回首页继续捕捉动物。'],
  error:['成绩暂未同步','请稍后重试。'],
};
function copyLines(c:Ctx,text:string,x:number,y:number,maxWidth:number){
  c.font='14px system-ui,sans-serif';
  let current='';const parts:string[]=[];
  for(const ch of text){if(current&&c.measureText(current+ch).width>maxWidth){parts.push(current);current='';}current+=ch;}
  if(current)parts.push(current);
  parts.slice(0,3).forEach((part,i)=>label(c,part+(i===2&&parts.length>3?'…':''),x,y+i*20,14,'#4c6973',500,'center'));
}
export function drawRankingPage(c:Ctx,v:Viewport,data:RankingViewState){
  const {back,retry,invite,panel,content,local}=rankingPageLayout(v);
  c.save();
  try{
    c.fillStyle=vertical(c,0,v.height,'#a3ddef','#eff9e9');c.fillRect(0,0,v.width,v.height);
    webButton(c,back,'返回','#fff8e9','#43677a',14,'#78a3af',2,11,'#a8bfb6');
    label(c,'好友排行榜',panel.x+panel.w/2,back.y+((typeof __RANK_RELEASE__==='undefined'||!__RANK_RELEASE__)&&data.diagnostic?12:18),Math.min(24,panel.w*.066),ink,800,'center');
    if((typeof __RANK_RELEASE__==='undefined'||!__RANK_RELEASE__)&&data.diagnostic)label(c,'查看诊断',panel.x+panel.w/2,back.y+32,12,green,500,'center');
    if(data.canRetry){
      const retryLabel=data.state==='idle'?'参与上榜':data.state==='shared'?'刷新':'重试';
      webButton(c,retry,retryLabel,data.state==='idle'?'#ffd775':'#fff8e9',ink,14,'#8ea792',2,11,'#b0b99f');
    }
    surface(c,panel,18,'#fffaf0','#a7c0b3',1.5,'#99b8a8',3);
    c.save();roundPath(c,content.x,content.y,content.w,content.h,13);c.clip();
    try{
      if(data.state==='shared'&&data.sharedCanvas){
        label(c,'正在加载微信好友成绩…',content.x+content.w/2,content.y+content.h*.42,15,green,550,'center');
        c.drawImage(data.sharedCanvas,content.x,content.y,content.w,content.h);
        if(data.message){
          const notice=rect(content.x+8,local.y-34,content.w-16,30);
          surface(c,notice,9,'#fff3d5','#d6c097');
          label(c,data.message,notice.x+notice.w/2,notice.y+15,12,ink,600,'center');
        }
      }else{
        const state=data.state==='shared'?'loading':data.state;
        const midX=content.x+content.w/2;
        const freeH=local.y-content.y;
        const middle=content.y+freeH*.47;
        const iconSize=Math.min(64,Math.max(25,freeH*.19));
        circle(c,midX,middle-iconSize*.63,iconSize*.68,'#fff0c4');
        trophy(c,midX,middle-iconSize*.63,iconSize);
        label(c,statusText[state][0],midX,middle+iconSize*.40,Math.min(20,content.w*.06),ink,750,'center');
        copyLines(c,data.message||statusText[state][1],midX,middle+iconSize*.40+28,content.w-34);
        surface(c,local,11,'#e2f1db');
        label(c,'我的排名',local.x+12,local.y+local.h*.34,12,green,600);
        label(c,state==='loading'?'同步中':'暂未上榜',local.x+12,local.y+local.h*.71,15,ink,700);
        label(c,'已捕捉 '+data.score+' / '+data.total,local.x+local.w-12,local.y+local.h*.5,15,green,650,'right');
      }
    }finally{c.restore();}
    webButton(c,invite,'邀请好友挑战',data.canShare?'#78ca56':'#dfE6dd',data.canShare?'#203e25':'#708074',17,data.canShare?'#598946':'#a5b7a5',3,14);
  }finally{c.restore();}
}
