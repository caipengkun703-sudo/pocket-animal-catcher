<script setup lang="ts">
import {computed,onMounted,ref} from 'vue';
import {request,RequestError,type Session} from './api';
import {assetUrl,assetNames,errorText,localDate,type Animal,type AnimalVersion,type AssetKind,type Catalog,type Save} from './content';
import ContentDialog from './ContentDialog.vue';
const props=defineProps<{animal:Animal;catalog:Catalog;session:Session;save:Save}>();
const emit=defineEmits<{close:[];done:[text:string];unauthorized:[]}>();
const revision=props.catalog.revision,editable=props.session.admin.role==='admin';
const name=ref(props.animal.name),description=ref(props.animal.description),enabled=ref(props.animal.enabled);
const versions=ref<AnimalVersion[]>([]),ver=ref(props.animal.version),loading=ref(false),err=ref(''),busy=ref(false);
const selected=computed(()=>versions.value.find(v=>v.version===ver.value));
const assets=computed(()=>selected.value?.assets??props.animal.assets);
const profile=computed(()=>selected.value?.profile??props.animal);
const current=computed(()=>ver.value===props.animal.version),kind=ref<'collection'|'silhouette'>('collection'),dataUrl=ref(''),fileName=ref(''),reading=ref(false),token=ref(0);
const linked=computed(()=>props.catalog.levels.filter(l=>l.animalId===props.animal.animalId));
const ordered:AssetKind[]=['small','medium','large','collection','silhouette'];
async function load(){
  loading.value=true;
  try{versions.value=(await request<{versions:AnimalVersion[]}>('admin/animals/'+encodeURIComponent(props.animal.animalId))).versions.sort((a,b)=>b.version-a.version);}
  catch(e){if(e instanceof RequestError&&e.status===401)emit('unauthorized');err.value=errorText(e);}
  finally{loading.value=false;}
}
onMounted(load);
async function readFile(e:Event){
  const f=(e.target as HTMLInputElement).files?.[0],ticket=++token.value;
  dataUrl.value='';fileName.value='';err.value='';if(!f){reading.value=false;return;}
  reading.value=true;
  try{
    if(f.size>2*1024*1024)throw Error('PNG 不能超过 2 MiB。');
    const header=new Uint8Array(await f.slice(0,8).arrayBuffer());
    if(![137,80,78,71,13,10,26,10].every((b,i)=>b===header[i]))throw Error('文件内容不是 PNG。');
    const url=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=()=>reject(Error('无法读取本地文件。'));r.readAsDataURL(f);});
    if(ticket!==token.value)return;
    dataUrl.value='data:image/png;base64,'+url.split(',')[1];fileName.value=f.name;
  }catch(e){if(ticket===token.value)err.value=errorText(e);}finally{if(ticket===token.value)reading.value=false;}
}
async function mutate(path:string,body:Record<string,unknown>,success:string){
  if(busy.value)return;busy.value=true;err.value='';
  try{await props.save(path,{animalId:props.animal.animalId,...body},revision);emit('done',success);}
  catch(e){err.value=errorText(e);}finally{busy.value=false;}
}
const changed=computed(()=>name.value.trim()!==props.animal.name||description.value!==props.animal.description||enabled.value!==props.animal.enabled);
</script>
<template><ContentDialog :title="animal.name+' · 动物资料'" :busy="busy" wide @close="emit('close')">
  <div class="flex-line"><div><b>图鉴 {{String(animal.displayNumber).padStart(3,'0')}}</b><code class="block">{{animal.animalId}}</code></div><label class="field">资料版本<select v-model.number="ver" :disabled="loading" @change="dataUrl='';token++;err='';reading=false"><option v-if="!versions.length" :value="animal.version">V{{animal.version}}</option><option v-for="v in versions" :key="v.version" :value="v.version">V{{v.version}} · {{localDate(v.createdAt)}}</option></select></label></div>
  <div class="asset-strip"><figure v-for="k in ordered" :key="k"><img :src="assetUrl(assets[k])" :alt="profile.name+' '+assetNames[k]" loading="lazy"><figcaption>{{assetNames[k]}}</figcaption></figure></div>
  <h3 class="subheading">关联关卡</h3><ul v-if="linked.length" class="linked-levels"><li v-for="l in linked" :key="l.levelId"><strong>{{l.name}}</strong> <code>{{l.levelId}}</code> · {{l.enabled?'工作目录已启用':'工作目录已停用'}}</li></ul><p v-else class="hint">此动物尚未关联关卡。</p>
  <template v-if="editable&&current">
    <form class="animal-form" @submit.prevent="mutate('animals/edit',{name:name.trim(),description,enabled},'已保存动物资料。')">
      <label class="field">动物名称<input v-model="name" maxlength="80" required></label>
      <label class="field">动物介绍<textarea v-model="description" rows="3" maxlength="2000"></textarea></label>
      <label class="check-field"><input type="checkbox" v-model="enabled">启用动物</label>
      <button class="outline" :disabled="!changed||!name.trim()||busy">保存资料</button></form>
    <h3 class="subheading">上传新版素材</h3>
    <div class="form-grid"><label class="field">素材类型<select v-model="kind"><option value="collection">图鉴图片</option><option value="silhouette">剪影</option></select></label><label class="field">选择 PNG<input type="file" accept=".png,image/png" @change="readFile"></label></div>
    <div v-if="dataUrl" class="upload-proof"><img :src="dataUrl" alt="待上传图片预览"><span>{{fileName}}<small class="block">确认后创建资料版本，旧素材可在版本记录中查看。</small></span></div>
    <button class="primary" :disabled="busy||reading||!dataUrl" @click="mutate('animals/upload',{kind,base64:dataUrl.split(',')[1]},'新版素材已保存。')">确认上传{{assetNames[kind]}}</button>
  </template>
  <section v-else class="readonly-note"><h3>{{profile.name}}</h3><p>{{profile.description||'暂无介绍。'}}</p><span>{{profile.enabled?'启用':'停用'}} · V{{ver}}</span></section>
  <p v-if="err" role="alert" class="error">{{err}}</p>
</ContentDialog></template>
