import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync } from 'node:fs';
const root = dirname(fileURLToPath(import.meta.url));
const metadata = JSON.parse(readFileSync(resolve(root,'package.json'),'utf8'));
const version = metadata.displayVersion ?? metadata.version;
export default defineConfig({
  plugins: [vue(), {
    name: 'external-level-json',
    // Keep the protected legacy HTML byte-identical; publish the current app title.
    transformIndexHtml(html) {
      return html.replace('动物捕捉器 V0.23.0 · 外部关卡客户端', `动物捕捉器 V${version} · 外部关卡客户端`);
    },
    configureServer(server) {
      server.middlewares.use('/levels', (req, res, next) => {
        const file = (req.url || '').split('?')[0].replace(/^\//, '');
        if (!/^(index|level-\d{2})\.json$/.test(file)) return next();
        try { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control','no-store'); res.end(readFileSync(resolve(root, 'levels', file))); }
        catch { res.statusCode = 404; res.end('Level not found'); }
      });
    },
    generateBundle() {
      for (const file of readdirSync(resolve(root, 'levels')).filter(f => f.endsWith('.json'))) {
        this.emitFile({ type: 'asset', fileName: 'levels/' + file, source: readFileSync(resolve(root, 'levels', file)) });
      }
    }
  }],
  build: { rollupOptions: { input: { home: resolve(root,'index.html'), editor: resolve(root,'editor/index.html'), game: resolve(root,'game/index.html') } } },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true }
});
