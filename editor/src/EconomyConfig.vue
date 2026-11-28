<script setup lang="ts">
import {computed,ref,onMounted,onBeforeUnmount} from 'vue';
import {DEFAULT_CONFIG,TOOLS,TOOL_NAMES,assertConfig,type EconomyConfig} from '../../packages/economy/config.mjs';
import {openEconomy,type EconomyStore} from '../../packages/economy/store.mjs';
const copy=<T,>(x:T):T=>JSON.parse(JSON.stringify(x));
const form=ref<EconomyConfig>(copy(DEFAULT_CONFIG)),revision=ref(0),busy=ref(false),loaded=ref(false),error=ref(''),message=ref(''),rewards=ref(''),savedSignature=ref('');
let store:EconomyStore|undefined,alive=true;
function candidate(){
  const parsed=JSON.parse(rewards.value);
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||Object.keys(parsed).some(k=>!['signIn','milestones'].includes(k)))throw Error('奖励编辑区只能包含 signIn 和 milestones 两个字段');
  const next=copy(form.value);next.revision=revision.value;next.signIn=parsed.signIn;next.milestones=parsed.milestones;return assertConfig(next);
}
const dirty=computed(()=>{try{return JSON.stringify(candidate())!==savedSignature.value;}catch{return true;}});
function populate(c:EconomyConfig,saved=false){
  form.value=copy(c);form.value.revision=revision.value;rewards.value=JSON.stringify({signIn:c.signIn,milestones:c.milestones},null,2);
  if(saved){revision.value=c.revision;form.value.revision=c.revision;savedSignature.value=JSON.stringify(candidate());loaded.value=true;}
}
async function load(){
  if(!store){const connection=await openEconomy();if(!alive){connection.close();return;}store=connection;}
  const result=await store.readConfig();if(alive)populate(result.config,true);
}
async function action(fn:()=>Promise<void>){if(busy.value)return;busy.value=true;error.value='';message.value='';try{await fn();}catch(e){if(alive)error.value=(e as Error).message;}finally{if(alive)busy.value=false;}}
async function save(){
  if(!store||!loaded.value)throw Error('运营配置尚未读取成功，请先重新读取');
  const result=await store.saveConfig(candidate(),revision.value);if(!alive)return;populate(result.config,true);
  message.value='运营配置已保存。游戏重新载入后更新界面；后续运营事务使用已保存配置。活动挑战保留开始时的新手保护及复活次数快照。';
}
function resetForm(){populate(copy(DEFAULT_CONFIG));error.value='';message.value='已恢复默认到表单；点击保存后才生效。';}
function download(){const value=candidate();const u=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download='animal-catcher-operations-config.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),500);message.value='已导出当前表单配置；导出不会保存或修改正式玩家数据。';}
async function imported(e:Event){const input=e.target as HTMLInputElement,f=input.files?.[0];input.value='';if(!f)return;await action(async()=>{if(f.size>100000)throw Error('配置文件超过100KB');const c=assertConfig(JSON.parse(await f.text()));if(!alive)return;populate(c);message.value='已载入配置表单，点击保存后才生效。';});}
onMounted(()=>action(load));onBeforeUnmount(()=>{alive=false;store?.close();});
</script>
<template>
<main class="main-workspace economy-config"><header><p class="eyebrow">LOCAL OPERATIONS · V0.23.7</p><h1>游戏运营配置</h1><p>统一管理体力、初始道具、复活、测试广告与奖励。仅同一浏览器、同一源地址共享。</p></header>
<p v-if="error" role="alert" class="notice error">{{error}}</p><p v-if="message" role="status" class="notice">{{message}}</p>
<fieldset :disabled="busy"><div class="actions"><button class="button primary" :disabled="!loaded" @click="action(save)">保存运营配置</button><button class="button" @click="action(load)">重新读取</button><button class="button" @click="resetForm">恢复默认到表单</button><button class="button" @click="action(async()=>download())">导出配置</button><label class="button">导入配置<input type="file" accept="application/json,.json" @change="imported"/></label><span role="status">{{!loaded?'尚未读取已保存配置':`已保存 r${revision} · ${dirty?'表单有未保存修改':'与已保存配置一致'}`}}</span></div>
<div class="config-grid"><section><h2>体力</h2><label class="check"><input v-model="form.energy.enabled" type="checkbox"/>开启体力系统</label><label>初始体力<input v-model.number="form.energy.initial" type="number" min="0" max="100"/></label><label>自然恢复上限<input v-model.number="form.energy.maximum" type="number" min="1" max="100"/></label><label>每点恢复时间（分钟）<input v-model.number="form.energy.intervalMinutes" type="number" min="1" max="1440"/></label><label>新手保护关卡数量<input v-model.number="form.energy.protectedLevels" type="number" min="0" max="1000"/></label><label>广告恢复体力<input v-model.number="form.energy.adAmount" type="number" min="1" max="100"/></label><label>每日体力广告次数<input v-model.number="form.energy.adDailyLimit" type="number" min="0" max="100"/></label></section>
<section><h2>初始道具与复活</h2><label v-for="t in TOOLS" :key="t">{{TOOL_NAMES[t]}}初始数量<input v-model.number="form.initialTools[t]" type="number" min="0" max="100"/></label><p>仅新玩家首次初始化赠送；已有库存不被重置。</p><label>每局复活次数<select v-model.number="form.reviveLimit"><option :value="0">0 · 关闭复活</option><option :value="1">1 · 两个独立救援槽</option></select></label><label class="check"><input v-model="form.simulatedAds" type="checkbox"/>启用模拟激励广告</label><p>模拟广告明确标记为测试。未接入任何真实广告SDK。</p></section></div>
<section><h2>七日签到与分类里程碑奖励</h2><p>energy：体力；tools：undo 撤销、extra 增加槽位、grab 随手拿、net 捕捉网；badge：收藏徽章。四个分类共用五档里程碑。</p><textarea v-model="rewards" aria-label="签到及图鉴奖励配置" rows="24" spellcheck="false"/></section>
</fieldset></main>
</template>
<style scoped>
.economy-config{padding:32px;color:#264b35;background:#f4f7f3;min-height:100vh}.economy-config h1{font-size:28px}.economy-config p{line-height:1.8}.economy-config fieldset{border:0;padding:0;min-width:0}.actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:24px 0}.actions input{width:180px}.config-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px}.economy-config section{background:white;padding:24px;border:1px solid #ccd9ca;border-radius:14px;margin-bottom:20px}.economy-config label{display:flex;justify-content:space-between;align-items:center;gap:16px;margin:12px 0;font-size:15px}.economy-config .check{justify-content:start}.economy-config input,.economy-config select,.economy-config textarea{padding:10px;border:1px solid #b7cbb6;border-radius:8px;font:inherit;background:#fff;color:#244535}.economy-config input[type=number]{width:100px}.economy-config textarea{width:100%;box-sizing:border-box;font:14px/1.65 monospace}.economy-config h2{font-size:20px;margin-top:0}@media(max-width:1000px){.config-grid{grid-template-columns:1fr}.economy-config{padding:20px}}
</style>
