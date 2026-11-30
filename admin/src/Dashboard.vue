<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { request, RequestError, type Session, type Overview } from './api';
import { sections } from './navigation';
import SymbolIcon from './SymbolIcon.vue';

defineProps<{ session: Session }>();
const emit = defineEmits<{ unauthorized: [] }>();
const overview = ref<Overview | null>(null), loading = ref(false), error = ref('');
const checked = ref('');
const captions:Record<string,string> = {levels:'版本、排序与五槽验证', animals:'分类、资料与图鉴素材', releases:'预览、发布与历史回滚'};
const shortcuts = sections.filter(s => s.id !== 'home');
async function refresh() {
  if (loading.value) return;
  loading.value = true; error.value = '';
  try {
    overview.value = await request<Overview>('admin/overview');
    checked.value = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  } catch (err) {
    overview.value = null;
    if (err instanceof RequestError && err.status === 401) emit('unauthorized');
    else error.value = err instanceof Error ? err.message : '读取连接状态失败。';
  } finally { loading.value = false; }
}
onMounted(refresh);
</script>
<template>
  <section class="panel connection" aria-labelledby="connection-heading">
    <div class="panel-heading"><h2 id="connection-heading">系统连接</h2><button class="text-button" :disabled="loading" @click="refresh"><SymbolIcon name="refresh"/>{{ loading ? '正在检查' : '刷新状态' }}</button></div>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <div v-else-if="overview" class="connections">
      <div><span class="metric-label"><SymbolIcon name="database"/>PostgreSQL</span><strong class="status"><i></i>{{ overview.database === 'connected' ? '已连接' : '状态未知' }}</strong></div>
      <div><span class="metric-label"><SymbolIcon name="levels"/>API 版本</span><strong class="number">v{{ overview.version }}</strong></div>
      <div><span class="metric-label"><SymbolIcon name="clock"/>最近检查</span><strong class="number">{{ checked }}</strong></div>
    </div>
    <p v-else role="status">正在读取服务状态…</p>
  </section>
  <section class="entry-section" aria-labelledby="entries-heading">
    <h2 id="entries-heading">管理入口</h2>
    <div class="entry-grid">
      <a v-for="entry in shortcuts" :key="entry.id" :href="'#/'+entry.id" class="entry">
        <span class="entry-icon"><SymbolIcon :name="entry.icon"/></span><span><strong>{{ entry.name }}</strong><small>{{ entry.id === 'system' ? (session.admin.role === 'admin' ? '会话与操作日志' : '当前会话') : (captions[entry.id] ?? '待开发') }}</small></span><SymbolIcon class="go" name="arrow"/>
      </a>
    </div>
  </section>
</template>
