import {fullGalleryContentFiles} from './scripts/cartoon-gallery/content.mjs';
import {GAME_VERSION} from './game/web-version.mjs';
import {stageContentFiles} from './scripts/v0251/player-content.mjs';
import {playerRulesPlugin} from './scripts/v0250/web-rules.mjs';
import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { playerContentFiles } from './scripts/v0243/player-content.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Preserve the original recording bit-for-bit while removing its Base64 expansion from HTML.
function gameMusic(version: string): Plugin {
  const encoded=/src="data:audio\/mpeg;base64,([A-Za-z0-9+/=]+)"/;
  return {
    name:'extract-original-home-music',
    buildStart() {
      const html=readFileSync(new URL('./game/index.html',import.meta.url),'utf8');
      const match=html.match(encoded);
      if(!match)throw Error('Original home music is missing');
      this.emitFile({type:'asset',fileName:'media/home.mp3',source:Buffer.from(match[1],'base64')});
    },
    transformIndexHtml:{order:'post',handler:html=>html.replace(/<title>动物捕捉器 V[\d.]+<\/title>/, `<title>动物捕捉器 V${version}</title>`).replace(encoded,'src="./media/home.mp3"').replace('id="homeBgm" loop preload="auto"','id="homeBgm" loop preload="none"')}
  };
}

function offlinePlayerShell(bundled: boolean, stage: boolean, gallery?: typeof stageContentFiles): Plugin {
  return {
    name: 'offline-public-game-shell',
    enforce: 'post',
    generateBundle:{order:'post',async handler(_options,bundle) {
      const names = Object.keys(bundle).sort();
      const digest = createHash('sha256');
      for (const name of names) {
        const item = bundle[name];
        digest.update(name).update(item.type === 'chunk' ? item.code : item.source);
      }
      const cache = digest.update('web-shell-0.25.0-v1').digest('hex');
      // Each build installs its HTML and all lazy chunks together. API data has its own verified IndexedDB transaction.
      this.emitFile({type:'asset',fileName:'player-sw.js',source:`
const prefix = 'ac-player-shell:' + self.registration.scope + ':';
const name = prefix + ${JSON.stringify(cache)};
const checks = ${JSON.stringify(names.map(name=>{const item=bundle[name];return createHash('sha256').update(item.type==='chunk'?item.code:item.source).digest('hex');}))};
const files = ${JSON.stringify(names)}.map(path => new URL(path, self.registration.scope).href);
const index = new URL('index.html', self.registration.scope).href;
self.addEventListener('install', event => event.waitUntil((async () => {
  const verified=await Promise.all(files.map(async(url,i)=>{
      const response=await fetch(url,{cache:'reload'});
      if(!response.ok)throw Error('shell request failed');
      const hash=await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer());
      if(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')!==checks[i])throw Error('shell integrity failed');
      return [url,response];
    }));
  const cache=await caches.open(name);
  await Promise.all(verified.map(([url,response])=>cache.put(url,response)));
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => k.startsWith(prefix) && k !== name).slice(0,-1).map(k => caches.delete(k)));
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
        this.emitFile({type:'asset',fileName:'_headers',source:'/*\n  Cache-Control: no-cache\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n'});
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
        const files = gallery ? await gallery() : stage ? await stageContentFiles() : await fullGalleryContentFiles(playerContentFiles);
        for (const [fileName,source] of files) this.emitFile({type:'asset',fileName,source});
      }
    }}
  };
}
export function createPlayerConfig(mode: string, gallery?: typeof stageContentFiles) { return {
  root: fileURLToPath(new URL('./game/', import.meta.url)),
  base: './',
  publicDir: false,
  define: { __STAGE_PREVIEW__: JSON.stringify(mode==='stage1' || !!gallery), __PUBLIC_PLAYER__: 'true', __ONLINE_PLAYER__: JSON.stringify(mode==='online') },
  plugins: [playerRulesPlugin(),gameMusic(gallery?'0.25.1 动物图鉴':mode==='stage1'?'0.25.1 阶段一':GAME_VERSION),offlinePlayerShell(mode!=='online',mode==='stage1',gallery)],
  build: { outDir: fileURLToPath(new URL(gallery?'./gallery-dist/':mode==='online'?'./online-player-dist/':mode==='stage1'?'./stage1-dist/':'./player-dist/', import.meta.url)), emptyOutDir: true }
}; }
export default defineConfig(({mode})=>createPlayerConfig(mode));
