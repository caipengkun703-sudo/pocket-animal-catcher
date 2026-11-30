<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { request, RequestError, type Session } from './api';
import { type Catalog,type LevelRow,type LevelVersion,type Save,versionPixels,downloadJson,errorText,localDate } from './content';
import ContentDialog from './ContentDialog.vue';
import PixelBoard from './PixelBoard.vue';
const props=defineProps<{row:LevelRow;catalog:Catalog;session:Session;save:Save}>();
const emit=defineEmits<{close:[];done:[text:string];unauthorized:[]}>();
const revision=props.catalog.revision;
const versions=ref<LevelVersion[]>([]),selected=ref(props.row.version),other=ref<number|null>(null),loading=ref(false);
const name=ref(props.row.name),error=ref(''),busy=ref(false),confirmRestore=ref(false);
const version=computed(()=>versions.value.find(v=>v.version===selected.value));
const compare=computed(()=>versions.value.find(v=>v.version===other.value));
const animalName=(id:string)=>props.catalog.animals.find(a=>a.animalId===id)?.name??id;
async function load(){
  if(props.session.admin.role!=='admin')return;
  loading.value=true;
  try{versions.value=(await request<{versions:LevelVersion[]}>('admin/levels/'+encodeURIComponent(props.row.levelId))).versions.sort((a,b)=>b.version-a.version);
    other.value=versions.value.find(v=>v.version!==selected.value)?.version??null;
  }catch(e){if(e instanceof RequestError&&e.status===401)emit('unauthorized');error.value=errorText(e);}
  finally{loading.value=false;}
}
onMounted(load);
async function mutate(path:string,body:Record<string,unknown>,success:string){
  if(busy.value)return;busy.value=true;error.value='';
  try{await props.save(path,{levelId:props.row.levelId,...body},revision);emit('done',success);}
  catch(e){error.value=errorText(e);confirmRestore.value=false;}finally{busy.value=false;}
}
function exportVersion(){
  const v=version.value;if(!v)return;
  downloadJson({levelId:props.row.levelId,name:v.name,animalId:v.animalId,level:v.level,proof:v.proof,analysisSummary:v.analysisSummary},props.row.levelId+'.v'+v.version+'.json');
}
function equal(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  if(Array.isArray(a)!==Array.isArray(b))return false;
  const left=a as Record<string,unknown>,right=b as Record<string,unknown>;
  const keys=Object.keys(left);
  return keys.length===Object.keys(right).length && keys.every(k=>Object.hasOwn(right,k)&&equal(left[k],right[k]));
}
const diff=computed(()=>{
  const v=version.value,p=compare.value;if(!v||!p||v.version===p.version)return [];
  const a=p.level,b=v.level;
  const changedCells=Array.from({length:Math.max(a.board.cells.length,b.board.cells.length)},(_,i)=>a.board.cells[i]!==b.board.cells[i]).filter(Boolean).length;
  const details:string[]=[];
  if(v.name!==p.name)details.push('目录名称：'+p.name+' → '+v.name);
  if(v.animalId!==p.animalId)details.push('关联动物：'+animalName(p.animalId)+' → '+animalName(v.animalId));
  if(a.board.width!==b.board.width||a.board.height!==b.board.height)details.push('画布：'+a.board.width+'×'+a.board.height+' → '+b.board.width+'×'+b.board.height);
  if(changedCells)details.push('像素索引有 '+changedCells+' 处变化');
  for(const [key,label] of [['palette','调色板'],['queue','捕捉球队列'],['rules','规则'],['generation','生成配置'],['name','关卡内名称']])if(!equal(a[key],b[key]))details.push(label+'有变化');
  if(!equal(v.proof,p.proof))details.push('通关证明有变化');
  if(!equal(v.analysisSummary,p.analysisSummary))details.push('难度摘要有变化');
  const otherKeys=new Set([...Object.keys(a),...Object.keys(b)]);
  for(const k of ['board','palette','queue','rules','generation','name'])otherKeys.delete(k);
  for(const k of otherKeys)if(!equal(a[k],b[k]))details.push('字段 '+k+' 有变化');
  return details.length?details:['两个版本的关卡内容相同'];
});
</script>
<template><ContentDialog title="关卡详情" :busy="busy" wide @close="emit('close')">
  <div class="detail-lead"><div class="board-frame"><PixelBoard :pixels="version?versionPixels(version):row.thumbnailPixels" :label="row.name+' 像素画'"/></div><div>
    <h3>{{version?.name??row.name}}</h3><code>{{row.levelId}}</code>
    <p>{{animalName(version?.animalId??row.animalId)}} · {{row.publishedVersion==null?'未上线':'线上 V'+row.publishedVersion}}</p>
    <div class="small-metrics"><span><b>{{version?version.level.board.cells.filter(c=>c>=0).length:row.pixels}}</b> 像素</span><span><b>{{version?version.level.queue.flat().length:row.balls}}</b> 球</span></div>
  </div></div>
  <template v-if="session.admin.role==='admin'">
    <form class="inline-edit" @submit.prevent="mutate('levels/configure',{name:name.trim()},'名称已保存到新的关卡版本。')"><label class="field">目录名称<input v-model="name" maxlength="80"></label><button class="outline" :disabled="busy||!name.trim()||name.trim()===row.name">保存名称</button></form>
    <h3 class="subheading">版本记录</h3><p v-if="loading" role="status">正在加载历史版本…</p>
    <template v-if="version">
      <div class="form-grid"><label class="field">查看版本<select v-model.number="selected" @change="confirmRestore=false"><option v-for="v in versions" :key="v.version" :value="v.version">V{{v.version}} · {{localDate(v.createdAt)}}</option></select></label>
      <label v-if="versions.length>1" class="field">比较基准<select v-model.number="other"><option v-for="v in versions" :key="v.version" :value="v.version">V{{v.version}}</option></select></label></div>
      <p class="fingerprint">关卡指纹 <code>{{version.fingerprint}}</code></p>
      <div v-if="diff.length" class="diff"><strong>V{{other}} → V{{selected}}</strong><ul><li v-for="d in diff" :key="d">{{d}}</li></ul></div>
      <details><summary>查看关卡配置 JSON</summary><pre>{{JSON.stringify(version.level,null,2)}}</pre></details>
      <div class="actions"><button class="outline" @click="exportVersion">导出此版本 JSON</button>
      <button v-if="selected!==row.version" class="outline" :disabled="busy" @click="confirmRestore=true">恢复此版本</button></div>
      <div v-if="confirmRestore" class="confirm-region"><p>将 V{{selected}} 复制为新的工作版本，历史版本继续保留。</p><div class="actions"><button class="outline" :disabled="busy" @click="confirmRestore=false">取消恢复</button><button class="primary" :disabled="busy" @click="mutate('levels/restore',{version:selected},'历史关卡已恢复为新的工作版本。')">确认恢复 V{{selected}}</button></div></div>
    </template>
  </template>
  <p v-if="error" class="error" role="alert">{{error}}</p>
</ContentDialog></template>
