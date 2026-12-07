<script setup lang="ts">
import {confirmEditor} from '../../packages/ui/confirm-dialog.mjs';
import {computed,onBeforeUnmount,onMounted,ref,shallowRef,watch} from 'vue';
import {openOperations,type OperationsStore} from '../../packages/operations/store.mjs';
import type {Library} from '../../packages/operations/model.mjs';
import type {ImageApplication} from './image-workflow';
import {artworkPath,basePath,catalogAnimals,filterCatalog,importLibraryPixels,loadArtwork,sizes,type ArtEntry,type Variant} from './library-catalog';
import {zooArtwork,withZooAnimals,zooNumberConflict} from './zoo-catalog';
import {prepareAtlas,withAtlas} from './library-atlas';

const props=defineProps<{currentName:string|null;disabled:boolean}>();
const emit=defineEmits<{create:[ImageApplication];apply:[ImageApplication]}>();
const manifest=shallowRef<ArtEntry[]>([]),workspace=shallowRef<Library>(),published=shallowRef<Library>();
const released=shallowRef<{animalId:string}[]>([]);
const category=ref(''),search=ref(''),unmade=ref(false),selected=ref(''),variant=ref<Variant>('large');
const error=ref(''),pixelError=ref(''),notice=ref(''),pending=ref(false),saving=ref(false);
const detail=shallowRef<Awaited<ReturnType<typeof importLibraryPixels>>|null>(null);
const rows=computed(()=>workspace.value&&published.value?catalogAnimals(manifest.value,workspace.value,published.value,released.value):[]);
const categories=computed(()=>workspace.value?.categories.filter(c=>rows.value.some(r=>r.animal.categoryId===c.categoryId))??[]);
const filtered=computed(()=>filterCatalog(rows.value,category.value,search.value,unmade.value));
const selectedRow=computed(()=>filtered.value.find(r=>r.animal.animalId===selected.value)??filtered.value[0]);
const selectedId=computed(()=>selectedRow.value?.animal.animalId);
const previewWidth=computed(()=>{
  const native=selectedRow.value?.art.native,square=sizes[variant.value];
  const step=Math.min(7,Math.floor(215/(native?.height??square)));
  return (native?.width??square)*step;
});
const letters={small:'S',medium:'M',large:'L'};
const numberLabel=(n:number)=>String(n).padStart(3,'0');
let store:OperationsStore|undefined,alive=true,readRevision=0;
const lifetime=new AbortController();
async function refresh(){
  if(!store||saving.value)return;
  const ticket=++readRevision;
  try{
    const [working,release]=await Promise.all([store.readWorkspace(),store.readPublished()]);
    if(alive&&ticket===readRevision){workspace.value=withZooAnimals(working);published.value=release;error.value=zooNumberConflict(workspace.value);}
  }catch(e){if(alive&&ticket===readRevision)error.value=(e as Error).message;}
}
async function connect(){
  if(pending.value)return;
  pending.value=true;error.value='';
  try{
    if(!store){
      const opened=await openOperations();
      if(!alive){opened.close();return;}
      store=opened;
    }
    const response=await fetch(basePath+'manifest.json',{signal:lifetime.signal,headers:{Accept:'application/json'}});
    if(!response.ok)throw Error('无法读取素材清单（HTTP '+response.status+'）');
    const links=await fetch('/editor-content/links.json',{signal:lifetime.signal});
    if(!links.ok)throw Error('无法读取正式关卡关联目录');
    released.value=await links.json();
    const data=await response.json();
    if(!Array.isArray(data.animals))throw Error('素材清单格式无效');
    for(const entry of data.animals)for(const key of ['small','medium','large','collection','silhouette'] as const)artworkPath(entry,key);
    if(new Set(data.animals.map((e:ArtEntry)=>e.animalId)).size!==data.animals.length)throw Error('动物素材 ID 重复');
    if(alive){manifest.value=[...data.animals,...zooArtwork];await refresh();}
  }catch(e){if(alive)error.value=(e as Error).message;}
  finally{if(alive)pending.value=false;}
}
onMounted(()=>{void connect();window.addEventListener('focus',refresh);});
onBeforeUnmount(()=>{alive=false;lifetime.abort();store?.close();window.removeEventListener('focus',refresh);});
const retry=ref(0);
watch([selectedId,variant,retry],async([id,spec],_,onCleanup)=>{
  const row=selectedRow.value,control=new AbortController();
  onCleanup(()=>control.abort());
  detail.value=null;pixelError.value='';notice.value='';
  if(!id||!row)return;
  try{
    const bytes=await loadArtwork(row.art,spec,control.signal);
    const result=await importLibraryPixels(bytes,spec,row.art.native);
    if(!control.signal.aborted)detail.value=result;
  }catch(e){if(!control.signal.aborted)pixelError.value=(e as Error).message;}
},{immediate:true,flush:'sync'});
function apply(action:'create'|'apply'){
  const row=selectedRow.value,b=detail.value?.board;
  if(!b||!row||props.disabled||saving.value||action==='apply'&&!props.currentName)return;
  const payload:ImageApplication={size:b.size,height:b.height,cells:b.cells.slice(),palette:b.palette.slice(),count:b.count,
    animalId:row.animal.animalId,name:row.art.native?row.animal.name:row.animal.name.slice(0,78)+' '+letters[variant.value],sourceName:row.art.files[variant.value],targetPixels:{min:b.count,max:b.count}};
  if(action==='create')emit('create',payload);else emit('apply',payload);
}
async function applyAtlas(){
  const row=selectedRow.value;
  if(!store||!row||saving.value)return;
  saving.value=true;error.value='';notice.value='';++readRevision;
  try{
    const working=withZooAnimals(await store.readWorkspace()),a=working.animals.find(a=>a.animalId===row.animal.animalId);
    if(!a)throw Error('工作目录中找不到此动物，请刷新');
    if(!alive)return;
    if((a.image||a.silhouette.assetId)&&!await confirmEditor('覆盖「'+a.name+'」现有图鉴图片和剪影？'))return;
    const pair=await prepareAtlas(row.art,lifetime.signal);
    if(!alive)return;
    const saved=await store.saveWorkspace(withAtlas(working,a.animalId,pair),working.revision);
    if(alive){workspace.value=saved;notice.value=a.name+'的图鉴图片和剪影已保存至工作目录。';}
  }catch(e){if(alive)error.value=(e as Error).message;}
  finally{if(alive)saving.value=false;}
}
</script>
<template>
<main class="art-workspace main-workspace">
 <header class="art-heading"><div><h1>动物素材库</h1><p>选择动物和原生尺寸，制作关卡草稿。</p></div><span v-if="workspace">{{rows.length}} 种动物</span></header>
 <div v-if="error" role="alert" class="notice error">{{error}} <button class="button" @click="connect">重新读取</button></div>
 <p v-if="pending" role="status">正在读取动物资料…</p>
 <template v-if="workspace">
  <div class="art-filters"><nav aria-label="素材分类"><button :aria-pressed="category===''" @click="category=''">全部</button><button v-for="c in categories" :key="c.categoryId" :aria-pressed="category===c.categoryId" @click="category=c.categoryId">{{c.name}}</button></nav>
   <div class="art-search"><input type="search" v-model="search" aria-label="搜索动物名称或图鉴编号" placeholder="搜索动物名称或图鉴编号"><label><input type="checkbox" v-model="unmade"> 仅看尚未制作正式关卡</label></div></div>
  <div class="art-columns">
   <section class="art-results" aria-label="动物素材列表">
    <p class="result-count">{{filtered.length}} 种符合条件</p>
    <p v-if="!filtered.length">没有符合条件的动物。请调整分类、名称或编号。</p>
    <div class="art-cards"><button v-for="r in filtered" :key="r.animal.animalId" class="art-card" :disabled="saving" :aria-pressed="selectedId===r.animal.animalId" :aria-label="'选择 '+r.animal.name" @click="selected=r.animal.animalId">
     <img :src="artworkPath(r.art,variant)" loading="lazy" alt=""><span><b>{{r.animal.name}}</b><small>#{{numberLabel(r.animal.displayNumber)}}</small></span>
     <small v-if="r.working||r.published||r.shipped" class="linked">已关联正式关卡</small>
    </button></div>
   </section>
   <aside v-if="selectedRow" class="art-detail" aria-label="所选动物">
    <header><div><small>{{categories.find(c=>c.categoryId===selectedRow!.animal.categoryId)?.name}} · #{{numberLabel(selectedRow.animal.displayNumber)}}</small><h2>{{selectedRow.animal.name}}</h2></div>
     <div class="art-sizes" aria-label="原生尺寸"><span v-if="selectedRow.art.native">原生 {{selectedRow.art.native.width}} × {{selectedRow.art.native.height}}</span><template v-else><button v-for="(n,k) in sizes" :key="k" :aria-label="letters[k]+' '+n+'×'+n" :aria-pressed="variant===k" @click="variant=k">{{letters[k]}}</button></template></div></header>
    <div class="art-stage"><img :src="artworkPath(selectedRow.art,variant)" :alt="selectedRow.animal.name+'原生像素图'" :style="{width:previewWidth+'px'}"></div>
    <p v-if="pixelError" role="alert" class="notice error">{{pixelError}} <button @click="retry++">重试</button></p>
    <div v-else-if="detail" class="art-data" aria-live="polite">
     <dl><div><dt>画布尺寸</dt><dd>{{detail.board.size}} × {{detail.board.height??detail.board.size}}</dd></div><div><dt>有效像素</dt><dd>{{detail.board.count}}</dd></div><div><dt>最小 ΔE00</dt><dd>{{detail.minimum.toFixed(2)}}</dd></div></dl>
     <ul class="art-palette" aria-label="实际六色与像素数量"><li v-for="(hex,i) in detail.board.palette" :key="hex"><i :style="{background:hex}"/><code>{{hex}}</code><span>{{detail.board.counts[i]}} 格</span></li></ul>
    </div><p v-else role="status">正在校验原生像素…</p>
    <p class="art-link-status">{{selectedRow.working||selectedRow.published||selectedRow.shipped?'已关联正式关卡':'尚未关联正式关卡'}} · 游戏内 {{selectedRow.shipped}} / 工作目录 {{selectedRow.working}} / 已发布目录 {{selectedRow.published}}</p>
    <button class="button primary" :disabled="!detail||disabled||saving" @click="apply('create')">创建关卡草稿</button>
    <button class="button" :disabled="!detail||!currentName||disabled||saving" @click="apply('apply')">应用至当前草稿</button>
    <small v-if="currentName">当前草稿 · {{currentName}}</small>
    <div class="art-atlas"><div><img :src="artworkPath(selectedRow.art,'collection')" alt="图鉴展示图"><img :src="artworkPath(selectedRow.art,'silhouette')" alt="图鉴剪影"></div>
     <button class="button" :disabled="saving" @click="applyAtlas">{{saving?'正在保存…':'应用图鉴图片与剪影'}}</button></div>
    <p v-if="notice" role="status">{{notice}}</p>
   </aside>
  </div>
 </template>
</main>
</template>
<style scoped>
.art-workspace{min-width:0;background:#f7f7ef;color:#203d31;padding:clamp(16px,3vw,44px);height:100vh;overflow:auto}.art-heading,.art-detail header,.art-filters nav,.art-search,.art-card>span,.art-atlas,.art-atlas>div,.art-sizes{display:flex;align-items:center}.art-heading,.art-detail header,.art-card>span,.art-atlas{justify-content:space-between;gap:10px}.art-heading h1{font-size:clamp(25px,3vw,42px);line-height:1.1;margin:0}.art-heading p{margin:10px 0 0;color:#536454}.art-heading>span{font-size:.88rem;color:#526450;white-space:nowrap}.art-filters{margin:24px 0 16px;border-block:1px solid #cfd6c6;padding:15px 0;display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap}.art-filters nav,.art-search{flex-wrap:wrap;gap:6px}.art-filters button,.art-sizes button{padding:7px 11px;border-radius:7px;background:transparent;border:1px solid transparent;color:#36503e;cursor:pointer;font:inherit}.art-filters button[aria-pressed=true],.art-sizes button[aria-pressed=true]{color:white;background:#315b43}.art-search{gap:12px}.art-search input[type=search]{border:1px solid #bcc9ba;border-radius:6px;padding:8px 10px;width:210px}.art-search label,.art-detail>small{font-size:12px}.art-columns{display:grid;grid-template-columns:minmax(200px,1fr) minmax(285px,340px);gap:clamp(14px,2vw,28px);align-items:start}.result-count{margin:0 0 10px;font-size:.85rem;color:#5c6d60}.art-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));gap:9px}.art-card{background:#fffdf6;border:1px solid #d4d9ca;border-radius:10px;cursor:pointer;text-align:left;padding:9px;color:inherit;min-width:0}.art-card[aria-pressed=true]{outline:2px solid #49714c;outline-offset:-2px;background:#eff4e8}.art-card img{display:block;width:72px;height:72px;object-fit:contain;image-rendering:pixelated;margin:4px auto 10px}.art-card small,.art-detail small{color:#596b59}.art-card .linked{font-size:10px}.art-detail{border:1px solid #c7d0c2;border-radius:12px;background:#fffef9;padding:17px;display:grid;gap:11px;position:sticky;top:0}.art-detail h2{margin:3px 0;font-size:25px}.art-sizes{border:1px solid #cbd4c5;border-radius:8px;padding:2px}.art-sizes button{padding:5px 9px}.art-stage{background:repeating-conic-gradient(#e6ebdf 0 25%,#f3f5ee 0 50%) 0 0/16px 16px;border-radius:9px;height:215px;display:grid;place-items:center}.art-stage img,.art-atlas img{image-rendering:pixelated;max-width:100%;object-fit:contain}.art-data dl{display:grid;grid-template-columns:repeat(3,1fr);margin:0}.art-data dt,.art-link-status{font-size:12px;color:#596b59}.art-data dd{margin:3px 0 0;font-size:18px;font-weight:650}.art-palette{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px;padding:10px 0 0;margin:0;list-style:none}.art-palette li{display:flex;align-items:center;gap:5px;font-size:11px}.art-palette i{height:12px;width:12px;border:1px solid #0002;border-radius:2px}.art-palette span{color:#596b59}.art-detail p{margin:0}.art-atlas{border-top:1px solid #d6ded0;padding-top:12px;flex-wrap:wrap}.art-atlas img{height:35px;width:35px}.art-atlas>div{gap:7px}
@media(max-width:950px){.art-columns{grid-template-columns:minmax(150px,1fr) minmax(235px,285px)}.art-cards{grid-template-columns:repeat(auto-fill,minmax(92px,1fr))}}@media(max-width:700px){.art-workspace{height:auto}.art-columns{display:flex;flex-direction:column}.art-results,.art-detail{width:100%}.art-results{max-height:40vh;overflow:auto}.art-detail{position:static}}
</style>
