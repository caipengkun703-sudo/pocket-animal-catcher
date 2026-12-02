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
      const galleryRoot = 'assets/cartoon-gallery/';
      const catalogBytes = readFileSync(resolve(root,galleryRoot,'catalog.json'));
      const gallery = JSON.parse(catalogBytes.toString('utf8'));
      this.emitFile({type:'asset',fileName:galleryRoot+'catalog.json',source:catalogBytes});
      for(const animal of gallery.animals)for(const role of ['collection','silhouette']){
        const path=animal.assets[role].path;
        if(!/^animal-[a-z]+-\d{3}\/(collection|silhouette)\.webp$/.test(path))throw Error('图鉴素材路径无效');
        this.emitFile({type:'asset',fileName:galleryRoot+path,source:readFileSync(resolve(root,galleryRoot,path))});
      }
      const artRoot = 'assets/animal-library/';
      const manifestBytes = readFileSync(resolve(root,artRoot,'manifest.json'));
      const manifest = JSON.parse(manifestBytes.toString('utf8')) as {animals:{files:Record<string,string>}[]};
      this.emitFile({type:'asset',fileName:artRoot+'manifest.json',source:manifestBytes});
      for (const animal of manifest.animals) for (const file of Object.values(animal.files)) {
        if(!/^[a-z0-9-]+\/[a-z0-9-]+\/[a-z]+\.(png|json)$/.test(file)) throw Error('素材清单路径无效：'+file);
        this.emitFile({type:'asset',fileName:artRoot+file,source:readFileSync(resolve(root,artRoot,file))});
      }
      for (const file of readdirSync(resolve(root, 'levels')).filter(f => f.endsWith('.json'))) {
        this.emitFile({ type: 'asset', fileName: 'levels/' + file, source: readFileSync(resolve(root, 'levels', file)) });
      }
    }
  }],
  build: { rollupOptions: { input: { home: resolve(root,'index.html'), editor: resolve(root,'editor/index.html'), game: resolve(root,'game/index.html') } } },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true }
});
