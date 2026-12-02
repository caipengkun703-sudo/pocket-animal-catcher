// Re-render the released webpage's actual tone functions with Chromium's Web Audio implementation.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const source = await readFile(new URL('../../game/game.js', import.meta.url), 'utf8');
const start = source.indexOf('function tone('), end = source.indexOf('const feedback=', start);
if (start < 0 || end <= start) throw Error('The reference audio functions have changed.');
const recipe = source.slice(start, end);
const events = [...recipe.matchAll(/case '([^']+)':/g)].map(m => m[1]);
const folder = new URL('./web-cues/', import.meta.url);
await mkdir(folder, {recursive:true});
const browser = await chromium.launch({channel:'chrome'});
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const files = {};
try {
  const page = await browser.newPage();
  for (const event of events) {
    const fractions = ['suck', 'hit'].includes(event) ? [.12,.5,.88] : [.5];
    for (const [i, variation] of fractions.entries()) {
      const name = event + (fractions.length > 1 ? '-' + (i+1) : '');
      const samples = await page.evaluate(async ({event, variation, recipe}) => {
        const rate = 44100;
        const ctx = new OfflineAudioContext(1, Math.ceil(1.15*rate), rate);
        const gain = ctx.createGain(), compressor = ctx.createDynamicsCompressor();
        gain.gain.value = .65;
        gain.connect(compressor); compressor.connect(ctx.destination);
        const math = Object.create(Math); math.random = () => variation;
        const run = new Function('audioCtx','audioBus','soundOn','Math', recipe+';return playGameTone;');
        run(ctx,gain,true,math)(event);
        const buffer = (await ctx.startRendering()).getChannelData(0);
        // Preserve the original leading silence, including the delayed unlock jingle.
        let last = buffer.length-1;
        while (last > 0 && Math.abs(buffer[last]) < .000005) last--;
        if (!last) throw Error('Silent rendered cue: ' + event);
        return Array.from(buffer.subarray(0, Math.min(buffer.length,last+Math.round(.03*rate))), number => Math.round(Math.max(-1,Math.min(1,number))*32767));
      }, {event,variation,recipe});
      const pcm = Buffer.alloc(samples.length*2);
      samples.forEach((v,n) => pcm.writeInt16LE(v,n*2));
      const file = new URL(name+'.mp3', folder);
      const encoded=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','s16le','-ar','44100','-ac','1','-i','pipe:0','-map_metadata','-1','-codec:a','libmp3lame','-b:a','96k', fileURLToPath(file)],{input:pcm});
      if (encoded.error || encoded.status!==0) throw encoded.error || Error(encoded.stderr.toString());
      files[name] = {event, variation:fractions.length>1?variation:null, samples:samples.length, sha256:hash(await readFile(file))};
    }
  }
  await writeFile(new URL('manifest.json',folder),JSON.stringify({recipeSha256:hash(recipe),rate:44100,engine:browser.version(),files},null,2)+'\n');
  console.log('Rendered '+Object.keys(files).length+' audio files from '+events.length+' original webpage cues.');
} finally { await browser.close(); }
