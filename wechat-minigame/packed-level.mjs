// A run token stores one of seven cell values and a run length from 1 to 8.
// Queue integers use five payload bits and a continuation bit, with no platform APIs.
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function encodeCells(cells){
  let result='';
  for(let start=0;start<cells.length;){
    const color=cells[start];
    let count=1;
    while(count<8&&cells[start+count]===color)count++;
    result+=alphabet[(count-1)*8+color+1];
    start+=count;
  }
  return result;
}

function decodeCells(packed){
  const cells=[];
  for(let i=0;i<packed.length;i++){
    const token=alphabet.indexOf(packed[i]),color=(token&7)-1;
    for(let n=token>>3;n>=0;n--)cells.push(color);
  }
  return cells;
}

function integer(n){
  let out='';
  while(n>=32){out+=alphabet[32+(n%32)];n=Math.floor(n/32);}
  return out+alphabet[n];
}

function encodeLane(lane){
  let out='';
  for(const ball of lane){
    if(Object.keys(ball).some(key=>!['id','c','n','bond'].includes(key)))
      throw Error('Unsupported queue attribute');
    const hasBond=ball.bond!==undefined;
    out+=integer(ball.id)+integer((ball.n-1)*16+ball.c*2+Number(hasBond));
    if(hasBond)out+=integer(ball.bond);
  }
  return out;
}

function decodeLane(encoded){
  let pos=0;
  const read=()=>{
    let value=0,scale=1;
    while(pos<encoded.length){
      const digit=alphabet.indexOf(encoded[pos++]);
      value+=(digit&31)*scale;
      if(digit<32)return value;
      scale*=32;
    }
    throw Error('Truncated queue integer');
  };
  const lane=[];
  while(pos<encoded.length){
    const id=read(),fields=read();
    const ball={id,c:(fields%16)>>1,n:Math.floor(fields/16)+1};
    if(fields%2)ball.bond=read();
    lane.push(ball);
  }
  return lane;
}

export function packStage(stage){
  const {board,queue,...rules}=stage.level;
  return {...stage,level:{...rules,board:{...board,cells:encodeCells(board.cells)},queue:queue.map(encodeLane)}};
}

function lazyField(object,key,read){
  Object.defineProperty(object,key,{enumerable:true,configurable:true,get(){
    const value=read();
    Object.defineProperty(object,key,{value,enumerable:true,writable:true,configurable:true});
    return value;
  }});
}

export function openStage(stage){
  const packed=stage.level;
  const board={...packed.board},level={...packed,board};
  lazyField(board,'cells',()=>decodeCells(packed.board.cells));
  lazyField(level,'queue',()=>packed.queue.map(decodeLane));
  return {...stage,level};
}
