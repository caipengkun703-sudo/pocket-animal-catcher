<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { request, RequestError, type Session } from './api';
import { post, errorText, type Catalog } from './content';
import LevelsPanel from './LevelsPanel.vue';
import AnimalsPanel from './AnimalsPanel.vue';
import ReleasesPanel from './ReleasesPanel.vue';
const props=defineProps<{section:string;session:Session}>();
const emit=defineEmits<{unauthorized:[]}>();
const catalog=ref<Catalog|null>(null),error=ref(''),loading=ref(false),busy=ref(false);
async function refresh() {
  loading.value=true;error.value='';
  try {catalog.value=await request<Catalog>('admin/content');}
  catch(e){if(e instanceof RequestError&&e.status===401)emit('unauthorized');else error.value=errorText(e);throw e;}
  finally{loading.value=false;}
}
async function save<T>(path:string,body:Record<string,unknown>,revision:number):Promise<T>{
  if(busy.value)throw Error('另一个操作正在执行。');
  busy.value=true;
  try{
    const result=await post<T>(path,{...body,revision},props.session);
    await refresh();
    return result;
  }catch(e){if(e instanceof RequestError&&e.status===401)emit('unauthorized');throw e;}
  finally{busy.value=false;}
}
async function preview(revision:number){
  try{return await post<import('./content').Preview>('releases/preview',{revision},props.session);}
  catch(e){if(e instanceof RequestError&&e.status===401)emit('unauthorized');throw e;}
}
const safeRefresh=()=>refresh().catch(()=>{});
onMounted(safeRefresh);
</script>
<template>
  <section v-if="error" class="error" role="alert">{{error}} <button class="text-button" @click="safeRefresh">重新加载目录</button></section>
  <p v-if="!catalog && loading" role="status">正在读取服务端目录…</p>
  <div v-if="catalog" class="content-workbench">
    <div class="release-line"><span><i></i>{{catalog.activeReleaseId===null ? '尚未发布' : '当前线上 R'+catalog.activeReleaseId}}</span><span>工作目录修订 {{catalog.revision}}</span><button class="text-button" :disabled="loading || busy" @click="safeRefresh">刷新目录</button></div>
    <LevelsPanel v-if="section==='levels'" :catalog="catalog" :session="session" :save="save" @unauthorized="emit('unauthorized')"/>
    <AnimalsPanel v-else-if="section==='animals'" :catalog="catalog" :session="session" :save="save" @unauthorized="emit('unauthorized')"/>
    <ReleasesPanel v-else :catalog="catalog" :session="session" :save="save" :preview="preview"/>
  </div>
</template>
