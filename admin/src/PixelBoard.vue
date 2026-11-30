<script setup lang="ts">
import { ref, watchPostEffect } from 'vue';
import type { Pixels } from './content';
const props=defineProps<{pixels:Pixels;label:string}>();
const canvas=ref<HTMLCanvasElement>();
watchPostEffect(()=>{
  const p=props.pixels, c=canvas.value; if(!p || !c) return;
  c.width=p.width;c.height=p.height;
  const ctx=c.getContext('2d');if(!ctx) return;
  ctx.imageSmoothingEnabled=false;
  p.cells.forEach((idx,i)=>{if(idx>=0 && p.palette[idx]) {ctx.fillStyle=p.palette[idx];ctx.fillRect(i%p.width,Math.floor(i/p.width),1,1);}});
});
</script>
<template><canvas ref="canvas" class="pixel-board" role="img" :aria-label="label"></canvas></template>
