<script setup lang="ts">
import { computed,ref,watch } from 'vue';
import { assetUrl,type Animal,type Catalog,type Save } from './content';
import type { Session } from './api';
import AnimalDetail from './AnimalDetail.vue';
const props=defineProps<{catalog:Catalog;session:Session;save:Save}>();
const emit=defineEmits<{unauthorized:[]}>();
const q=ref(''),category=ref(''),selected=ref<Animal|null>(null),page=ref(1),notice=ref('');
const counts=computed(()=>new Map(props.catalog.animals.map(a=>[a.animalId,props.catalog.levels.filter(l=>l.animalId===a.animalId).length])));
const names=computed(()=>new Map(props.catalog.categories.map(c=>[c.categoryId,c.name])));
const visible=computed(()=>props.catalog.animals.filter(a=>(!category.value||a.categoryId===category.value)&&
  (a.name+' '+String(a.displayNumber).padStart(3,'0')+' '+a.animalId).toLowerCase().includes(q.value.trim().toLowerCase())).sort((a,b)=>a.sortOrder-b.sortOrder||a.displayNumber-b.displayNumber));
const size=15,pages=computed(()=>Math.max(1,Math.ceil(visible.value.length/size)));
watch([q,category],()=>page.value=1);watch(pages,n=>page.value=Math.min(page.value,n));
</script>
<template>
<div class="section-head"><div><h2>动物资料库</h2><span class="hint">{{catalog.animals.length}} 种动物 · {{catalog.categories.length}} 个分类</span></div><label class="field">搜索动物<input type="search" v-model="q" placeholder="名称、图鉴编号或 ID"></label></div>
<div class="segments" aria-label="动物分类"><button :aria-pressed="!category" @click="category=''">全部动物</button><button v-for="c in catalog.categories" :key="c.categoryId" :aria-pressed="category===c.categoryId" @click="category=c.categoryId">{{c.name}}</button></div>
<p v-if="notice" class="success-msg" role="status">{{notice}}</p>
<div class="animal-grid"><button v-for="a in visible.slice((page-1)*size,page*size)" :key="a.animalId" class="animal-card" :aria-label="'查看'+a.name+'资料'" @click="selected=a;notice=''">
  <span class="animal-art"><img :src="assetUrl(a.assets.collection)" :alt="a.name+' 图鉴图'" loading="lazy"><span>{{String(a.displayNumber).padStart(3,'0')}}</span></span>
  <span class="animal-label"><strong>{{a.name}}</strong><span class="pill" :class="{off:!a.enabled}">{{a.enabled?'启用':'停用'}}</span></span><small>{{names.get(a.categoryId)}} · {{counts.get(a.animalId)}} 个关联关卡 · V{{a.version}}</small>
</button></div>
<p v-if="!visible.length" class="no-results">没有符合条件的动物。</p>
<div class="pager"><span>共 {{visible.length}} 种动物</span><button class="outline" :disabled="page<=1" @click="page--">上一页</button><span>{{page}} / {{pages}}</span><button class="outline" :disabled="page>=pages" @click="page++">下一页</button></div>
<AnimalDetail v-if="selected" :animal="selected" :catalog="catalog" :session="session" :save="save" @unauthorized="emit('unauthorized')" @close="selected=null" @done="message=>{selected=null;notice=message;}"/>
</template>
