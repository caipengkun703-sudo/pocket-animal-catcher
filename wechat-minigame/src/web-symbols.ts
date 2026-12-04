// The browser's navigation uses system-font pictographs. These small native paths
// keep the same subjects and colors without depending on a phone's emoji font.
import {circle,line,roundPath,type Ctx} from './paint';

type SymbolName='homeBolt'|'homeBook'|'homeGear'|'energy'|'map'|'book'|'paw'|'settings'|'undo'|'extra'|'grab'|'net'|'celebrate';
export function drawSymbol(c:Ctx,name:SymbolName,x:number,y:number,size:number) {
  c.save();c.translate(x,y);c.scale(size/20,size/20);c.lineJoin='round';c.lineCap='round';c.lineWidth=1.2;
  const path=(points:number[][],fill:string,edge?:string)=>{
    c.beginPath();c.moveTo(points[0][0],points[0][1]);for(const p of points.slice(1))c.lineTo(p[0],p[1]);c.closePath();c.fillStyle=fill;c.fill();if(edge){c.strokeStyle=edge;c.stroke();}
  };
  switch(name) {
    case 'homeBolt':
      path([[1,-9],[-8,2],[-1,2],[-3,9],[8,-3],[1,-3],[3,-9]],'#fffaf0','#d89b27');break;
    case 'homeBook':{
      c.strokeStyle='#8296b3';c.lineWidth=1.8;
      for(const direction of [-1,1]){
        c.save();c.scale(direction,1);c.beginPath();c.moveTo(0,-4);c.quadraticCurveTo(4,-7,8.5,-6.7);
        c.lineTo(8.5,6);c.quadraticCurveTo(4,5.4,0,8);c.closePath();c.stroke();c.restore();
      }break;
    }
    case 'homeGear':{
      const points:number[][]=[];
      for(let i=0;i<36;i++){const angle=i*Math.PI/18,r=[7.1,7.1,8.9,9.2,8.9,7.1][i%6];points.push([Math.cos(angle)*r,Math.sin(angle)*r]);}
      c.lineWidth=1.8;path(points,'#fffaf0','#9581b1');c.beginPath();c.arc(0,0,2.6,0,Math.PI*2);c.stroke();break;
    }
    case 'energy':
      path([[1,-9],[-6,2],[-1,2],[-3,9],[7,-3],[2,-3],[4,-9]],'#edbd53','#aa822f');break;
    case 'map':
      path([[-9,-5],[-3,-8],[3,-5],[9,-8],[9,6],[3,9],[-3,6],[-9,9]],'#8bc7ee','#699ebb');
      path([[-3,-8],[3,-5],[3,9],[-3,6]],'#90b0db');
      path([[-8,-3],[-5,-5],[-4,-1],[-6,1],[-6,4],[-8,5]],'#72ad68');
      path([[1,-1],[6,-4],[8,-2],[8,1],[6,2],[5,5],[2,4]],'#77aa61');
      break;
    case 'book':
      path([[-9,-6],[-1,-5],[0,-4],[1,-5],[9,-6],[9,7],[1,7],[0,8],[-1,7],[-9,7]],'#628fb2');
      path([[-8,-7],[-3,-7],[0,-5],[0,6],[-3,5],[-8,5]],'#f7f7fa','#d6deed');
      path([[0,-5],[3,-7],[8,-7],[8,5],[3,5],[0,6]],'#f5f2ff','#d6deed');
      break;
    case 'paw':
      for(const [dx,dy,r] of [[-6,-2,2.2],[-3,-6,2.4],[2,-7,2.4],[6,-4,2.2]])circle(c,dx,dy,r,'#6b5273');
      c.beginPath();c.moveTo(-6,4);c.quadraticCurveTo(-5,2,-2,-1);c.quadraticCurveTo(0,-4,3,-1);c.quadraticCurveTo(9,4,5,7);c.quadraticCurveTo(3,8,0,6);c.quadraticCurveTo(-6,9,-6,4);c.fillStyle='#6b5273';c.fill();break;
    case 'settings':{
      const pts:number[][]=[];for(let i=0;i<32;i++){const a=i*Math.PI/16,r=[8.2,8.2,6.0,6.0][i%4];pts.push([Math.cos(a)*r,Math.sin(a)*r]);}
      path(pts,'#a897b8','#8b789c');circle(c,0,0,3.3,'#eae5f3','#9985ab');break;
    }
    case 'undo':
      c.strokeStyle='#668973';c.lineWidth=2.4;c.beginPath();c.moveTo(7,5);c.quadraticCurveTo(7,-5,-6,-3);c.stroke();line(c,[[-2,-7],[-7,-3],[-2,1]],'#668973',2.4);break;
    case 'extra':
      roundPath(c,-8,-7,12,12,2);c.strokeStyle='#8a66ad';c.lineWidth=1.8;c.stroke();line(c,[[5,1],[5,8]],'#8760a9',1.8);line(c,[[1.5,4.5],[8.5,4.5]],'#8760a9',1.8);break;
    case 'grab':
      c.beginPath();c.moveTo(-4,7);c.lineTo(-8,0);c.quadraticCurveTo(-9,-3,-6,-3);c.lineTo(-3,0);c.lineTo(-4,-8);c.quadraticCurveTo(-3,-11,-1,-8);c.lineTo(0,-3);c.lineTo(6,-3);c.quadraticCurveTo(9,-2,7,3);c.lineTo(5,8);c.closePath();c.fillStyle='#efb766';c.fill();c.strokeStyle='#af7b3c';c.stroke();break;
    case 'net':
      path([[-7,-6],[8,-6],[7,6],[-8,6] ],'#eff8fd','#7c9ba9');
      for(let i=-5;i<8;i+=4)line(c,[[i,-5],[i-1,5]],'#94adb6',.8);
      for(let i=-3;i<6;i+=3)line(c,[[-7,i],[7,i]],'#94adb6',.8);
      line(c,[[-9,7],[-8,-7],[8,-7],[9,7]],'#db7995',1.7);break;
    case 'celebrate':
      path([[-8,9],[-4,-4],[4,3]],'#e7ad55','#bb8640');path([[-7,5],[-6,2],[-1,5],[-3,6]],'#d67b66');
      for(const [dx,dy,col] of [[2,-5,'#d497c1'],[6,-6,'#7aacbf'],[7,-1,'#dba34f'],[0,-9,'#a5ba78']] as const){c.beginPath();c.moveTo(dx-1,dy-1);c.quadraticCurveTo(dx+2,dy-2,dx+1,dy+1);c.strokeStyle=col;c.lineWidth=1.8;c.stroke();}
      break;
  }
  c.restore();
}
