<script setup lang="ts">
import {computed,ref,watch} from 'vue';
import type {Level} from '../../packages/level-format/index.js';
import {pixelStats} from '../../packages/editor-model/index.js';
import {bondPairs,defaultMilestones,type RulePatch} from './rule-edit.mjs';
import {createRules} from '../../packages/core/index.js';
const props=defineProps<{level:Level;disabled:boolean}>();
const emit=defineEmits<{change:[RulePatch]}>();
const values=ref<number[]>([]),index=ref(0),seed=ref(0);
watch(()=>props.level, l=>{values.value=l.rules.bondMilestones.map(x=>Number((x*100).toPrecision(14)));index.value=l.rules.legacyLevelIndex;seed.value=l.generation.seed;},{immediate:true});
const stats=computed(()=>pixelStats(props.level));
const count=computed(()=>bondPairs(props.level.queue).filter(x=>x.valid).length/2);
const openColors=computed(()=>{const l=props.level,r=createRules({size:l.board.width,levelIndex:l.rules.legacyLevelIndex,seed:l.generation.seed,bondMilestones:l.rules.bondMilestones});return new Set(l.queue.flatMap((col,c)=>col.length&&r.topPairColumns({q:l.queue,ss:[]},c,5)?[col[0].c]:[])).size;});
function preset(a:number[]){values.value=[...a];emit('change',{percentages:a});}
</script>
<template><section class="panel rule-panel"><h2>关卡规则与难度参数</h2><p>有效像素 {{stats.total}} · 捕捉球 {{stats.balls}} · 平均容量 {{stats.balls?(stats.capacity.reduce((a,b)=>a+b,0)/stats.balls).toFixed(2):'0'}} · 开局可选颜色 {{openColors}} · 静态绑定 {{count}} 对</p><p>六色像素：{{stats.colors.join(' / ')}} · 固定五槽、四列、三排可见、六色</p><fieldset :disabled="disabled"><legend>动态绑定（当前 {{level.rules.bondMilestones.length}} 次触发配置）</legend><button :disabled="level.rules.legacyLevelIndex<3" @click="preset(defaultMilestones(level.rules.legacyLevelIndex).map(x=>x*100))">启用动态绑定</button> <button @click="preset([])">关闭</button> <button @click="preset([25,50])">两次触发</button> <button @click="preset([25,50,70])">三次触发</button> <button @click="preset(defaultMilestones(level.rules.legacyLevelIndex).map(x=>x*100))">恢复默认</button><p>自定义触发阈值（修改后点击应用）</p><div v-for="(v,i) in values" :key="i"><label>阈值 {{i+1}} <input :aria-label="`动态绑定阈值 ${i+1}`" v-model.number="values[i]" type="number" min="0.01" max="99.99" step="any"/> %</label> 预计累计消除 {{Math.ceil(stats.total*Number(v)/100)}} 像素 <button @click="values.splice(i,1)">删除</button></div><button :disabled="values.length>=3" @click="values.push(values.length?Math.min(99,(Number(values[values.length-1])+100)/2):25)">添加阈值</button> <button @click="emit('change',{percentages:[...values]})">应用阈值</button><p>达到阈值仅表示引擎尝试激活绑定，并不保证成功。阈值必须严格递增且介于0%和100%之间。</p><details><summary>高级参数</summary><label>legacyLevelIndex <input v-model.number="index" type="number" min="0" max="9999"/></label><p>影响历史规则分支；前三关规则不支持动态绑定，首关球容量上限为8。</p><label>生成种子 <input v-model.number="seed" type="number" min="0" max="4294967295"/></label><p>影响自动生成及动态绑定选择；改变后需重新验证，不自动覆盖队列。</p><button @click="emit('change',{legacyLevelIndex:index,seed})">应用高级参数</button></details></fieldset></section></template>
