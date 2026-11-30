<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import fox from '../../assets/animal-library/forest/animal-forest-001/large.png';
import { request, RequestError, type Session } from './api';
import { currentSection, sections } from './navigation';
import Dashboard from './Dashboard.vue';
import SystemPanel from './SystemPanel.vue';
import ContentWorkspace from './ContentWorkspace.vue';
import './catalog.css';
import SymbolIcon from './SymbolIcon.vue';

const section = ref(currentSection());
const selected = computed(() => sections.find(item => item.id === section.value)!);
const session = ref<Session | null>(null);
const initializing = ref(true), unavailable = ref(false);
const username = ref(''), password = ref(''), busy = ref(false), message = ref('');
const mobileMenu = ref(false);
let revision = 0;
let broadcast: BroadcastChannel | undefined;

function clearSession() {
  session.value = null;
  password.value = '';
  mobileMenu.value = false;
}
function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : '请求失败，请重试。';
}
function expire() {
  revision++;
  clearSession();
  message.value = '会话已过期，请重新登录。';
}
async function verify() {
  if (busy.value) return;
  const id = ++revision;
  if (!session.value) initializing.value = true;
  try {
    const authenticated = await request<Session>('auth/me');
    if (revision !== id) return;
    unavailable.value = false;
    session.value = authenticated;
    message.value = '';
  } catch (err) {
    if (id !== revision) return;
    const hadSession = Boolean(session.value);
    clearSession();
    unavailable.value = !(err instanceof RequestError && err.status === 401);
    message.value = unavailable.value ? errorMessage(err) : hadSession ? '会话已过期，请重新登录。' : '';
  } finally {
    if (id === revision) initializing.value = false;
  }
}
async function login() {
  if (busy.value) return;
  revision++;
  busy.value = true;
  message.value = '';
  try {
    session.value = await request<Session>('auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.value.trim(), password: password.value })
    });
    username.value = '';
    broadcast?.postMessage('changed');
  } catch (err) { message.value = errorMessage(err); }
  finally { password.value = ''; busy.value = false; }
}
async function logout() {
  if (busy.value || !session.value) return;
  revision++;
  busy.value = true;
  message.value = '';
  try {
    await request('auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': session.value.csrfToken } });
  } catch (err) {
    if (!(err instanceof RequestError && err.status === 401)) {
      message.value = errorMessage(err);
      busy.value = false;
      return;
    }
  }
  clearSession();
  location.hash = '/home';
  busy.value = false;
  broadcast?.postMessage('changed');
}
function navigate() {
  section.value = currentSection();
  mobileMenu.value = false;
  message.value = '';
  if (session.value) void verify();
}
function resume() {
  if (document.visibilityState === 'visible' && session.value) void verify();
}
function restore(event: PageTransitionEvent) {
  if (event.persisted) void verify();
}
function escapeMenu(event: KeyboardEvent) {
  if (event.key === 'Escape') mobileMenu.value = false;
}
onMounted(() => {
  if ('BroadcastChannel' in window) {
    broadcast = new BroadcastChannel('ac-admin-session');
    broadcast.onmessage = () => { void verify(); };
  }
  window.addEventListener('hashchange', navigate);
  window.addEventListener('pageshow', restore);
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('keydown', escapeMenu);
  void verify();
});
onBeforeUnmount(() => {
  revision++;
  broadcast?.close();
  window.removeEventListener('hashchange', navigate);
  window.removeEventListener('pageshow', restore);
  document.removeEventListener('visibilitychange', resume);
  window.removeEventListener('keydown', escapeMenu);
});
</script>

<template>
  <div v-if="initializing || unavailable" class="splash">
    <span class="brand-icon" aria-hidden="true"></span>
    <p role="status">{{ initializing ? '正在检查登录状态…' : message }}</p>
    <button v-if="!initializing" class="primary" @click="verify">重新连接</button>
  </div>
  <div v-else-if="!session" class="login-page">
    <div class="login-brand"><span class="brand-icon" aria-hidden="true"></span>动物捕捉器</div>
    <main class="login-card">
      <figure class="login-art">
        <img :src="fox" alt="动物图鉴中的赤狐像素画">
        <figcaption><span>森林动物</span><strong>赤狐</strong><small>图鉴编号 026</small></figcaption>
      </figure>
      <section class="login-form">
        <p class="kicker">运营管理后台</p>
        <h1>管理员登录</h1>
        <form @submit.prevent="login">
          <label for="username">管理员账号</label>
          <input id="username" v-model="username" name="username" autocomplete="username" required autocapitalize="none" spellcheck="false">
          <label for="password">密码</label>
          <input id="password" v-model="password" type="password" name="password" autocomplete="current-password" required>
          <p v-if="message" role="alert" class="error">{{ message }}</p>
          <button class="primary" type="submit" :disabled="busy">{{ busy ? '正在登录…' : '登录后台' }}<SymbolIcon name="arrow"/></button>
        </form>
      </section>
    </main>
  </div>
  <div v-else class="shell">
    <a class="skip-link" href="#workspace" @click.prevent="($refs.workspace as HTMLElement)?.focus()">跳到内容</a>
    <div class="mobile-bar">
      <button class="quiet" aria-label="打开导航" :aria-expanded="mobileMenu" aria-controls="main-navigation" @click="mobileMenu = !mobileMenu"><SymbolIcon name="menu"/></button>
      <span>动物捕捉器</span><span class="brand-icon tiny" aria-hidden="true"></span>
    </div>
    <button v-if="mobileMenu" class="scrim" aria-label="关闭导航" @click="mobileMenu=false"></button>
    <aside id="main-navigation" class="sidebar" :class="{ shown: mobileMenu }">
      <a class="brand" href="#/home" aria-label="动物捕捉器后台首页" @click="mobileMenu=false"><span class="brand-icon" aria-hidden="true"></span><span><strong>动物捕捉器</strong><small>运营管理后台</small></span></a>
      <nav aria-label="主导航">
        <a v-for="item in sections" :key="item.id" :href="'#/'+item.id" :aria-current="item.id===section ? 'page' : undefined" @click="mobileMenu=false">
          <SymbolIcon :name="item.icon"/><span>{{ item.name }}</span>
        </a>
      </nav>
      <div class="account">
        <div class="account-info"><span class="avatar"><SymbolIcon name="players"/></span><span><strong>{{ session.admin.username }}</strong><small>{{ session.admin.role === 'admin' ? '管理员' : '只读用户' }}</small></span></div>
        <button class="exit" :disabled="busy" @click="logout"><SymbolIcon name="exit"/>退出登录</button>
      </div>
    </aside>
    <main id="workspace" ref="workspace" tabindex="-1" class="workspace">
      <div class="crumb"><span>运营管理后台</span><SymbolIcon name="arrow"/><span>{{ selected.name }}</span></div>
      <h1>{{ selected.name }}</h1>
      <p v-if="message" class="error" role="alert">{{ message }}</p>
      <Dashboard v-if="section === 'home'" :key="session.admin.id" :session="session" @unauthorized="expire"/>
      <SystemPanel v-else-if="section === 'system'" :key="session.admin.id + session.admin.role" :session="session" @unauthorized="expire"/>
      <ContentWorkspace v-else-if="['levels','animals','releases'].includes(section)" :key="session.admin.id" :section="section" :session="session" @unauthorized="expire"/>
      <section v-else class="panel empty">
        <span class="empty-icon"><SymbolIcon :name="selected.icon"/></span>
        <h2>{{ selected.name }}待开发</h2>
        <p>此版本已预留管理入口。</p>
        <a class="outline" href="#/home">返回后台首页</a>
      </section>
    </main>
  </div>
</template>
