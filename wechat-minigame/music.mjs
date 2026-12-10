import {readFile} from 'node:fs/promises';

export async function musicFiles(){
  const html=await readFile(new URL('../game/index.html',import.meta.url),'utf8');
  const tag=html.match(/<audio\s+id="homeBgm"[^>]*>/)?.[0];
  const encoded=tag?.match(/src="data:audio\/mpeg;base64,([^"]+)"/)?.[1];
  if(!encoded)throw Error('未找到原版首页背景音乐');
  return new Map([
    ['assets/audio/home.mp3',Buffer.from(encoded,'base64')],
    ['assets/audio/battle.mp3',await readFile(new URL('./music/battle.mp3',import.meta.url))]
  ]);
}

/** The native player shares one original web BGM across home and battle. Historical
 * musicFiles() above is retained for the V0.26.1 regression fixtures. */
export async function playerAudioFiles(){
  const html=await readFile(new URL('../game/index.html',import.meta.url),'utf8');
  const encoded=html.match(/<audio\s+id="homeBgm"[^>]*src="data:audio\/mpeg;base64,([^"]+)"/)?.[1];
  if(!encoded)throw Error('未找到正式网页原始背景音乐');
  const assets=new Map([['assets/audio/home.mp3',Buffer.from(encoded,'base64')]]);
  const root=new URL('./music/web-cues/',import.meta.url);
  const {recipeSha256,files}=JSON.parse(await readFile(new URL('manifest.json',root),'utf8'));
  const {createHash}=await import('node:crypto');
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  const js=await readFile(new URL('../game/game.js',import.meta.url),'utf8');
  const recipe=js.slice(js.indexOf('function tone('),js.indexOf('const feedback='));
  if(hash(recipe)!==recipeSha256)throw Error('网页音效已变更，请运行 node wechat-minigame/music/render-web-cues.mjs');
  const mixed=new URL('./music/leveled-cues/',import.meta.url);
  const manifest=JSON.parse(await readFile(new URL('manifest.json',mixed),'utf8'));
  for(const [name,info] of Object.entries(files)){
    const bytes=await readFile(new URL(name+'.mp3',root));
    if(hash(bytes)!==info.sha256)throw Error('音效资源不完整 '+name);
    const clip=await readFile(new URL(name+'.mp3',mixed)),levels=manifest[name];
    if(levels?.before.sha256!==info.sha256||levels.after.sha256!==hash(clip))throw Error('响度校准素材不匹配 '+name);
    if(name==='win'){
      const source=new URL('./music/pixel-magic/',import.meta.url);
      const run=await readFile(new URL('victory_pixel_magic_runtime.mp3',source));
      const q=JSON.parse(await readFile(new URL('quality.json',source),'utf8'));
      if(hash(run)!==q.sha256['victory_pixel_magic_runtime.mp3'])throw Error('像素魔法音效不完整');
      assets.set('assets/audio/sfx/win.mp3',run);
    }else assets.set('assets/audio/sfx/'+name+'.mp3',clip);
  }
  return assets;
}
