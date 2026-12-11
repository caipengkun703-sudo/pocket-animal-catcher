import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';

const [dir,dist]=process.argv.slice(2).map(path=>resolve(path));
const sha=async path=>createHash('sha256').update(await readFile(path)).digest('hex');
const actual=await sha(join(dist,'game.js'));
const sections=[],cases=[];
for(const [normal,route] of [[5,'7-6-5'],[6,'8-7-6']]){
  const read=async kind=>JSON.parse(await readFile(join(dir,kind,route,'record.json'),'utf8'));
  const before=await read('rc2'),after=await read('r1');
  assert(before.passed&&after.passed);
  assert.equal(after.binary.sha256,actual);
  assert.deepEqual(before.states,after.states);
  const movie='r1/'+route+'/'+route+'.mp4';
  assert.equal(await sha(join(dir,movie)),after.movies[0].sha256);
  for(const [kind,rec] of [['rc2',before],['r1',after]]){
    for(const img of rec.screens)assert.equal(await sha(join(dir,kind,route,img.name+'.png')),img.sha256);
  }
  const ff=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=codec_name,width,height,duration','-of','json',join(dir,movie)]));
  const codec=ff.streams[0];
  assert(codec.codec_name==='h264'&&codec.width===390&&codec.height===844);
  const centerError=g=>Math.abs(g.midpoint-195);
  const metrics=after.geometry.map(g=>({visible:g.count,centerSpacingPx:g.centers[1]-g.centers[0],
    slotRadiusPx:g.radii[0],centerErrorPx:centerError(g),spacingErrorPx:g.pitchRange,minClearancePx:g.minClearance}));
  const old=before.geometry[1],current=after.geometry[1];
  assert(before.geometry[1].pitchRange>.1||centerError(before.geometry[1])>.1);
  assert(metrics.every(g=>g.spacingErrorPx<.05&&g.centerErrorPx<.05));
  const meta={normal,route,movie,sha256:after.movies[0].sha256,screenFrames:after.movies[0].frames,duration:Number(codec.duration),
    metrics,intermediateFrames:after.layoutMoves.map(m=>m.intermediateFrames),
    firstLostId:after.movies[0].observations.firstCompleted,
    rc2Intermediate:{visible:old.count,spacingErrorPx:old.pitchRange,centerErrorPx:centerError(old)}};
  cases.push(meta);
  const file='slots-'+current.count+'.png';
  const figure=(kind,label)=>'<figure><figcaption>'+label+'</figcaption><a href="'+kind+'/'+route+'/'+file+'"><img src="'+kind+'/'+route+'/'+file+'" alt="'+label+'"></a></figure>';
  const rows=metrics.map(m=>'<tr><td>'+m.visible+'</td><td>'+m.centerSpacingPx.toFixed(2)+'</td><td>'+m.centerErrorPx.toFixed(2)+'</td><td>'+m.spacingErrorPx.toFixed(2)+'</td></tr>').join('');
  const sequence=after.geometry.map(g=>g.count).join(' → ');
  const balls=normal===5?'先左后右，球 49 先退场。':'先右后左，球 16 先退场。';
  sections.push('<section><h2>'+sequence+'</h2><p>'+balls+' 救援前依次选第 '+after.beforeRescueColumns.join('、')+' 列。救援后选第 '+after.afterRescueColumns.join('、')+' 列。'+(normal===6?'本局先使用增加槽位，道具生效后第六普通槽持续有效。':'')+'</p><video src="'+movie+'" preload="metadata" controls></video><p><a href="'+movie+'">打开原始 MP4</a> · '+meta.duration.toFixed(2)+' 秒 · '+meta.screenFrames+' 张实录帧</p><h3>一颗救援球退场后的同一局面</h3><div class="pair">'+figure('rc2','RC2')+figure('r1','RC2-R1')+'</div><table><thead><tr><th>可见槽位</th><th>相邻圆心距离（px）</th><th>居中偏差（px）</th><th>最大节距差（px）</th></tr></thead><tbody>'+rows+'</tbody></table><p>原始数据 · <a href="rc2/'+route+'/record.json">RC2</a> · <a href="r1/'+route+'/record.json">RC2-R1</a></p></section>');
}
const page='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BUG-002-R1 救援槽位实录</title><style>body{max-width:860px;margin:auto;padding:24px 14px 64px;font:16px/1.7 system-ui,sans-serif;background:#fffdf7;color:#273e39}h2{border-bottom:1px solid #c1d6cf}a{color:#17614e}video{display:block;width:min(390px,100%)}.pair{display:flex;gap:12px}figure{margin:0;min-width:0;flex:1}img{max-width:100%;height:auto}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ccdcd4;padding:6px;text-align:left}</style><h1>救援槽位动态排列实录</h1><p>Windows Chrome 运行微信小游戏实际生产构建，屏幕为 390 × 844 逻辑像素。第 1 关使用隔离测试存档，记录实际触摸、Canvas 画面及运行时队列。测试宿主提供一次广告完整观看回调。两个版本的球 ID、剩余容量和各步队列均已逐项核对。</p>'+sections.join('')+'</html>';
await writeFile(join(dir,'index.html'),page);
await writeFile(join(dir,'verified.json'),JSON.stringify({binarySha256:actual,platform:'Windows Chrome offline wx SDK host',cases},null,2));
console.log(JSON.stringify(cases));
