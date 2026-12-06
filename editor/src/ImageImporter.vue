<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,ref,shallowRef,watch} from 'vue';
import NativePixels from './NativePixels.vue';
import {decodeNativePng,type NativeRaster} from './native-png';
import {inspectRaster} from './native-pixels';
import HdImporter from './HdImporter.vue';
import {ordinaryMask,ordinarySample} from './ordinary-sampling';
import {recolorResult,type ImageConversionOptions,type ImageConversionResult,type BackgroundMode} from './image-conversion';
import {boundedTarget,centerCrop,containRect,cropControls,dragCrop,fullCrop,imagePlan,imagePoint,targetRange,zoomCrop,type Crop,type Point} from './image-geometry';
import {decodeSafely,MAX_DECODE_EDGE,MAX_UPLOAD_BYTES,parseImageHeader} from './safe-image';
import type {ImageApplication} from './image-workflow';
const props=defineProps<{size:number;rows?:number;targetMin:number;targetMax:number;disabled:boolean;palette:string[];canApplyCurrent:boolean;recommendedOrder:number}>();
const emit=defineEmits<{create:[result:ImageApplication];apply:[result:ImageApplication];close:[]}>();
const fileInput=ref<HTMLInputElement|null>(null),sourceCanvas=ref<HTMLCanvasElement|null>(null),previewCanvas=ref<HTMLCanvasElement|null>(null);
const image=ref<ImageBitmap|null>(null),sourceName=ref(''),draftName=ref(''),error=ref(''),mode=ref<BackgroundMode>('corners'),tolerance=ref(44),crop=ref<Crop>(fullCrop());
const loading=ref(false),converting=ref(false),busy=computed(()=>loading.value||converting.value);
const size=ref(props.size),customSize=ref(props.size),fit=ref<'contain'|'cover'>('contain'),alphaThreshold=ref(80),removeBackground=ref(true),backgroundColor=ref('#ffffff'),pickingBackground=ref(false);
const customRows=ref<number|null>(props.rows&&props.rows!==props.size?props.rows:null),rows=computed(()=>customRows.value??size.value);
const initialTarget=boundedTarget(props.targetMin,props.targetMax,props.size,rows.value),targetMin=ref(initialTarget.min),targetMax=ref(initialTarget.max);
const paletteMode=ref<'extract'|'existing'>('extract'),manualPalette=ref<string[]|null>(null),base=ref<ImageConversionResult|null>(null),preview=ref<ImageConversionResult|null>(null);
const counts=computed(()=>preview.value?Array.from({length:6},(_,i)=>preview.value!.cells.filter(v=>v===i).length):Array(6).fill(0));
const imageInfo=ref({width:0,height:0,sampled:false}),isDragging=ref(false),lastCrop=ref<Crop|null>(null),drawingCrop=ref(false);
const controls=computed(()=>cropControls(crop.value));
const zoom=computed({get:()=>Number(controls.value.zoom.toFixed(2)),set:(v:number)=>crop.value=zoomCrop(crop.value,Number(v))});
const centerX=computed({get:()=>Number(controls.value.centerX.toFixed(2)),set:(v:number)=>crop.value=centerCrop(crop.value,'x',Number(v))});
const centerY=computed({get:()=>Number(controls.value.centerY.toFixed(2)),set:(v:number)=>crop.value=centerCrop(crop.value,'y',Number(v))});
const rangeError=computed(()=>{try{targetRange(Number(targetMin.value),Number(targetMax.value),Number(size.value),rows.value);return '';}catch(e){return (e as Error).message;}});
const plan=computed(()=>image.value?imagePlan(crop.value,image.value.width,image.value.height,size.value,fit.value,rows.value):null);
const cropLabel=computed(()=>{const r=plan.value?.source;return r?`X ${r.x.toFixed(2)} · Y ${r.y.toFixed(2)} · ${r.w.toFixed(2)} × ${r.h.toFixed(2)} 像素`:'';});
const canApply=computed(()=>!!preview.value&&!props.disabled&&!busy.value&&!drawingCrop.value&&!error.value&&!rangeError.value);
let dragStart:Point|null=null,dragBefore:Crop|null=null,pointerId:number|null=null,uploadSerial=0,frame:number|null=null;
let processed:HTMLCanvasElement|null=null,processedKey='';
function choose(){fileInput.value?.click();}
async function uploaded(e:Event){const input=e.target as HTMLInputElement,f=input.files?.[0];input.value='';if(f)await loadFile(f);}
function dragOver(e:DragEvent){e.preventDefault();if(!props.disabled&&!loading.value)isDragging.value=true;}
function dragLeave(e:DragEvent){e.preventDefault();isDragging.value=false;}
async function drop(e:DragEvent){e.preventDefault();isDragging.value=false;if(props.disabled)return;const f=e.dataTransfer?.files?.[0];if(f)await loadFile(f);}
type ImportMode='native'|'ordinary'|'hd';
const hdFile=shallowRef<File|null>(null);
const activeMode=ref<ImportMode>('native'),preference=ref<ImportMode|null>(null);
const nativeSource=shallowRef<NativeRaster|null>(null),currentFile=shallowRef<File|null>(null),detection=ref('');
async function selectMode(value:ImportMode) {
 preference.value=value;activeMode.value=value;
 if(currentFile.value)await loadFile(currentFile.value);
}
async function loadFile(f:File){
 currentFile.value=f;hdFile.value=null;nativeSource.value=null;detection.value='';sourceName.value=f.name;
 const serial=++uploadSerial;cancelFrame();error.value='';loading.value=true;image.value?.close();image.value=null;base.value=preview.value=null;processed=null;processedKey='';
 try{
  if(f.size>MAX_UPLOAD_BYTES)throw Error('图片不得超过 10 MB');
  const header=parseImageHeader(new Uint8Array(await f.slice(0,256*1024).arrayBuffer()),f.size);
  if(serial!==uploadSerial)return;
  activeMode.value=preference.value??(header.format==='png'?(Math.max(header.width,header.height)<=64?'native':'hd'):'ordinary');
  if(activeMode.value==='hd'){hdFile.value=f;return;}
  if(header.format==='png'&&header.width*header.height<=1048576){
   const raw=await decodeNativePng(new Uint8Array(await f.arrayBuffer())).catch(ex=>{
    if(activeMode.value==='native')throw ex;
    return null;
   });
   if(serial!==uploadSerial)return;
   if(raw){
    const info=inspectRaster(raw);
    nativeSource.value=raw;
    detection.value=info.problems.length?info.problems.join(' '):'符合原生像素条件，推荐无损导入。';
    if(activeMode.value==='ordinary'&&info.problems.length)
     detection.value+=` 原图 ${raw.width} × ${raw.height}，不透明 ${info.opaque}，透明 ${info.transparent}，半透明 ${info.semi}，可见颜色 ${info.colors} 种。`;
   }
  }
  if(activeMode.value==='native'){
   if(!nativeSource.value)throw Error(header.format==='png'?`原图 ${header.width} × ${header.height}，超出原生检测上限，请使用普通图片转换。`:'无损导入仅接受静态 PNG，请切换普通图片转换。');
   return;
  }
  const decoded=await decodeSafely(f);if(serial!==uploadSerial){decoded.bitmap.close();return;}
  image.value=decoded.bitmap;imageInfo.value={width:decoded.originalWidth,height:decoded.originalHeight,sampled:decoded.sampled};
  sourceName.value=f.name;draftName.value=f.name.replace(/\.[^.]+$/,'').slice(0,80)||'图片关卡';manualPalette.value=null;lastCrop.value=null;crop.value=fullCrop();
  await nextTick();drawSource();convertNow();
 }catch(ex){if(serial===uploadSerial)error.value=(ex as Error).message;}
 finally{if(serial===uploadSerial)loading.value=false;}
}
function options():ImageConversionOptions{return {background:removeBackground.value?mode.value:'alpha',tolerance:Number(tolerance.value),alphaThreshold:Number(alphaThreshold.value),backgroundColor:backgroundColor.value,paletteMode:paletteMode.value,existingPalette:props.palette.slice()};}
function drawSource(){
 const img=image.value,c=sourceCanvas.value;if(!img||!c)return;const ctx=c.getContext('2d');if(!ctx)return;c.width=c.height=400;
 const r=containRect(img.width,img.height,400);ctx.clearRect(0,0,400,400);ctx.drawImage(img,r.x,r.y,r.w,r.h);
 const selected=crop.value;ctx.save();ctx.strokeStyle='#ffffff';ctx.lineWidth=3;ctx.setLineDash([7,5]);ctx.strokeRect(r.x+selected.x*r.w,r.y+selected.y*r.h,selected.w*r.w,selected.h*r.h);
 if(fit.value==='cover'&&plan.value){const p=plan.value.source;ctx.strokeStyle='#ffb12b';ctx.lineWidth=2;ctx.setLineDash([3,3]);ctx.strokeRect(r.x+p.x/img.width*r.w,r.y+p.y/img.height*r.h,p.w/img.width*r.w,p.h/img.height*r.h);}
 ctx.restore();
}
function pointer(e:PointerEvent,clamp=false){const rect=sourceCanvas.value?.getBoundingClientRect(),img=image.value;return rect&&img?imagePoint(e.clientX,e.clientY,rect,img.width,img.height,clamp):null;}
function sampleBackground(e:PointerEvent){
 const img=image.value,p=pointer(e);if(!img||!p)return;const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d',{willReadFrequently:true});if(!ctx)return;
 ctx.drawImage(img,Math.min(img.width-1,Math.floor(p.x*img.width)),Math.min(img.height-1,Math.floor(p.y*img.height)),1,1,0,0,1,1);
 const d=ctx.getImageData(0,0,1,1).data;if(!d[3]){error.value='取样位置完全透明，请选择不透明背景，或使用仅透明模式。';pickingBackground.value=false;return;}
 backgroundColor.value='#'+[d[0],d[1],d[2]].map(v=>v.toString(16).padStart(2,'0')).join('');mode.value='sample';removeBackground.value=true;pickingBackground.value=false;
}
function down(e:PointerEvent){if(!image.value||props.disabled||loading.value||e.button!==0)return;if(pickingBackground.value){sampleBackground(e);return;}const p=pointer(e);if(!p)return;e.preventDefault();dragStart=p;dragBefore={...crop.value};pointerId=e.pointerId;drawingCrop.value=true;sourceCanvas.value?.setPointerCapture(e.pointerId);}
function move(e:PointerEvent){if(!dragStart||e.pointerId!==pointerId||!image.value)return;const p=pointer(e,true);if(!p)return;const c=dragCrop(dragStart,p,image.value.width,image.value.height);if(c)crop.value=c;}
function release(){const id=pointerId;pointerId=null;dragStart=null;drawingCrop.value=false;if(id!==null&&sourceCanvas.value?.hasPointerCapture(id))sourceCanvas.value.releasePointerCapture(id);}
function up(e:PointerEvent){if(!dragStart||e.pointerId!==pointerId)return;move(e);lastCrop.value=dragBefore;dragBefore=null;release();convertNow();}
function cancelCrop(){if(dragStart){const previous=dragBefore;dragBefore=null;release();if(previous)crop.value=previous;}else if(lastCrop.value){crop.value={...lastCrop.value};lastCrop.value=null;}}
function resetCrop(){if(dragStart)release();dragBefore=null;lastCrop.value={...crop.value};crop.value=fullCrop();}
function cancelFrame(){if(frame!==null)cancelAnimationFrame(frame);frame=null;converting.value=false;}
function scheduleConvert(){if(!image.value)return;cancelFrame();converting.value=true;frame=requestAnimationFrame(()=>{frame=null;convertNow();});}
function convertNow(){
 cancelFrame();const img=image.value;if(!img||!previewCanvas.value)return;converting.value=true;error.value='';
 try{
  const n=Number(size.value);if(![n,rows.value].every(v=>Number.isInteger(v)&&v>=1&&v<=64))throw Error('画布尺寸必须为 1～64 的整数');
  const opts=options(),key=JSON.stringify([opts.background,opts.tolerance,opts.alphaThreshold,opts.backgroundColor]);let warnings:string[]=[];
  if(!processed||processedKey!==key){
   processed=document.createElement('canvas');processed.width=img.width;processed.height=img.height;
   const ctx=processed.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('浏览器不支持 Canvas');ctx.drawImage(img,0,0);
   warnings=ordinaryMask(ctx,img.width,img.height,opts);processedKey=key;processed.dataset.warnings=JSON.stringify(warnings);
  }else warnings=JSON.parse(processed.dataset.warnings??'[]');
  const sample=document.createElement('canvas');sample.width=n;sample.height=rows.value;const ctx=sample.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('浏览器不支持 Canvas');
  const result=ordinarySample(ctx,processed,n,imagePlan(crop.value,img.width,img.height,n,fit.value,rows.value),opts,rows.value);base.value={...result,warnings};preview.value=recolorResult(base.value,manualPalette.value);drawPreview();
 }catch(e){error.value=(e as Error).message;preview.value=base.value=null;processed=null;processedKey='';}finally{converting.value=false;}
}
function drawPreview(){const c=previewCanvas.value,result=preview.value;if(!c||!result)return;c.width=Number(size.value);c.height=rows.value;const ctx=c.getContext('2d');if(!ctx)return;const out=ctx.createImageData(c.width,c.height);for(let i=0;i<result.cells.length;i++){const k=result.cells[i];if(k<0)continue;const hex=result.palette[k];out.data.set([parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16),255],i*4);}ctx.putImageData(out,0,0);}
function colorEdit(index:number,value:string){if(!base.value||!/^#[0-9a-f]{6}$/i.test(value))return;manualPalette.value=(manualPalette.value??base.value.palette).slice();manualPalette.value[index]=value.toLowerCase();preview.value=recolorResult(base.value,manualPalette.value);drawPreview();}
function restorePalette(){manualPalette.value=null;paletteMode.value='extract';convertNow();}
function apply(action:'create'|'apply'){
 convertNow();if(!canApply.value||!preview.value)return;if(action==='apply'&&!props.canApplyCurrent)return;
 const result:ImageApplication={...preview.value,cells:preview.value.cells.slice(),palette:preview.value.palette.slice(),size:Number(size.value),height:rows.value,name:draftName.value.trim()||'图片关卡',sourceName:sourceName.value,targetPixels:targetRange(Number(targetMin.value),Number(targetMax.value),Number(size.value),rows.value)};
 if(action==='create')emit('create',result);else emit('apply',result);
}
watch([crop,fit],()=>{manualPalette.value=null;drawSource();scheduleConvert();},{deep:true,flush:'sync'});
watch([mode,tolerance,paletteMode,alphaThreshold,removeBackground,backgroundColor,size,rows,()=>props.palette],()=>{manualPalette.value=null;scheduleConvert();},{deep:true,flush:'sync'});
watch(size,n=>{if(Number.isInteger(n)&&n>=1&&n<=64){customSize.value=n;const t=boundedTarget(targetMin.value,targetMax.value,n,rows.value);targetMin.value=t.min;targetMax.value=t.max;}},{flush:'sync'});
onBeforeUnmount(()=>{uploadSerial++;cancelFrame();image.value?.close();});
</script>
<template>
 <section class="image-importer" @keydown.esc.prevent="cancelCrop">
  <div class="import-heading"><div><h2>图片转动物像素</h2><p>{{activeMode==='native'?'上传静态 PNG 检查原始尺寸、透明度和颜色。':activeMode==='hd'?'识别原图色块，比较不同的还原方式。':'在原图上拖动选择矩形范围，调整背景和六色转换。'}}</p></div><button class="button" @click="emit('close')">取消转换并返回</button></div>
  <div class="image-apply-buttons" aria-label="图片导入方式">
   <button class="button" :class="{primary:activeMode==='hd'}" :aria-pressed="activeMode==='hd'" @click="selectMode('hd')">高清像素画还原</button>
   <button class="button" :class="{primary:activeMode==='native'}" :aria-pressed="activeMode==='native'" @click="selectMode('native')">原生像素画无损导入</button>
   <button class="button" :class="{primary:activeMode==='ordinary'}" :aria-pressed="activeMode==='ordinary'" @click="selectMode('ordinary')">普通图片转换</button>
  </div>
  <div class="import-actions" :class="{'drag-over':isDragging}" @dragenter="dragOver" @dragover="dragOver" @dragleave="dragLeave" @drop="drop">
   <input ref="fileInput" class="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" aria-label="选择动物图片" @change="uploaded" />
   <button class="button primary" :disabled="disabled||loading" @click="choose">{{currentFile?'更换图片':'上传动物图片'}}</button><span>{{sourceName||'PNG、JPEG、静态 WebP · 最大 10 MB · 支持拖入'}}</span>
  </div>
  <p v-if="loading" role="status">正在读取并解码图片…</p>
  <p v-if="detection&&(activeMode==='ordinary'||detection.startsWith('符合'))" class="import-hint">{{detection}}</p>
  <p v-if="error" class="notice error" role="alert">{{error}}</p>
  <HdImporter v-if="activeMode==='hd'&&hdFile" :file="hdFile" :disabled="disabled" :current="canApplyCurrent" @create="emit('create',$event)" @apply="emit('apply',$event)"/>
  <NativePixels v-if="activeMode==='native'&&nativeSource" :source="nativeSource" :filename="sourceName" :fallback="palette" :disabled="disabled||busy" :can-apply-current="canApplyCurrent" @create="emit('create',$event)" @apply="emit('apply',$event)"/>
  <template v-if="activeMode==='ordinary'">
  <div v-if="image" class="import-grid">
   <div class="import-image"><h3>原图与裁剪范围</h3><canvas ref="sourceCanvas" aria-label="原图与裁剪范围" role="img" tabindex="0" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="cancelCrop" @lostpointercapture="drawingCrop&&cancelCrop()" /><p>{{imageInfo.width}} × {{imageInfo.height}}{{imageInfo.sampled?` · 已降采样至长边 ${MAX_DECODE_EDGE}`:''}}</p><p>白框：选区。{{fit==='cover'?'金框：填充模式最终取样范围。':'完整保留选区比例，空余区域透明。'}}</p><p class="crop-readout">实际取样：{{cropLabel}}</p><div class="crop-actions"><button class="button" :disabled="!lastCrop&&!drawingCrop" @click="cancelCrop">取消上次裁剪</button><button class="button" @click="resetCrop">恢复原始范围</button></div></div>
   <div class="import-image"><h3>{{size}} × {{rows}} 六色像素预览</h3><canvas ref="previewCanvas" class="import-preview" :style="{aspectRatio:size+'/'+rows,height:'auto'}" aria-label="六色转换预览" role="img" /><p v-if="preview" class="image-count">{{preview.count}} 有效像素 / {{size*rows}} 格</p><p v-if="preview"><strong :class="preview.count>=targetMin&&preview.count<=targetMax?'import-ok':'import-warn'">{{preview.count>=targetMin&&preview.count<=targetMax?'符合目标范围':'尚不符合目标，请调整取样范围或背景参数'}}</strong></p><p v-if="preview?.count===0" class="import-warn">空白结果可预览或存为草稿；无法导出为合法可玩关卡。</p></div>
  </div>
  <div v-if="image" class="import-settings">
   <label>目标画布尺寸<select v-model.number="size" @change="customRows=null" aria-label="图片目标画布尺寸"><option v-for="n in [22,26,28,32]" :key="n" :value="n">{{n}} × {{n}}</option><option v-if="![22,26,28,32].includes(customSize)" :value="customSize">自定义 {{customSize}} × {{customSize}}</option></select></label>
   <label>输出高度<input type="number" min="1" max="64" :value="rows" @change="customRows=Number(($event.target as HTMLInputElement).value)" aria-label="图片输出高度"></label><label>自定义宽度（1～64）<input v-model.number="customSize" aria-label="图片自定义边长" type="number" min="1" max="64" @change="size=customSize" /></label>
   <label>目标最小像素<input v-model.number="targetMin" aria-label="图片目标最小像素" type="number" min="0" :max="size*rows" /></label><label>目标最大像素<input v-model.number="targetMax" aria-label="图片目标最大像素" type="number" min="0" :max="size*rows" /></label>
   <label>图像适配<select v-model="fit" aria-label="图像适配"><option value="contain">等比例完整保留（透明留白）</option><option value="cover">等比例裁剪填充（显示实际金框）</option></select></label>
   <label>裁剪缩放 {{zoom}}%<input v-model.number="zoom" aria-label="裁剪缩放" type="range" min="100" :max="Math.max(500,zoom)" step="0.01" /></label>
   <label>水平中心 {{centerX}}%<input v-model.number="centerX" aria-label="水平中心" type="range" min="0" max="100" step="0.01" /></label><label>垂直中心 {{centerY}}%<input v-model.number="centerY" aria-label="垂直中心" type="range" min="0" max="100" step="0.01" /></label>
   <label class="inline-check"><input v-model="removeBackground" aria-label="移除纯色背景" type="checkbox" />移除纯色背景</label>
   <label>背景处理<select v-model="mode" aria-label="背景处理" :disabled="!removeBackground"><option value="corners">自动取色（边缘连通）</option><option value="white">白色背景（边缘连通）</option><option value="sample">指定取色（边缘连通）</option><option value="alpha">仅透明度阈值</option><option value="none">保留不透明背景</option></select></label>
   <label>背景取色<input v-model="backgroundColor" aria-label="背景颜色" type="color" @input="mode='sample';removeBackground=true" /><button class="button" @click="pickingBackground=!pickingBackground">{{pickingBackground?'取消取色':'吸管取样'}}</button></label>
   <label>背景容差 {{tolerance}}<input v-model.number="tolerance" aria-label="背景容差" type="range" min="0" max="150" step="1" /></label>
   <label>透明度阈值 {{alphaThreshold}}<input v-model.number="alphaThreshold" aria-label="透明度阈值" type="range" min="0" max="255" /></label>
   <label>六色量化<select v-model="paletteMode" aria-label="六色量化"><option value="extract">自动提取六色</option><option value="existing">使用当前关卡调色板</option></select></label>
  </div>
  <p v-if="image&&removeBackground&&['white','sample','corners'].includes(mode)" class="import-hint">仅移除与原图边缘连通的近似背景色。与背景同色且相连的主体仍可能被误删；纹理、渐变等复杂背景不能可靠自动移除，请检查预览，必要时关闭移除后用画笔修整。</p>
  <p v-if="pickingBackground" role="status">请点击原图中的不透明背景取色。</p>
  <p v-for="warning in preview?.warnings??[]" :key="warning" class="notice warning" role="status">{{warning}}</p>
  <div v-if="preview" class="import-palette-block"><div class="import-palette-heading"><h3>{{manualPalette?'手动替换颜色':paletteMode==='extract'?'自动提取调色板':'当前关卡调色板'}}</h3><button class="button" @click="restorePalette">恢复自动提取调色板</button></div><p>手动替换只改变颜色，不重新分配像素索引。切换量化模式或转换参数后重置手动替换。</p><div class="import-palette"><label v-for="(hex,i) in preview.palette" :key="i" class="import-color"><input type="color" :value="hex" :aria-label="`替换转换颜色 ${i}`" :disabled="busy" @input="colorEdit(i,($event.target as HTMLInputElement).value)"/><code>{{hex}}</code><small>色 {{i}} · {{counts[i]}} 像素</small></label></div></div>
  <p v-if="rangeError&&image" class="notice error" role="alert">{{rangeError}}</p>
  <div v-if="image" class="image-apply-options"><label>新草稿名称<input v-model="draftName" aria-label="图片新草稿名称" maxlength="80" /></label><p>新草稿推荐编号 #{{recommendedOrder}}。仅调整预览不会修改任何关卡。</p></div>
  <div class="import-footer"><p>新建保留当前草稿；覆盖当前草稿需确认，可完整撤销/重做。两者都会清空旧球队列，应用后请生成并重新求解。</p><div class="image-apply-buttons"><button class="button primary" :disabled="!canApply" @click="apply('create')">创建新关卡草稿</button><button class="button" :disabled="!canApply||!canApplyCurrent" @click="apply('apply')">应用至当前草稿</button></div></div>
  <p v-if="!canApplyCurrent" class="import-hint">当前为正式关卡，只能创建独立草稿，不能覆盖正式关卡。</p>
  </template>
 </section>
</template>
