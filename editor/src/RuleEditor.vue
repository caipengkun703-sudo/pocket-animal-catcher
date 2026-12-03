<script setup lang="ts">
import {VISIBLE_BOND_POLICY} from '../../packages/visible-bonds/index.mjs';
import {computed,ref,watch} from 'vue';
import type {Level} from '../../packages/visible-bonds/protocol.mjs';
import {pixelStats} from '../../packages/editor-model/index.js';
import {bondPairs,defaultMilestones,type RulePatch} from './rule-edit.mjs';
import {ruleFields,submitRuleForm,type RuleFields} from './rule-form.mjs';
import {rulesForLevel,initialQueue} from '../../packages/visible-bonds/index.mjs';
const props=defineProps<{level:Level;disabled:boolean}>();
const emit=defineEmits<{change:[RulePatch]}>();
const values=ref<number[]>([]),index=ref(0),seed=ref(0),formError=ref('');
function restore(fields:RuleFields){values.value=[...fields.values];index.value=fields.index;seed.value=fields.seed;}
watch(()=>props.level,l=>{restore(ruleFields(l));formError.value='';},{immediate:true});
const pending=computed(()=>JSON.stringify({values:values.value,index:index.value,seed:seed.value})!==JSON.stringify(ruleFields(props.level)));
const supportsDynamic=computed(()=>props.level.rules.legacyLevelIndex>=3);
const stats=computed(()=>pixelStats(props.level));
const count=computed(()=>bondPairs(props.level.queue,props.level.rules.bondPolicy??VISIBLE_BOND_POLICY).filter(x=>x.valid).length/2);
const openColors=computed(()=>{const l=props.level,r=rulesForLevel(l);const q=initialQueue(l);return new Set(q.flatMap((col,c)=>col.length&&r.topPairColumns({q,ss:[]},c,5)?[col[0].c]:[])).size;});
function apply(patch:RulePatch){const result=submitRuleForm(props.level,patch);restore(result.fields);formError.value=result.error;if(result.valid)emit('change',patch);}
function preset(a:number[]){apply({percentages:a});}
</script>
<template>
<section class="panel rule-panel">
 <h2>关卡规则与难度参数</h2>
 <p>有效像素 {{stats.total}} · 捕捉球 {{stats.balls}} · 平均容量 {{stats.balls?(stats.capacity.reduce((a,b)=>a+b,0)/stats.balls).toFixed(2):'0'}} · 开局可选颜色 {{openColors}} · 静态绑定 {{count}} 对</p>
 <p>六色像素：{{stats.colors.join(' / ')}} · 固定五槽、四列、三排可见、六色</p>
 <p class="rule-committed">已应用阈值：{{level.rules.bondMilestones.length?ruleFields(level).values.map(x=>x+'%').join(' / '):'关闭'}} · 历史规则索引 {{level.rules.legacyLevelIndex}} · 种子 {{level.generation.seed}}</p>
 <p v-if="pending" class="rule-pending" role="status">输入尚未应用，不会随草稿保存；请应用对应参数。</p>
 <p v-if="formError" class="rule-error" role="alert">{{formError}}。输入已恢复为已应用参数。</p>
 <fieldset :disabled="disabled">
  <legend>动态绑定（当前 {{level.rules.bondMilestones.length}} 次触发配置）</legend>
  <p v-if="!supportsDynamic" class="rule-hint">当前为前三关历史规则，不支持动态绑定。需先在高级参数中设置索引 ≥ 3。</p>
  <div class="rule-presets">
   <button class="button" :disabled="!supportsDynamic" @click="preset(defaultMilestones(level.rules.legacyLevelIndex).map(x=>x*100))">启用动态绑定</button>
   <button class="button" @click="preset([])">关闭动态绑定</button>
   <button class="button" :disabled="!supportsDynamic" @click="preset([25,50])">两次触发</button>
   <button class="button" :disabled="!supportsDynamic" @click="preset([25,50,70])">三次触发</button>
   <button class="button" @click="preset(defaultMilestones(level.rules.legacyLevelIndex).map(x=>x*100))">恢复默认</button>
  </div>
  <p>自定义触发阈值（修改后点击应用）</p>
  <div v-for="(v,i) in values" :key="i" class="rule-threshold">
   <label>阈值 {{i+1}} <input :aria-label="`动态绑定阈值 ${i+1}`" v-model.number="values[i]" type="number" min="0.01" max="99.99" step="any"/> %</label>
   <span>预计累计消除 {{Number.isFinite(v)?Math.ceil(stats.total*v/100):'—'}} 像素</span>
   <button class="button" :aria-label="`删除阈值 ${i+1}`" @click="values.splice(i,1)">删除</button>
  </div>
  <div class="rule-presets"><button class="button" :disabled="!supportsDynamic||values.length>=3" @click="values.push(values.length?Math.min(99,(Number(values[values.length-1])+100)/2):25)">添加阈值</button><button class="button" @click="apply({percentages:[...values]})">应用阈值</button></div>
  <p>达到阈值仅表示引擎尝试激活绑定，并不保证成功。最多三个阈值，必须严格递增且介于0%和100%之间。</p>
  <details><summary>高级参数</summary>
   <label>历史规则索引（legacyLevelIndex）<input aria-label="历史规则索引" v-model.number="index" type="number" min="0" max="9999"/></label>
   <p>影响历史规则分支；前三关规则不支持动态绑定，请先关闭再修改索引。首关球容量上限为8。</p>
   <label>生成种子<input aria-label="规则生成种子" v-model.number="seed" type="number" min="0" max="4294967295"/></label>
   <p>影响自动生成及动态绑定选择；改变后需重新验证，不自动覆盖手动队列。</p>
   <button class="button" @click="apply({legacyLevelIndex:index,seed})">应用高级参数</button>
  </details>
 </fieldset>
</section>
</template>
<style scoped>
.rule-committed{margin:12px 0;padding:10px;background:#edf4e4;border-radius:6px}.rule-error{padding:10px;background:#fff0eb;color:#984737;border-radius:6px}.rule-pending,.rule-hint{padding:10px;background:#fff5dc;color:#85682d;border-radius:6px}.rule-presets,.rule-threshold{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.rule-threshold label{display:flex;align-items:center;gap:8px}.rule-panel details label{margin:10px 0}.rule-panel details p{margin:8px 0}.rule-panel fieldset{border:1px solid #d6dfd0;border-radius:6px;margin-top:12px;padding:14px}.rule-panel input{background:white}
</style>
