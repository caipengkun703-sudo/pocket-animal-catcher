<script setup lang="ts">
import {ref,watchEffect} from 'vue';
import type {Board} from './hd-sampling';
import {restorePixels} from './native-pixels';
const props=defineProps<{board:Board;label:string;zoom:number}>();
const canvas=ref<HTMLCanvasElement>();
watchEffect(()=>{const b=props.board,c=canvas.value;if(!c)return;c.width=b.size;c.height=b.height??b.size;
 const ctx=c.getContext('2d')!;ctx.imageSmoothingEnabled=false;
 const image=ctx.createImageData(c.width,c.height);image.data.set(restorePixels(b).rgba);ctx.putImageData(image,0,0);
},{flush:'post'});
</script>
<template><canvas ref="canvas" role="img" :aria-label="label" :style="{width:board.size*zoom+'px',height:'auto',maxWidth:'100%',imageRendering:'pixelated'}"/></template>
