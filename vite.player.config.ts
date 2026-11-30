import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { baselineContentFiles } from './scripts/v0242/baseline-content.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Preserve the original recording bit-for-bit while removing its Base64 expansion from HTML.
function gameMusic(): Plugin {
  const encoded=/src="data:audio\/mpeg;base64,([A-Za-z0-9+/=]+)"/;
  return {
    name:'extract-original-home-music',
    buildStart() {
      const html=readFileSync(new URL('./game/index.html',import.meta.url),'utf8');
      const match=html.match(encoded);
      if(!match)throw Error('Original home music is missing');
      this.emitFile({type:'asset',fileName:'media/home.mp3',source:Buffer.from(match[1],'base64')});
    },
    transformIndexHtml:{order:'post',handler:html=>html.replace(encoded,'src="./media/home.mp3"')}
  };
}

function offlinePlayerShell(bundled: boolean): Plugin {
  return {
    name: 'offline-public-game-shell',
    enforce: 'post',
    async generateBundle(_options, bundle) {
      const names = Object.keys(bundle).sort();
      const digest = createHash('sha256');
      for (const name of names) {
        const item = bundle[name];
        digest.update(name).update(item.type === 'chunk' ? item.code : item.source);
      }
      const cache = digest.digest('hex');
      // Each build installs its HTML and all lazy chunks together. API data has its own verified IndexedDB transaction.
      this.emitFile({type:'asset',fileName:'player-sw.js',source:`
const prefix = 'ac-player-shell:' + self.registration.scope + ':';
const name = prefix + ${JSON.stringify(cache)};
const files = ${JSON.stringify(names)}.map(path => new URL(path, self.registration.scope).href);
const index = new URL('index.html', self.registration.scope).href;
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(name);
  await cache.addAll(files.map(url => new Request(url,{cache:'reload'})));
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => k.startsWith(prefix) && k !== name).map(k => caches.delete(k)));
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
      if (bundled) {
        if(process.env.PLAYER_MODULE_REPORT) {
          const rows = Object.values(bundle).filter(entry=>entry.type==='chunk').flatMap(chunk=>
            Object.entries(chunk.modules).filter(([,info])=>info.renderedLength>0).map(([id,info])=>{
              const name=id.replaceAll('\\','/');
              const projectPath=name.match(/(?:^|\/)((?:packages|game|editor|admin|backend|tests|scripts)\/.+)$/);
              return {chunk:chunk.fileName,module:projectPath?.[1]??name.split('/').at(-1),bytes:info.renderedLength,exports:info.renderedExports};
            })
          );
          writeFileSync(process.env.PLAYER_MODULE_REPORT,JSON.stringify(rows,null,2)+'\n');
        }
        const files = await baselineContentFiles();
        for (const [fileName,source] of files) this.emitFile({type:'asset',fileName,source});
      }
    }
  };
}
export default defineConfig(({mode}) => ({
  root: fileURLToPath(new URL('./game/', import.meta.url)),
  base: './',
  publicDir: false,
  define: { __PUBLIC_PLAYER__: 'true', __ONLINE_PLAYER__: JSON.stringify(mode==='online') },
  plugins: [gameMusic(),offlinePlayerShell(mode!=='online')],
  build: { outDir: fileURLToPath(new URL(mode==='online'?'./online-player-dist/':'./player-dist/', import.meta.url)), emptyOutDir: true }
}));
