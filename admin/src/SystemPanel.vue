<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { request, RequestError, type Session, type AuditEntry } from './api';
import SymbolIcon from './SymbolIcon.vue';
const props = defineProps<{ session: Session }>();
const emit = defineEmits<{ unauthorized: [] }>();
const entries = ref<AuditEntry[]>([]), error = ref(''), busy = ref(false);
async function loadAudit() {
  if (props.session.admin.role !== 'admin' || busy.value) return;
  busy.value = true; error.value = '';
  try { entries.value = (await request<{entries: AuditEntry[]}>('admin/audit')).entries; }
  catch (err) {
    entries.value = [];
    if (err instanceof RequestError && err.status === 401) emit('unauthorized');
    else error.value = err instanceof Error ? err.message : '加载操作日志失败。';
  } finally { busy.value = false; }
}
function localTime(value: string) {
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}
onMounted(loadAudit);
</script>
<template>
  <section class="panel system-account">
    <h2>当前会话</h2>
    <dl><div><dt>账号</dt><dd>{{ session.admin.username }}</dd></div><div><dt>角色</dt><dd>{{ session.admin.role === 'admin' ? '管理员' : '只读用户' }}</dd></div></dl>
    <a href="/api/openapi.json" target="_blank" rel="noopener" class="text-button"><SymbolIcon name="book"/>查看 API 文档</a>
    <a href="/api/content/openapi.json" target="_blank" rel="noopener" class="text-button"><SymbolIcon name="book"/>内容与发布 API 文档</a>
  </section>
  <section v-if="session.admin.role === 'admin'" class="panel audit">
    <div class="panel-heading"><h2>最近操作日志</h2><button class="text-button" :disabled="busy" @click="loadAudit"><SymbolIcon name="refresh"/>刷新日志</button></div>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <p v-else-if="busy" role="status">正在读取操作日志…</p>
    <p v-else-if="entries.length===0">暂无操作记录。</p>
    <div v-else class="table-scroll" tabindex="0" aria-label="操作日志表"><table><thead><tr><th>时间（本地）</th><th>操作</th><th>请求 ID</th></tr></thead><tbody>
      <tr v-for="entry in entries" :key="entry.id"><td>{{ localTime(entry.createdAt) }}</td><td>{{ entry.action }}</td><td>{{ entry.requestId || '—' }}</td></tr>
    </tbody></table></div>
  </section>
</template>
