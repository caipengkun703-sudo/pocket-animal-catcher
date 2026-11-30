import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

function offlinePlayerShell(): Plugin {
  return {
    name: 'offline-public-game-shell',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const names = Object.keys(bundle).sort();
      const digest = createHash('sha256');
      for (const name of names) {
        const item = bundle[name];
        digest.update(name).update(item.type === 'chunk' ? item.code : item.source);
      }
      const cache = 'ac-public-player-shell-' + digest.digest('hex');
      // Each build installs its HTML and all lazy chunks together. API data has its own verified IndexedDB transaction.
      this.emitFile({type:'asset',fileName:'player-sw.js',source:`
const name = ${JSON.stringify(cache)};
const files = ${JSON.stringify(names)}.map(path => new URL(path, self.registration.scope).href);
const index = new URL('index.html', self.registration.scope).href;
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(name);
  await cache.addAll(files.map(url => new Request(url,{cache:'reload'})));
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => k.startsWith('ac-public-player-shell-') && k !== name).map(k => caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if(event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const root = self.registration.scope;
  const path = url.origin + url.pathname;
  const key = (event.request.mode === 'navigate' && (path === root || path === index)) ? index : path;
  if (!files.includes(key)) return;
  event.respondWith(caches.open(name).then(async cache => (await cache.match(key)) || fetch(event.request)));
});
`});
    }
  };
}
export default defineConfig({
  root: fileURLToPath(new URL('./game/', import.meta.url)),
  base: '/play/',
  publicDir: false,
  define: { __ONLINE_PLAYER__: 'true' },
  plugins: [offlinePlayerShell()],
  build: { outDir: fileURLToPath(new URL('./player-dist/', import.meta.url)), emptyOutDir: true }
});
