<script setup lang="ts">
import { computed,ref,watch } from 'vue';
import { type Catalog,type LevelRow,type Save,errorText,sortedLevels,stateLabel } from './content';
import type {Session} from './api';
import PixelBoard from './PixelBoard.vue';
import ContentDialog from './ContentDialog.vue';
import LevelDetail from './LevelDetail.vue';
import LevelImport from './LevelImport.vue';
const props=defineProps<{catalog:Catalog;session:Session;save:Save}>();
const emit=defineEmits<{unauthorized:[]}>();
const q=ref(''),category=ref(''),difficulty=ref(''),status=ref(''),page=ref(1);
const action=ref<'order'|'enable'|'import'|'detail'|null>(null),selected=ref<LevelRow|null>(null),rev=ref(0),position=ref(1),busy=ref(false),err=ref(''),notice=ref('');
const all=computed(()=>sortedLevels(props.catalog)),animals=computed(()=>new Map(props.catalog.animals.map(a=>[a.animalId,a])));
const ratings=computed(()=>[...new Set(all.value.map(r=>r.rating||'未评级'))]);
const filtered=computed(()=>all.value.filter(r=>{
  const a=animals.value.get(r.animalId);
  return (!category.value||a?.categoryId===category.value)&&(!difficulty.value||(r.rating||'未评级')===difficulty.value)&&(!status.value||stateLabel(r)===status.value)&&
    (r.levelId+' '+r.name+' '+(a?.name??'')).toLowerCase().includes(q.value.trim().toLowerCase());
}));
const size=12,pages=computed(()=>Math.max(1,Math.ceil(filtered.value.length/size)));
const visible=computed(()=>filtered.value.slice((page.value-1)*size,page.value*size));
watch([q,category,difficulty,status],()=>page.value=1);watch(pages,n=>page.value=Math.min(page.value,n));
function open(kind:typeof action.value,row:LevelRow|null=null){
  action.value=kind;selected.value=row;rev.value=props.catalog.revision;err.value='';notice.value='';
  if(row)position.value=all.value.findIndex(x=>x.levelId===row.levelId)+1;
}
function done(message:string){action.value=null;notice.value=message;}
async function confirm(){
  const row=selected.value;if(!row||busy.value)return;busy.value=true;err.value='';
  try{
    if(action.value==='order'){
      if(!Number.isInteger(position.value)||position.value<1||position.value>all.value.length)throw Error('请输入目录内的有效位置。');
      const levelIds=all.value.map(a=>a.levelId).filter(id=>id!==row.levelId);levelIds.splice(position.value-1,0,row.levelId);
      await props.save('levels/order',{levelIds},rev.value);done('已调整工作目录排序。');
    }else{
      await props.save('levels/configure',{levelId:row.levelId,enabled:!row.enabled},rev.value);
      done(row.enabled?'已设为停用，发布后从线上目录移除。':'已启用，发布后进入线上目录。');
    }
  }catch(e){err.value=errorText(e);}finally{busy.value=false;}
}
</script>
<template>
  <div class="section-head"><div><h2>正式关卡目录</h2><span class="hint">{{all.length}} 关 · {{catalog.animals.length}} 种动物</span></div>
  <button v-if="session.admin.role==='admin'" class="primary" @click="open('import')">导入关卡</button></div>
  <div class="filters"><label class="field search">搜索关卡<input v-model="q" type="search" placeholder="动物名称、关卡名称或稳定 ID"></label>
    <label class="field">动物分类<select v-model="category"><option value="">全部分类</option><option v-for="c in catalog.categories" :key="c.categoryId" :value="c.categoryId">{{c.name}}</option></select></label>
    <label class="field">难度<select v-model="difficulty"><option value="">全部难度</option><option v-for="r in ratings" :key="r">{{r}}</option></select></label>
    <label class="field">发布状态<select v-model="status"><option value="">全部状态</option><option v-for="s in ['已发布','待更新','待发布','待停用','未上架']" :key="s">{{s}}</option></select></label></div>
  <p v-if="notice" class="success-msg" role="status">{{notice}}</p>
  <div class="content-table table-scroll"><table aria-label="正式关卡表"><thead><tr><th>顺序</th><th>关卡 / 动物</th><th>像素 / 球数</th><th>难度</th><th>五槽验证</th><th>发布状态</th><th>操作</th></tr></thead><tbody>
    <tr v-for="row in visible" :key="row.levelId"><td><span class="ordinal">{{String(row.sortOrder).padStart(3,'0')}}</span></td>
      <td><button class="table-name" @click="open('detail',row)"><PixelBoard :pixels="row.thumbnailPixels" :label="row.name+' 缩略图'"/><span><strong>{{row.name}}</strong><small>{{animals.get(row.animalId)?.name}} · {{row.levelId}}</small></span></button></td>
      <td>{{row.pixels}} <span class="muted">/</span> {{row.balls}}</td><td><b>{{row.score??'—'}}</b> <small>{{row.rating||'未评级'}}</small></td>
      <td><span class="pill" :class="{off:!row.verified}">{{row.verified?'已验证':'待验证'}}</span></td><td><span>{{stateLabel(row)}}</span><small class="block">{{row.publishedVersion==null?'线上 —':'线上 V'+row.publishedVersion}} · 工作 V{{row.version}}</small></td>
      <td><div class="row-actions"><button class="text-button" @click="open('detail',row)">详情</button><template v-if="session.admin.role==='admin'"><button class="text-button" @click="open('order',row)">排序</button><button class="text-button" @click="open('enable',row)">{{row.enabled?'停用':'启用'}}</button></template></div></td>
    </tr></tbody></table><p v-if="!visible.length" class="no-results">没有符合条件的关卡。</p></div>
  <div class="pager"><span>共 {{filtered.length}} 关</span><button class="outline" :disabled="page<=1" @click="page--">上一页</button><span>{{page}} / {{pages}}</span><button class="outline" :disabled="page>=pages" @click="page++">下一页</button></div>
  <LevelImport v-if="action==='import'" :catalog="catalog" :save="save" @close="action=null" @done="done"/>
  <LevelDetail v-if="action==='detail'&&selected" :row="selected" :catalog="catalog" :session="session" :save="save" @done="done" @close="action=null" @unauthorized="emit('unauthorized')"/>
  <ContentDialog v-if="selected && (action==='order'||action==='enable')" :title="action==='order'?'调整关卡顺序':selected.enabled?'停用关卡':'启用关卡'" :busy="busy" @close="action=null">
    <h3>{{selected.name}}</h3><code>{{selected.levelId}}</code>
    <label v-if="action==='order'" class="field">目标位置<input type="number" min="1" :max="all.length" v-model.number="position"></label>
    <p class="hint">此操作更新工作目录，下次正式发布后生效。</p>
    <p v-if="err" role="alert" class="error">{{err}}</p>
    <div class="actions end"><button class="outline" :disabled="busy" @click="action=null">取消</button><button class="primary" :disabled="busy" @click="confirm">{{action==='order'?'保存顺序':selected.enabled?'确认停用':'确认启用'}}</button></div>
  </ContentDialog>
</template>
