// Count exact work on 60 animation frames with a fixed snapshot; excludes real-device timings.
import {build} from 'esbuild';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeFile} from 'node:fs/promises';
export async function loadRendering(directory=process.cwd()){
  const {outputFiles}=await build({absWorkingDir:resolve(directory),stdin:{resolveDir:resolve(directory),contents:`
    export {GameView} from './wechat-minigame/src/view';
    export {CaptureTimeline} from './wechat-minigame/src/capture-timeline';
    export {BoardTexture} from './wechat-minigame/src/board-texture';
    export {BallAtlas} from './wechat-minigame/src/ball-atlas';`},bundle:true,format:'esm',write:false});
  return import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
}
export async function probeView(directory){
  const {GameView}=await loadRendering(directory);
  const noop=()=>{},layers=[];
  let selectReads=0;
  const context=new Proxy({canvas:{width:390},measureText:s=>({width:s.length*7}),createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})},{
    get:(self,k)=>k in self?self[k]:noop
  });
  const view=new GameView(context,()=>null,undefined,(w,h)=>{
    const layer={width:w,height:h,getContext:()=>context};layers.push(layer);return layer;
  });
  const level={order:1,board:{width:32,height:32,cells:Array.from({length:1024},(_,i)=>i%6)},palette:['#ffff00','#00ffff','#00ff00','#ff0000','#000000','#ffffff']};
  const queue=Array.from({length:4},(_,col)=>Array.from({length:12},(_,row)=>({id:col*12+row+1,n:8,c:row%6})));
  const runtime={queue,slots:Array(5).fill(null),grid:level.board.cells.slice()};
  const model={immutableRuntime:true,cards:[{levelId:'bench',name:'测量',animalId:'fixture',level}],screen:'play',selectedId:'bench',runtime,inventory:{undo:3,extra:3,net:3,grab:3},canSelect:(_,row)=>{selectReads++;return row===0;},grabMode:false};
  const viewport={width:390,height:844,top:68,right:0,bottom:18,left:0,pixelRatio:2};
  for(let frame=0;frame<60;frame++)view.draw(model,viewport,frame*16);
  const initialSelectReads=selectReads;
  model.grabMode=true;view.draw(model,viewport,1000);const grabSelectReads=selectReads-initialSelectReads;
  model.runtime={...runtime,queue:runtime.queue.map(col=>col.slice())};view.draw(model,viewport,1020);
  const stateSelectReads=selectReads-initialSelectReads-grabSelectReads;
  const beforeRelease=layers.map(({width,height})=>[width,height]);
  view.releaseResources?.();
  const afterRelease=layers.map(({width,height})=>[width,height]);
  return {frameCount:60,visibleBalls:12,initialSelectReads,grabSelectReads,stateSelectReads,beforeRelease,afterRelease};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [before,after]=process.argv.slice(2);
  if(!before||!after)throw Error('Pass baseline and current repository paths');
  const result={before:await probeView(before),after:await probeView(after)};
  await writeFile('docs/v0263/performance/render-probe.json',JSON.stringify(result,null,2)+'\n');
  console.log(result);
}
