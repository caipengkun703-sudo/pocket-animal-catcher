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
