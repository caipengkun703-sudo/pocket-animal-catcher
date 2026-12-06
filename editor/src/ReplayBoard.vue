<script setup lang="ts">
import {onMounted,ref,watch} from 'vue';
const props=defineProps<{cells:number[];size:number;palette:string[];remaining:number}>();
const canvas=ref<HTMLCanvasElement|null>(null);
function draw(){const el=canvas.value;if(!el)return;const unit=12;el.width=props.size*unit;el.height=props.cells.length/props.size*unit;const ctx=el.getContext('2d');if(!ctx)return;ctx.imageSmoothingEnabled=false;props.cells.forEach((c,i)=>{const x=i%props.size,y=Math.floor(i/props.size);ctx.fillStyle=c<0?((x+y)%2?'#e3ebe6':'#f4f7f4'):props.palette[c];ctx.fillRect(x*unit,y*unit,unit,unit);});}
onMounted(draw);watch(()=>[props.cells,props.size,props.palette],draw);
</script>
<template><canvas ref="canvas" class="replay-board" role="img" :aria-label="`回放像素画布，剩余 ${remaining} 像素`" /></template>
<style scoped>.replay-board{width:min(100%,420px);height:auto;image-rendering:pixelated;border:1px solid #c4d4c9;border-radius:12px;display:block;margin:auto}</style>
