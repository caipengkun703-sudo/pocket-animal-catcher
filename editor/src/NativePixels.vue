<script setup lang="ts">
import {computed, ref, watchEffect, watch} from 'vue';
import type {NativeRaster} from './native-png';
import {comparePixels, inspectRaster, nativeBoard, restorePixels} from './native-pixels';
import {minimumDistance} from './palette-distance';
import type {ImageApplication} from './image-workflow';
const props=defineProps<{source:NativeRaster;filename:string;fallback:string[];disabled:boolean;canApplyCurrent:boolean}>();
const emit=defineEmits<{create:[ImageApplication];apply:[ImageApplication]}>();
const zoom=ref(8),resize=ref(false),size=ref(props.source.width),name=ref('');
watch(()=>[props.source,props.filename],()=>{
  resize.value=false; size.value=props.source.width; name.value=props.filename.replace(/\.[^.]*$/,'').slice(0,80);
},{immediate:true});
const stats=computed(()=>inspectRaster(props.source));
const chosenSize=computed(()=>resize.value?size.value:props.source.width);
const invalidSize=computed(()=>!Number.isInteger(chosenSize.value)||chosenSize.value<1||chosenSize.value>64);
const board=computed(()=>stats.value.problems.length||invalidSize.value?null:nativeBoard(props.source,props.fallback,chosenSize.value,resize.value?chosenSize.value:props.source.height));
const restored=computed(()=>board.value?restorePixels(board.value):null);
const diff=computed(()=>restored.value?comparePixels(props.source,restored.value):null);
const distance=computed(()=>board.value?minimumDistance(board.value.palette):null);
const changedSize=computed(()=>chosenSize.value!==props.source.width||(resize.value&&chosenSize.value!==props.source.height));
const canApply=computed(()=>!!board.value&&!!diff.value&&(changedSize.value||diff.value.difference===0)&&!props.disabled);
const left=ref<HTMLCanvasElement|null>(null),right=ref<HTMLCanvasElement|null>(null);
function paint(canvas:HTMLCanvasElement|null,raster:NativeRaster|null) {
  if(!canvas||!raster)return;
  canvas.width=raster.width;canvas.height=raster.height;
  const ctx=canvas.getContext('2d');if(!ctx)return;
  ctx.imageSmoothingEnabled=false;
  const image=ctx.createImageData(raster.width,raster.height);image.data.set(raster.rgba);ctx.putImageData(image,0,0);
}
watchEffect(()=>{paint(left.value,props.source);paint(right.value,restored.value);},{flush:'post'});
const pct=(v:number)=>(100*v).toFixed(v===0||v===1?0:2)+'%';
function apply(action:'create'|'apply'){
  const b=board.value;
  if(!b||!canApply.value||(action==='apply'&&!props.canApplyCurrent))return;
  const result={size:b.size,height:b.height,cells:b.cells.slice(),palette:b.palette.slice(),count:b.count,
    name:name.value.trim()||'原生像素关卡',sourceName:props.filename,targetPixels:{min:b.count,max:b.count}};
  if(action==='create')emit('create',result);else emit('apply',result);
}
</script>
<template>
<section class="native-panel">
  <div class="native-heading"><h3>逐像素对照</h3><label>预览倍率
    <select v-model.number="zoom" aria-label="预览倍率"><option v-for="n in [1,4,8,16]" :key="n" :value="n">{{n}}×</option></select>
  </label></div>
  <p>原图 {{source.width}} × {{source.height}} · 不透明 {{stats.opaque}} · 透明 {{stats.transparent}} · 半透明 {{stats.semi}} · {{stats.colors}} 种可见颜色</p>
  <p v-for="problem in stats.problems" :key="problem" class="notice error" role="alert">{{problem}}</p>
  <template v-if="!stats.problems.length">
    <label><input type="checkbox" v-model="resize"> 手动调整输出尺寸（最近邻）</label>
    <label v-if="resize"> 新边长 <input type="number" min="1" max="64" v-model.number="size" aria-label="最近邻输出边长">　缩放会改变像素位置和数量，请核对预览。</label>
    <p v-if="invalidSize" class="notice error">边长须为 1 至 64 的整数。</p>
  </template>
  <div class="native-pair">
    <figure><figcaption>原始 PNG · {{source.width}} × {{source.height}}</figcaption>
      <div v-if="source.width<=4096&&source.height<=4096" class="pixel-window"><canvas ref="left" aria-label="原始 PNG 像素" :style="{width:source.width*zoom+'px',height:source.height*zoom+'px'}"/></div>
      <p v-else>原图边长超过预览范围，可切换普通图片转换。</p>
      <div class="swatches"><span v-for="c in stats.palette" :key="c"><i :style="{background:c}"/>{{c}}</span><span v-if="stats.colors>6">… 共 {{stats.colors}} 色</span></div>
    </figure>
    <figure v-if="board"><figcaption>草稿还原 · {{board.size}} × {{board.height}} · {{board.count}} 有效像素</figcaption>
      <div class="pixel-window"><canvas ref="right" aria-label="草稿还原像素" :style="{width:board.size*zoom+'px',height:board.height*zoom+'px'}"/></div>
      <div class="swatches"><span v-for="(c,i) in board.palette" :key="c"><i :style="{background:c}"/>{{c}} · {{board.counts[i]}}</span></div>
    </figure>
  </div>
  <template v-if="board&&diff">
    <p v-if="!changedSize&&diff.difference===0" class="import-ok">无损校验通过</p>
    <p v-else class="import-warn">最近邻缩放预览 · 按原图左上角对齐比较</p>
    <p class="native-metrics" role="status">差异 {{diff.difference}} 像素 · 像素一致率 {{pct(diff.pixelRate)}} · 可见位置一致率 {{pct(diff.visibleRate)}} · 颜色一致率 {{pct(diff.colorRate)}} · 透明区域一致率 {{pct(diff.transparentRate)}}</p>
    <p>六色调色板最小 ΔE00 {{distance?.toFixed(2)}}<strong v-if="distance!==null&&distance<20" class="import-warn"> · 低于建议值 20，已保留原色</strong></p>
    <p v-if="stats.colors<6">仅使用原图颜色。其余调色槽用备用颜色补齐，像素数量为 0。</p>
    <label>新草稿名称 <input v-model="name" maxlength="80" aria-label="图片新草稿名称"></label>
    <div class="image-apply-buttons"><button class="button primary" :disabled="!canApply" @click="apply('create')">创建新关卡草稿</button>
    <button class="button" :disabled="!canApply||!canApplyCurrent" @click="apply('apply')">应用至当前草稿</button></div>
    <p>应用后需重新生成捕捉球并求解。覆盖草稿需要确认，可撤销。</p>
  </template>
</section>
</template>
<style scoped>
.native-panel{margin-top:16px}.native-heading,.swatches{display:flex;gap:.65rem;align-items:center;flex-wrap:wrap}.native-heading{justify-content:space-between}.native-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0}.native-pair figure{margin:0;min-width:0}.native-pair figcaption{font-weight:600;margin-bottom:6px}.pixel-window{overflow:auto;border:1px solid #b9c8c3;border-radius:5px;padding:8px;max-height:360px;background:repeating-conic-gradient(#edf0ec 0 25%,#fafbf8 0 50%) 0 0/16px 16px}.pixel-window canvas{display:block;image-rendering:pixelated;max-width:none;margin:auto}.swatches{font:12px monospace;gap:5px 9px;padding-top:7px}.swatches i{display:inline-block;width:12px;height:12px;vertical-align:middle;margin-right:4px;border:1px solid #888}.native-panel input[type=number]{width:5em}.native-metrics{line-height:1.65}.native-panel .image-apply-buttons{margin-top:12px}@media(max-width:700px){.native-pair{grid-template-columns:1fr}}
</style>
