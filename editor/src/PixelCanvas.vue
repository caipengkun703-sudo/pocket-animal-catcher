<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,onMounted,ref,watch} from 'vue';
import {paintLine,floodFill,pointInCanvas} from '../../packages/editor-model/index.js';
import type {Point} from '../../packages/editor-model/index.js';
const props=defineProps<{cells:number[];size:number;rows:number;palette:string[];tool:'brush'|'eraser'|'fill'|'picker';color:number;mirror:boolean;grid:boolean;zoom:number;disabled:boolean}>();
const emit=defineEmits<{begin:[];paint:[cells:number[]];end:[];pick:[color:number];zoom:[value:number]}>();
const canvas=ref<HTMLCanvasElement|null>(null),stage=ref<HTMLDivElement|null>(null),hover=ref<Point|null>(null);
const width=computed(()=>Math.round(props.size*12*props.zoom/100));
let drawing=false,pointer:number|null=null,last:Point|null=null,working:number[]=[];let observer:ResizeObserver|undefined;
function draw(){const el=canvas.value;if(!el)return;const scale=16;el.width=props.size*scale;el.height=props.rows*scale;const ctx=el.getContext('2d');if(!ctx)return;ctx.imageSmoothingEnabled=false;
 const cells=drawing?working:props.cells;
 for(let y=0;y<props.rows;y++)for(let x=0;x<props.size;x++){const v=cells[y*props.size+x];ctx.fillStyle=v>=0?props.palette[v]:(x+y)%2?'#dce5df':'#f2f6f3';ctx.fillRect(x*scale,y*scale,scale,scale);}
 if(props.grid){ctx.strokeStyle='rgba(30,65,48,.16)';ctx.lineWidth=1;ctx.beginPath();for(let p=0;p<=Math.max(props.size,props.rows);p++){ctx.moveTo(p*scale+.5,0);ctx.lineTo(p*scale+.5,el.height);ctx.moveTo(0,p*scale+.5);ctx.lineTo(el.width,p*scale+.5);}ctx.stroke();}
}
function point(e:PointerEvent){return canvas.value?pointInCanvas(e.clientX,e.clientY,canvas.value.getBoundingClientRect(),props.size,props.rows):null;}
function stamp(p:Point){const next=props.tool==='fill'?floodFill(working,props.size,p,props.color,props.mirror):paintLine(working,props.size,last??p,p,props.tool==='eraser'?-1:props.color,props.mirror);last=p;if(next.some((v,i)=>v!==working[i])){working=next;emit('paint',next.slice());draw();}}
function down(e:PointerEvent){if(props.disabled||e.button!==0||drawing)return;const p=point(e);if(!p)return;e.preventDefault();hover.value=p;
 if(props.tool==='picker'){emit('pick',props.cells[p.y*props.size+p.x]);return;}
 working=props.cells.slice();last=null;drawing=true;pointer=e.pointerId;canvas.value?.setPointerCapture(e.pointerId);emit('begin');stamp(p);
}
function move(e:PointerEvent){hover.value=point(e);if(!drawing||e.pointerId!==pointer||props.tool==='fill')return;if(!hover.value){last=null;return;}stamp(hover.value);}
function end(e?:PointerEvent){if(!drawing||(e&&e.pointerId!==pointer))return;drawing=false;last=null;const id=pointer;pointer=null;if(id!==null&&canvas.value?.hasPointerCapture(id))canvas.value.releasePointerCapture(id);emit('end');void nextTick(draw);}
function fit(){if(!stage.value)return;emit('zoom',Math.max(25,Math.min(400,Math.floor(Math.min((stage.value.clientWidth-48)/props.size,(stage.value.clientHeight-48)/props.rows)/12*100))));}
watch(()=>[props.cells,props.palette,props.grid,props.size,props.rows],()=>void nextTick(draw),{deep:true});
watch(()=>[props.size,props.rows],()=>void nextTick(fit));
watch(()=>props.disabled,v=>{if(v)end();});
onMounted(()=>{draw();fit();observer=new ResizeObserver(()=>{if(canvas.value)draw();});if(stage.value)observer.observe(stage.value);});
onBeforeUnmount(()=>{observer?.disconnect();end();});
defineExpose({fit,end});
</script>
<template>
 <div ref="stage" class="paint-stage" :class="{blocked:disabled}">
  <div class="paint-space" :style="{minWidth:`${width+48}px`,minHeight:`${width*rows/size+48}px`}">
   <canvas ref="canvas" role="img" :aria-label="`${size}乘${rows}可编辑像素画布`" :style="{width:`${width}px`,height:`${width*rows/size}px`,cursor:tool==='picker'?'copy':'crosshair'}" @pointerdown="down" @pointermove="move" @pointerup="end" @pointercancel="end" @lostpointercapture="end" @pointerleave="hover=null" @contextmenu.prevent />
  </div>
 </div>
 <div class="canvas-readout"><span>{{ hover ? `X ${hover.x} · Y ${hover.y}` : '左上为原点 · 行优先排列' }}</span><span>{{ disabled?'请先应用或放弃 JSON 文本修改': '点击或拖动绘制 · 空白为 −1' }}</span></div>
</template>
