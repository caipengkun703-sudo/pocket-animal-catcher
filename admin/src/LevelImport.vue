<script setup lang="ts">
import { computed, ref } from 'vue';
import { type Catalog, type Save, errorText } from './content';
import ContentDialog from './ContentDialog.vue';
const props=defineProps<{catalog:Catalog;save:Save}>();
const emit=defineEmits<{close:[];done:[text:string]}>();
const revision=props.catalog.revision,files=ref<string[]>([]),entries=ref<Record<string,unknown>[]>([]);
const raw=ref<Record<string,unknown>|null>(null),proof=ref<Record<string,unknown>|null>(null);
const id=ref(''),name=ref(''),animalId=ref(''),busy=ref(false),error=ref(''),reading=ref(false);
let parseToken=0,proofToken=0;
function obj(x:unknown):x is Record<string,unknown>{return !!x&&typeof x==='object'&&!Array.isArray(x);}
function entry(x:unknown):Record<string,unknown>{
  if(!obj(x)||typeof x.levelId!=='string'||!x.levelId||typeof x.animalId!=='string'||typeof x.name!=='string'||!obj(x.level)||!obj(x.proof))
    throw Error('每条配置需要 levelId、animalId、name、level 及 proof。');
  const record:Record<string,unknown>={levelId:x.levelId,name:x.name,animalId:x.animalId,level:x.level,proof:x.proof};
  if(x.analysisSummary!=null)record.analysisSummary=x.analysisSummary;
  return record;
}
async function loadFiles(e:Event){
  const selection=Array.from((e.target as HTMLInputElement).files??[]),token=++parseToken;
  proofToken++;error.value='';entries.value=[];raw.value=null;proof.value=null;files.value=selection.map(f=>f.name);
  if(!selection.length){reading.value=false;return;}
  reading.value=true;
  try{
    if(selection.length>100 || selection.some(f=>f.size>8*1024*1024))throw Error('每批最多选择 100 个文件，每个 JSON 最大 8 MiB。');
    const all:Record<string,unknown>[]=[];
    for(const f of selection){
      let value:unknown;
      try{value=JSON.parse(await f.text());}catch{throw Error(f.name+' 不是可读取的 JSON 文件。');}
      if(token!==parseToken)return;
      if(selection.length===1&&obj(value)&&obj(value.board)&&Array.isArray(value.queue)){
        raw.value=value;id.value='';name.value=String(value.name??'');animalId.value='';return;
      }
      const deserialized=obj(value)&&obj(value.payload)?value.payload:value;
      const rows=Array.isArray(deserialized)?deserialized:obj(deserialized)&&Array.isArray(deserialized.entries)?deserialized.entries:[deserialized];
      try{all.push(...rows.map(entry));}catch(e){throw Error(f.name+' · '+errorText(e));}
    }
    if(!all.length || all.length>100)throw Error('每批可导入 1—100 个关卡。');
    if(new Set(all.map(x=>x.levelId)).size!==all.length)throw Error('同一批次不能包含重复关卡 ID。');
    entries.value=all;
  }catch(e){if(token===parseToken){error.value=errorText(e);entries.value=[];raw.value=null;}}
  finally{if(token===parseToken)reading.value=false;}
}
async function loadProof(e:Event){
  const token=++proofToken;proof.value=null;error.value='';
  const f=(e.target as HTMLInputElement).files?.[0];if(!f)return;
  try{if(f.size>1024*1024)throw Error('证明文件太大。');const p=JSON.parse(await f.text());
    if(!obj(p)||!Array.isArray(p.path)||typeof p.fingerprint!=='string')throw Error('证明需要 path 和 fingerprint。');
    if(token===proofToken)proof.value=p;
  }catch(e){if(token===proofToken)error.value=errorText(e);}
}
const prepared=computed(()=>raw.value?(id.value.trim()&&name.value.trim()&&animalId.value&&proof.value?[{levelId:id.value.trim(),name:name.value.trim(),animalId:animalId.value,level:raw.value,proof:proof.value}]:[]):entries.value);
async function submit(){
  if(!prepared.value.length||busy.value)return;
  busy.value=true;error.value='';
  try{
    const bytes=new Blob([JSON.stringify({entries:prepared.value,revision})]).size;
    if(bytes>8*1024*1024)throw Error('请求超过 8 MiB，请分批导入。');
    await props.save('levels/import',{entries:prepared.value},revision);
    emit('done','已校验并导入 '+prepared.value.length+' 个关卡。');
  }catch(e){error.value=errorText(e);}finally{busy.value=false;}
}
</script>
<template><ContentDialog title="导入正式关卡" :busy="busy" @close="emit('close')">
  <label class="field">关卡 JSON 文件<input type="file" multiple accept=".json,application/json" :disabled="busy" @change="loadFiles"></label>
  <p class="hint">可选多个关卡配置或一个完整发布包。单独的关卡 JSON 需要另附通关证明。</p>
  <template v-if="raw"><div class="form-grid">
    <label class="field">稳定关卡 ID<input v-model.trim="id" placeholder="输入新 ID 或已有 ID" maxlength="128"></label>
    <label class="field">关卡名称<input v-model="name" maxlength="80"></label>
    <label class="field">关联动物<select v-model="animalId"><option value="">选择动物</option><option v-for="a in catalog.animals" :key="a.animalId" :value="a.animalId">{{String(a.displayNumber).padStart(3,'0')}} · {{a.name}}</option></select></label>
    <label class="field">通关证明 JSON<input type="file" accept=".json,application/json" @change="loadProof"></label>
  </div></template>
  <div v-if="prepared.length" class="import-preview">
    <strong>待导入 {{prepared.length}} 关</strong>
    <ul><li v-for="item in prepared.slice(0,8)" :key="String(item.levelId)">{{item.name}} <small>{{item.levelId}}</small></li></ul>
    <span v-if="prepared.length>8" class="hint">另有 {{prepared.length-8}} 关</span>
    <p class="hint">同 ID 更新保留历史版本。线上内容在发布后生效。</p>
  </div>
  <p v-if="error" class="error" role="alert">{{error}}</p>
  <div class="actions end"><button class="outline" :disabled="busy" @click="emit('close')">取消</button><button class="primary" :disabled="busy||reading||!prepared.length" @click="submit">{{busy?'服务端验证中…':'校验并导入'}}</button></div>
</ContentDialog></template>
