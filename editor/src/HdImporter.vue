<script setup lang="ts">
import {computed,onBeforeUnmount,ref,shallowRef,watch,watchEffect} from 'vue';
import {minimumDistance} from './palette-distance';
import {gridExtent,hex,rgbAt,type Grid} from './hd-analysis';
import type {Method} from './hd-sampling';
import type {Ready,Result,Settings} from './hd.worker';
import type {ImageApplication} from './image-workflow';
import HdBoard from './HdBoard.vue';
const props=defineProps<{file:File;disabled:boolean;current:boolean}>();
const emit=defineEmits<{create:[ImageApplication];apply:[ImageApplication]}>();
const info=shallowRef<Ready|null>(null),result=shallowRef<Result|null>(null),error=ref(''),hint=ref('');
const rows=ref<number|null>(null),size=ref(22),method=ref<Method>('vote'),palette=ref<string[]>([]),locks=ref<boolean[]>([]),picking=ref(-1);
const grid=ref<Grid>({stepX:1,stepY:1,offsetX:0,offsetY:0}),trim=ref(false),features=ref(true),compare=ref(false),showGrid=ref(false);
const name=ref(''),sourceCanvas=ref<HTMLCanvasElement>();
let worker:Worker|undefined,id=0,timer:ReturnType<typeof setTimeout>|undefined,paletteToken=0;
const rect=computed(()=>info.value?(trim.value?info.value.bounds:{x:0,y:0,w:info.value.width,h:info.value.height}):null);
const validGrid=computed(()=>[grid.value.stepX,grid.value.stepY].every(v=>Number.isInteger(v)&&v>=1&&v<=8192)&&[grid.value.offsetX,grid.value.offsetY].every(v=>Number.isInteger(v)&&Math.abs(v)<=8192));
const extent=computed(()=>rect.value&&validGrid.value?gridExtent(rect.value,grid.value):null);
const delta=computed(()=>minimumDistance(palette.value));
const canApply=computed(()=>!!result.value&&!error.value&&!props.disabled);
function close(){clearTimeout(timer);worker?.terminate();worker=undefined;++id;++paletteToken;}
watch(()=>props.file,file=>{
 close();info.value=null;result.value=null;error.value='';hint.value='';picking.value=-1;compare.value=false;showGrid.value=false;features.value=true;
 name.value=file.name.replace(/\.[^.]*$/,'').slice(0,80);
 const w=new Worker(new URL('./hd.worker.ts',import.meta.url),{type:'module'});worker=w;
 w.onerror=e=>{if(worker===w){result.value=null;error.value=e.message||'高清处理线程失败，请重新选择图片';}};
 w.onmessage=({data})=>{
  if(worker!==w)return;
  if(data.kind==='ready'){
   const h:Ready=data.info;grid.value={...h.grid};palette.value=h.palette.slice();locks.value=Array(6).fill(false);
   const legal=h.exact&&[h.natural.w,h.natural.h].every(n=>n>=1&&n<=64);
   method.value=legal?'grid':'vote';trim.value=!legal;size.value=legal?h.natural.w:22;rows.value=legal&&h.natural.h!==h.natural.w?h.natural.h:null;info.value=h;
  }else if(data.kind==='palette'){
   if(data.id===paletteToken)palette.value=data.palette;
  }else if(data.kind==='result'&&data.id===id){error.value='';result.value=data.result;}
  else if(data.kind==='error'&&(data.id===undefined||data.id===id)){error.value=data.message;result.value=null;}
 };
 w.postMessage({kind:'open',file});
},{immediate:true});
watch([info,size,rows,method,grid,trim,features,palette,compare],()=>{
 const ticket=++id;clearTimeout(timer);result.value=null;error.value='';if(!info.value)return;
 if(![size.value,rows.value??size.value].every(n=>Number.isInteger(n)&&n>=1&&n<=64)){error.value='画布边长须为 1～64 的整数';return;}
 if(!validGrid.value){error.value='色块宽高须为 1～8192 的整数，偏移须为 ±8192 以内的整数';return;}
 const settings:Settings={size:size.value,height:rows.value??size.value,method:method.value,grid:{...grid.value},trim:trim.value,features:features.value,palette:palette.value.slice(),compare:compare.value};
 timer=setTimeout(()=>worker?.postMessage({kind:'render',id:ticket,settings}),35);
},{deep:true,flush:'sync'});
function extract(){worker?.postMessage({kind:'extract',id:++paletteToken,locks:palette.value.map((c,i)=>locks.value[i]?c:null)});}
function replace(i:number,c:string){if(!/^#[0-9a-f]{6}$/i.test(c))return;++paletteToken;palette.value[i]=c.toLowerCase();locks.value[i]=true;}
function pick(e:MouseEvent){const c=sourceCanvas.value,h=info.value,i=picking.value;if(i<0||!c||!h)return;
 const r=c.getBoundingClientRect(),x=Math.floor((e.clientX-r.left)*h.width/r.width),y=Math.floor((e.clientY-r.top)*h.height/r.height);
 if(x<0||y<0||x>=h.width||y>=h.height)return;
 const offset=4*(y*h.width+x);if(!h.rgba[offset+3]){hint.value='此处完全透明，请点击动物色块。';return;}
 replace(i,hex(rgbAt(h.rgba,offset)));picking.value=-1;hint.value='已读取原图颜色并锁定该色槽。';
}
watchEffect(()=>{const h=info.value,c=sourceCanvas.value;if(!h||!c)return;
 c.width=h.width;c.height=h.height;const ctx=c.getContext('2d')!;ctx.imageSmoothingEnabled=false;
 const img=ctx.createImageData(c.width,c.height);img.data.set(h.rgba);ctx.putImageData(img,0,0);
 if(showGrid.value&&extent.value&&validGrid.value){
  const g=grid.value,b=extent.value,r=rect.value!;ctx.save();ctx.beginPath();ctx.rect(r.x,r.y,r.w,r.h);ctx.clip();
  ctx.lineWidth=Math.max(1,h.width/650);ctx.strokeStyle='rgba(20,105,86,.65)';ctx.beginPath();
  for(let x=b.x;x<=r.x+r.w;x+=g.stepX){ctx.moveTo(x,r.y);ctx.lineTo(x,r.y+r.h);}
  for(let y=b.y;y<=r.y+r.h;y+=g.stepY){ctx.moveTo(r.x,y);ctx.lineTo(r.x+r.w,y);}ctx.stroke();ctx.restore();
 }
},{flush:'post'});
function apply(action:'create'|'apply'){
 const b=result.value?.board;if(!b||!canApply.value||(action==='apply'&&!props.current))return;
 const payload={name:name.value.trim()||'高清像素关卡',sourceName:props.file.name,size:b.size,height:b.height??b.size,count:b.count,cells:b.cells.slice(),palette:b.palette.slice(),targetPixels:{min:b.count,max:b.count}};
 if(action==='create')emit('create',payload);else emit('apply',payload);
}
onBeforeUnmount(close);
</script>
<template><section class="hd">
 <p v-if="error" role="alert" class="notice error">{{error}}</p><p v-if="!info&&!error" role="status">正在分析原图颜色与网格…</p>
 <template v-if="info">
  <div class="hd-head"><h3>高清像素画还原</h3><span>{{info.width}} × {{info.height}} 原图</span></div>
  <p class="hd-diagnosis">{{info.exact?'检测到规则重复色块':info.estimated?'检测到候选网格，源图含不规则颜色或边界':'未检测到可靠的规则网格'}} · {{info.exact?'可用逐像素重建检验网格。':'使用高保真降采样，细节以预览为准。'}}</p>
  <div class="hd-pair">
   <figure><figcaption>原始图片</figcaption><div class="hd-stage"><canvas ref="sourceCanvas" role="img" aria-label="高清原图取色与网格" :class="{eyedrop:picking>=0}" @click="pick"/></div></figure>
   <figure><figcaption>草稿预览 · {{size}} × {{size}}</figcaption><div class="hd-stage"><HdBoard v-if="result" :board="result.board" label="高清还原结果" :zoom="9"/><span v-else>计算中…</span></div></figure>
  </div>
  <div class="hd-controls"><label>采样方式<select v-model="method" aria-label="高清采样方式"><option value="vote">色块多数投票</option><option value="nearest">最近邻采样</option><option value="grid">原始像素网格还原</option></select></label>
   <label>输出高度<input type="number" min="1" max="64" :value="rows??size" aria-label="高清输出高度" @change="rows=Number(($event.target as HTMLInputElement).value)"></label><label>目标宽度<input v-model.number="size" type="number" min="1" max="64" aria-label="高清目标边长"></label><div class="hd-presets"><button v-for="n in [22,26,28,32]" :key="n" class="button" :aria-pressed="size===n" @click="rows=null;size=n">{{n}}×{{n}}</button></div>
   <label><input v-model="trim" type="checkbox">裁剪透明边距（α &lt; 8）</label><label><input v-model="features" type="checkbox">投票时优先保留小色块</label><label><input v-model="compare" type="checkbox">对比算法与尺寸</label>
  </div>
  <details class="hd-grid"><summary>网格定位 · {{extent?.w??'—'}} × {{extent?.h??'—'}} 个候选格</summary>
   <div class="hd-controls"><label><input v-model="showGrid" type="checkbox">显示网格</label>
    <label v-for="(label,k) in {stepX:'色块宽',stepY:'色块高',offsetX:'水平偏移',offsetY:'垂直偏移'}" :key="k">{{label}}<input type="number" v-model.number="grid[k]" :aria-label="label" :min="k.startsWith('step')?1:-8192" max="8192"></label>
    <button class="button" @click="grid={...info.grid};showGrid=true">恢复自动定位</button>
   </div><p>偏移以原图左上角为原点，单位为源像素；修改网格后选“原始像素网格还原”查看结果。</p></details>
  <p v-if="result" class="hd-stats">有效像素 {{result.board.count}} · 调色板最小 ΔE00 {{delta?.toFixed(2)}} <span v-if="delta!==null&&delta<20"> · 色差低于 20</span><strong v-if="result.verified"> · 逐像素重建通过</strong></p>
  <div><h4>原图主要颜色</h4><div class="hd-source-colors"><span v-if="!info.sourcePalette.length">无可见颜色</span><span v-for="(c,i) in info.sourcePalette" :key="i"><i :style="{background:c}"/>{{c}}</span></div></div>
  <div><h4>输出调色板</h4><div class="hd-colors"><div v-for="(c,i) in palette" :key="i">
   <input type="color" :value="c" :aria-label="'替换高清颜色 '+(i+1)" @input="replace(i,($event.target as HTMLInputElement).value)"><code>{{c}}</code>
   <label><input v-model="locks[i]" type="checkbox" :aria-label="'锁定色槽 '+(i+1)" @change="paletteToken++">锁定</label>
   <button class="button" :aria-pressed="picking===i" :aria-label="'从原图吸取颜色 '+(i+1)" @click="picking=picking===i?-1:i;hint=''">吸色</button></div></div>
   <p v-if="picking>=0||hint" role="status">{{picking>=0?'请点击原图，为色槽 '+(picking+1)+' 取色。':''}} {{hint}}</p>
   <button class="button" @click="extract">重新提取未锁定颜色</button><small> 改色或吸色会锁定该槽，并按当前六色重新归类。</small></div>
  <template v-if="compare&&result"><h4>同尺寸算法对照</h4><div class="hd-comparisons"><figure v-for="tile in result.methods" :key="tile.name"><HdBoard :board="tile.board" :label="tile.name+'对照'" :zoom="4"/><figcaption>{{tile.name}} · {{tile.board.count}} 格</figcaption></figure></div>
  <h4>当前采样方式的尺寸对照</h4><div class="hd-comparisons"><figure v-for="b in result.sizes" :key="b.size"><HdBoard :board="b" :label="b.size+'尺寸对照'" :zoom="4"/><figcaption>{{b.size}} × {{b.height??b.size}} · {{b.count}} 格</figcaption></figure></div></template>
  <label>新草稿名称 <input v-model="name" maxlength="80" aria-label="高清草稿名称"></label>
  <div class="image-apply-buttons"><button class="button primary" :disabled="!canApply" @click="apply('create')">创建新关卡草稿</button><button class="button" :disabled="!canApply||!current" @click="apply('apply')">应用至当前草稿</button></div>
 </template>
</section></template>
<style scoped>
.hd{display:grid;gap:12px;color:#244535}.hd p,.hd h3,.hd h4,.hd figure{margin:0}.hd-head,.hd-controls,.hd-source-colors,.hd-presets,.hd-comparisons{display:flex;align-items:center;flex-wrap:wrap;gap:10px}.hd-head{justify-content:space-between}.hd-head span,.hd small,.hd-grid p{color:#597060;font-size:12px}.hd-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.hd-stage{height:240px;display:grid;place-items:center;border:1px solid #cfdbcd;border-radius:8px;background:repeating-conic-gradient(#e6eadf 0 25%,#f7f8f1 0 50%) 0 0/16px 16px;overflow:hidden}.hd-stage canvas{display:block;max-width:100%;max-height:236px;object-fit:contain;image-rendering:pixelated}.eyedrop{cursor:crosshair}.hd figure figcaption{font-size:12px;margin:3px 0 6px}.hd-controls{background:#f2f5ef;border-radius:7px;padding:10px}.hd-controls input[type=number]{width:64px}.hd-controls label{font-size:13px}.hd-controls select{display:block}.hd-grid summary{cursor:pointer}.hd-colors{display:grid;grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:6px;margin:7px 0}.hd-colors>div{border:1px solid #cdd6cb;border-radius:6px;padding:6px;display:grid;gap:3px}.hd-colors input[type=color]{width:100%;height:23px}.hd-colors label,.hd-colors code,.hd-source-colors span{font-size:12px}.hd-source-colors i{display:inline-block;width:12px;height:12px;margin-right:4px;border:1px solid #0002}.hd-comparisons figure{text-align:center;min-width:100px}.hd button[aria-pressed=true]{outline:2px solid #497354}
</style>
