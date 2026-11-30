<script setup lang="ts">
import { computed,ref } from 'vue';
import { request,type Session } from './api';
import { sortedLevels,type Catalog,type Preview,type Manifest,type Release,type Save,errorText,localDate,downloadJson } from './content';
import ContentDialog from './ContentDialog.vue';
const props=defineProps<{catalog:Catalog;session:Session;save:Save;preview:(revision:number)=>Promise<Preview>}>();
const modal=ref<'preview'|'manifest'|'rollback'|null>(null),busy=ref(false),error=ref(''),notice=ref(''),note=ref('');
let exportController:AbortController|undefined;
const exportStatus=ref('');
const catalogVersion=ref('');
const snapshot=ref<Manifest|null>(null),selected=ref<Release|null>(null),previewed=ref<Preview|null>(null),baseline=ref<Manifest|null>(null),revision=ref(0),filter=ref('');
const active=computed(()=>props.catalog.releases.find(r=>r.releaseId===props.catalog.activeReleaseId));
const rows=computed(()=>sortedLevels(props.catalog));
const byId=computed(()=>new Map(rows.value.map(r=>[r.levelId,r])));
const names=computed(()=>new Map(props.catalog.animals.map(a=>[a.animalId,a.name])));
const visiblePreview=computed(()=>(previewed.value?.levels||[]).map((r,i)=>{const item=byId.value.get(r.levelId);return{...r,name:item?.name||r.levelId,index:i+1,animal:item?names.value.get(item.animalId):''};}));
const changes=computed(()=>{
  const before=baseline.value?.levels||[],after=previewed.value?.levels||[];
  const old=new Map(before.map((v,i)=>[v.levelId,{v,i}])),ids=new Set(after.map(v=>v.levelId));
  const items:string[]=[];
  after.forEach((l,i)=>{const b=old.get(l.levelId);if(!b)items.push('上架 '+(byId.value.get(l.levelId)?.name??l.levelId));
    else if(b.v.version!==l.version||b.i!==i)items.push((byId.value.get(l.levelId)?.name??l.levelId)+' · '+[b.v.version!==l.version?'V'+b.v.version+' → V'+l.version:'',b.i!==i?'顺序 '+(b.i+1)+' → '+(i+1):''].filter(Boolean).join('，'));});
  before.filter(v=>!ids.has(v.levelId)).forEach(v=>items.push('下架 '+v.name));
  const previousAnimals=new Map((baseline.value?.animals??[]).map(a=>[a.animalId,a.version]));
  const activeAnimals=new Set(props.catalog.animals.filter(a=>a.enabled).map(a=>a.animalId));
  for(const a of props.catalog.animals)if(a.enabled&&previousAnimals.get(a.animalId)!==a.version)items.push(a.name+' · 动物资料 '+(previousAnimals.has(a.animalId)?'V'+previousAnimals.get(a.animalId)+' → ':'')+'V'+a.version);
  for(const a of baseline.value?.animals??[])if(!activeAnimals.has(a.animalId))items.push('隐藏动物 '+a.name);
  return items;
});
async function getManifest(id:number){return (await request<{manifest:Manifest}>('public/releases/'+id)).manifest;}
async function openPreview(){
  if(busy.value)return;busy.value=true;modal.value='preview';error.value='';notice.value='';note.value='';filter.value='';
  previewed.value=null;baseline.value=null;revision.value=props.catalog.revision;
  try{
    const id=props.catalog.activeReleaseId;
    const [next,old]=await Promise.all([props.preview(revision.value),id==null?Promise.resolve(null):getManifest(id)]);
    previewed.value=next;baseline.value=old;
  }catch(e){error.value=errorText(e);}finally{busy.value=false;}
}
async function showManifest(r:Release){
  if(busy.value)return;busy.value=true;selected.value=r;modal.value='manifest';error.value='';exportStatus.value='';snapshot.value=null;filter.value='';
  catalogVersion.value='';
  try{
    if(props.session.admin.role==='admin'){
      const data=await request<{manifest:Manifest;animalCatalogVersion:string}>('admin/releases/'+r.releaseId);
      snapshot.value=data.manifest;catalogVersion.value=data.animalCatalogVersion;
    }else snapshot.value=await getManifest(r.releaseId);
  }catch(e){error.value=errorText(e);}finally{busy.value=false;}
}
async function exportResources(release:Release){
  if(busy.value) return;
  busy.value=true;
  error.value='';
  const controller = new AbortController();
  exportController=controller;
  exportStatus.value='正在校验发布清单…';
  try {
    const {downloadResourcePack} = await import('./export-pack');
    const count = await downloadResourcePack(release,controller.signal,(done,total)=>{
      exportStatus.value='已核对 '+done+' / '+total+' 个关卡与素材';
    });
    exportStatus.value='已导出 R'+release.releaseId+' 游戏资源包，共 '+count+' 个文件。';
  } catch(e) {
    if(controller.signal.aborted) exportStatus.value='已取消导出。';
    else {exportStatus.value='';error.value=errorText(e);}
  } finally {
    controller.abort();
    busy.value=false;
    exportController=undefined;
  }
}
function rollback(r:Release){selected.value=r;revision.value=props.catalog.revision;error.value='';notice.value='';modal.value='rollback';}
async function changeRelease(){
  if(busy.value)return;busy.value=true;error.value='';
  try{
    if(modal.value==='preview'){
      if(!previewed.value||!note.value.trim())throw Error('先完成预览并填写发布说明。');
      const result=await props.save<{releaseId:number}>('releases/publish',{note:note.value.trim()},revision.value);
      notice.value='已正式发布 R'+result.releaseId+'。';
    }else if(selected.value){
      await props.save('releases/rollback',{releaseId:selected.value.releaseId},revision.value);
      notice.value='已将线上发布回滚至 R'+selected.value.releaseId+'。';
    }
    modal.value=null;
  }catch(e){error.value=errorText(e);}finally{busy.value=false;}
}
const matches=(s:string)=>s.toLowerCase().includes(filter.value.trim().toLowerCase());
</script>
<template>
  <div class="section-head"><div><h2>正式发布</h2><span class="hint">线上目录按完整发布版本切换。</span></div>
    <button v-if="session.admin.role==='admin'" class="primary" :disabled="busy" @click="openPreview">发布前预览</button></div>
  <div class="release-summary"><div><small>当前线上版本</small><strong>{{active?'R'+active.releaseId:'尚未发布'}}</strong></div><div><small>工作目录启用关卡</small><strong>{{catalog.levels.filter(r=>r.enabled).length}}</strong></div><div><small>启用动物</small><strong>{{catalog.animals.filter(a=>a.enabled).length}}</strong></div></div>
  <p v-if="notice" class="success-msg" role="status">{{notice}}</p>
  <h3 class="subheading">发布历史</h3>
  <div class="content-table table-scroll"><table aria-label="发布历史"><thead><tr><th>版本</th><th>发布时间</th><th>发布说明</th><th>发布管理员</th><th>操作</th></tr></thead><tbody>
    <tr v-for="r in [...catalog.releases].sort((a,b)=>b.releaseId-a.releaseId)" :key="r.releaseId"><td><strong>R{{r.releaseId}}</strong> <span v-if="r.releaseId===catalog.activeReleaseId" class="pill">线上</span></td><td>{{localDate(r.publishedAt)}}</td><td class="release-note">{{r.note||'—'}}</td><td>{{r.publishedBy||'内容初始化'}}</td><td><div class="row-actions"><button class="text-button" :disabled="busy" @click="showManifest(r)">查看清单</button><button v-if="session.admin.role==='admin' && r.releaseId!==catalog.activeReleaseId" class="text-button" :disabled="busy" @click="rollback(r)">回滚至此版</button></div></td></tr>
    </tbody></table><p v-if="!catalog.releases.length" class="no-results">尚无发布记录。</p></div>
  <ContentDialog v-if="modal==='preview'" title="发布前预览" :busy="busy" wide @close="modal=null">
    <p v-if="busy&&!previewed" role="status">正在由服务端重放通关路径并校验素材…</p>
    <template v-if="previewed">
      <div class="small-metrics"><span><b>{{previewed.levels.length}}</b> 关</span><span><b>{{previewed.animals}}</b> 种动物</span><span><b>{{previewed.assets}}</b> 份素材</span><span class="pill">服务端校验通过</span></div>
      <p class="hint">工作目录修订 {{previewed.revision}} · {{baseline?'比较线上 R'+baseline.releaseId:'首次发布'}}</p>
      <details open><summary>目录及动物变更（{{changes.length}}）</summary><ul class="scroll-list"><li v-for="s in changes" :key="s">{{s}}</li><li v-if="!changes.length">与当前线上目录一致。</li></ul></details>
      <details><summary>预览全部关卡（{{visiblePreview.length}}）</summary><label class="field">定位关卡<input type="search" v-model="filter" placeholder="关卡名称或 ID"></label><ol class="scroll-list"><li v-for="r in visiblePreview.filter(v=>matches(v.name+' '+v.levelId))" :key="r.levelId" :value="r.index">{{r.name}} · V{{r.version}} · {{r.animal}}</li></ol></details>
      <label class="field">发布说明<textarea v-model="note" maxlength="500" rows="2" placeholder="说明本次上架、排序或素材变更"></textarea></label>
      <div class="actions end"><button class="outline" :disabled="busy" @click="modal=null">取消</button><button class="primary" :disabled="busy||!note.trim()||previewed.revision!==catalog.revision" @click="changeRelease">{{busy?'正在发布…':'确认正式发布'}}</button></div>
    </template><p v-if="error" class="error" role="alert">{{error}}</p>
  </ContentDialog>
  <ContentDialog v-if="modal==='manifest'&&selected" :title="'R'+selected.releaseId+' 发布清单'" :busy="busy" wide @close="modal=null">
    <p>{{selected.note}}</p><p class="fingerprint">清单 SHA-256 <code>{{selected.sha256}}</code></p>
    <template v-if="snapshot"><p v-if="catalogVersion" class="fingerprint">动物目录版本 <code>{{catalogVersion}}</code></p>
      <div v-if="session.admin.role==='admin'" class="actions"><button class="outline" @click="downloadJson({...selected,animalCatalogVersion:catalogVersion,manifest:snapshot},'release-R'+selected.releaseId+'.json')">导出发布清单</button><button class="primary" :disabled="busy" @click="exportResources(selected)">导出游戏资源包 ZIP</button><button v-if="busy" class="outline" @click="exportController?.abort()">取消导出</button></div><p v-if="exportStatus" role="status">{{exportStatus}}</p><label class="field">筛选清单<input type="search" v-model="filter" placeholder="名称、ID 或素材摘要"></label>
      <details open><summary>正式关卡顺序（{{snapshot.levels.length}}）</summary><ol class="scroll-list"><li v-for="l in snapshot.levels.filter(l=>matches(l.name+' '+l.levelId))" :key="l.levelId" :value="l.sortOrder">{{l.name}} · V{{l.version}} <code>{{l.levelId}}</code></li></ol></details>
      <details><summary>动物资料版本（{{snapshot.animals.length}}）</summary><ul class="scroll-list"><li v-for="a in snapshot.animals.filter(a=>matches(a.name+' '+a.animalId))" :key="a.animalId">{{a.name}} · V{{a.version}} <code>{{a.animalId}}</code></li></ul></details>
      <details><summary>素材索引（{{snapshot.assets.length}}）</summary><ul class="scroll-list"><li v-for="a in snapshot.assets.filter(a=>matches(a.sha256))" :key="a.sha256">{{a.width}}×{{a.height}} · {{a.bytes}} B · <code>{{a.sha256}}</code></li></ul></details>
    </template><p v-if="error" class="error" role="alert">{{error}}</p>
  </ContentDialog>
  <ContentDialog v-if="modal==='rollback'&&selected" title="回滚线上发布" :busy="busy" @close="modal=null"><p>将线上目录从 R{{catalog.activeReleaseId}} 切换至 R{{selected.releaseId}}。已开始的挑战会继续使用开局版本。</p><p v-if="error" class="error" role="alert">{{error}}</p><div class="actions end"><button class="outline" :disabled="busy" @click="modal=null">取消</button><button class="primary" :disabled="busy" @click="changeRelease">确认回滚 R{{selected.releaseId}}</button></div></ContentDialog>
</template>
