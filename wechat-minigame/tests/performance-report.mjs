// Rebuild the report from measured data. No generated/assumed phone metrics.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const dir=resolve('docs/v0263/performance'),read=async name=>JSON.parse(await readFile(dir+'/'+name+'.json','utf8'));
const before=await read('before'),after=await read('after'),probe=await read('render-probe');
const crossed=await read('startup-crossover');
assert(crossed.passed&&crossed.pairs.length===12&&crossed.builds.before===before.scriptSha256&&crossed.builds.after===after.scriptSha256);
const fixed=n=>Number(n.toFixed(2));
const mib=n=>n/1048576;
function quantile(a,p){const v=[...a].sort((a,b)=>a-b);return v[Math.max(0,Math.ceil(p*v.length)-1)];}
function stats(a){
  const sorted=[...a].sort((x,y)=>x-y),mid=(sorted.length-1)/2;
  return {n:a.length,median:fixed((sorted[Math.floor(mid)]+sorted[Math.ceil(mid)])/2),
    p95:fixed(quantile(a,.95)),max:fixed(sorted.at(-1))};
}
function summarize(r){
  assert(r.passed&&r.startups.length===7&&r.endurance.length===50&&r.errors.length===0);
  const frames=r.animation.flatMap(x=>x.frames),intervals=r.animation.flatMap(x=>x.frames.slice(1).map((v,i)=>v.stamp-x.frames[i].stamp));
  const heapRow=x=>({round:x.round,pre:mib(x.before.usedSize),post:mib(x.after.usedSize),engineHeap:mib(x.after.embedderHeapUsedSize),backing:mib(x.after.backingStorageSize),...x.dom,...x.counters});
  return {cold:stats(r.startups.map(x=>x.cold.htmlToHomeMs)),warm:stats(r.startups.map(x=>x.warm.htmlToHomeMs)),
    coldScript:stats(r.startups.map(x=>x.cold.scriptToHomeMs)),warmScript:stats(r.startups.map(x=>x.warm.scriptToHomeMs)),
    firstArt:stats(r.startups.map(x=>x.cold.firstArtMs)),resume:stats(r.startups.map(x=>x.resumeMs)),
    coldPaints:r.startups.map(x=>x.cold.initialPaints),coldReads:stats(r.startups.map(x=>x.cold.storageReadMs)),
    coldImages:r.startups.map(x=>x.cold.imageObjects),coldAudio:r.startups.map(x=>x.cold.audioContexts),
    coldSubpackages:r.startups.map(x=>x.cold.subpackages),
    gameFrames:frames.length,fps:fixed(1000*intervals.length/intervals.reduce((a,b)=>a+b,0)),intervals:stats(intervals),
    above33:intervals.filter(x=>x>33.34).length,callback:stats(frames.map(x=>x.duration)),
    touch:stats(r.animation.flatMap(x=>x.touches)),heap:r.heap.map(heapRow),idleDraws:r.idleDraws};
}
const a=summarize(before),b=summarize(after);
const paired={};
for(const [name,group,metric] of [
  ['navHead','nav','toScriptTag'],['navHome','nav','toHome'],['tagToHome','nav','tagToHome'],
  ['navArt','nav','toFirstArt'],['scriptLoad','nav','scriptDuration'],['scriptEndToHome','nav','responseEndToHome'],
  ['preloadedToHome','isolated','parseToHomeMs'],['preloadedAndInit','isolated','parseAndInitMs']]){
  const pairs=crossed.pairs.filter(p=>[p.before[group][metric],p.after[group][metric]].every(Number.isFinite));
  if(pairs.length)paired[name]={n:pairs.length,before:stats(pairs.map(p=>p.before[group][metric])),
    after:stats(pairs.map(p=>p.after[group][metric])),pairedChange:stats(pairs.map(p=>p.after[group][metric]-p.before[group][metric]))};
}
await writeFile(dir+'/summary.json',JSON.stringify({baseline:a,candidate:b,crossover:paired},null,2)+'\n');
const line=(label,x,y,unit='ms')=>'| '+label+' | '+x+' | '+y+' | '+unit+' |';
const table=(x,y)=>'| 指标 | V0.26.2.1 | V0.26.3 | 单位 |\n|---|---:|---:|---|\n'+[
  ...[['冷启动至首页绘出','cold'],['同页重载至首页绘出','warm'],['冷启动脚本标签至首页绘出','coldScript'],['同页重载脚本标签至首页绘出','warmScript'],['冷启动首张美术绘制','firstArt'],['前台恢复至首次重绘','resume']].map(([name,key])=>line(name+'（中位数 / P95）',x[key].median+' / '+x[key].p95,y[key].median+' / '+y[key].p95)),
  line('冷启动首页绘制次数（逐轮）',x.coldPaints.join('、'),y.coldPaints.join('、'),'次'),
  line('采集的游戏动画绘制回调',x.gameFrames,y.gameFrames,'帧'),
  line('活跃动画绘制频率',x.fps,y.fps,'帧/秒'),
  line('帧间隔中位数 / P95',x.intervals.median+' / '+x.intervals.p95,y.intervals.median+' / '+y.intervals.p95),
  line('超过33.34ms的帧间隔',x.above33+' / '+x.intervals.n,y.above33+' / '+y.intervals.n,'次'),
  line('动画帧回调 JS 耗时中位数 / P95',x.callback.median+' / '+x.callback.p95,y.callback.median+' / '+y.callback.p95),
  line('触摸结束回调耗时中位数 / P95',x.touch.median+' / '+x.touch.p95,y.touch.median+' / '+y.touch.p95),
  line('回首页静置350ms期间多余绘制',x.idleDraws,y.idleDraws,'次')
].join('\n');
const end=b.heap.at(-1),h5=b.heap.find(x=>x.round===5);
const env=after.environment;
const report=`# 微信小游戏启动、吸附动画与连续50局测量

## 测试条件

实测机为 ${env.cpu.trim()}、${fixed(env.systemRAM/2**30)} GiB RAM、Windows ${env.os.split(' ')[1]}，本机 Chrome ${env.browser} 无头模式。Canvas 2D 和触摸事件使用实际浏览器。微信的资源、音频、存储及生命周期接口通过本地测试宿主映射。视口 390×844，DPR 2，CPU 无节流；所有包在本地，禁用 HTTP 网络。原始时间窗为 ${before.started} 至 ${before.ended}（基线）和 ${after.started} 至 ${after.ended}（候选），均为 UTC。

每个版本独立启动7个全新 Chrome 进程和空存档，各测一次冷启动、一次保留同源存档和缓存的页面重载，以及一次后台返回。起点为本地 HTML 导航时间原点；首页标记为 Canvas 首次绘出“开始捕捉”。另记从加载 game.js 的脚本标签到同一标记的耗时。冷启动不包含 Chrome 进程启动、设备冷启动、微信登录或首次下载，系统文件缓存未经清空。前台恢复测量包含等待下一次绘制的调度时间，浏览器刷新节拍会影响结果。

## 启动与绘制实测

${table(a,b)}

每次新启动仅创建 ${b.coldImages.join('/')} 个图片对象，音频对象为 ${b.coldAudio.join('/')} 个，分包请求次数为 ${b.coldSubpackages.map(x=>x.length).join('/')}。冷启动同步读取本地存储的合计耗时中位数为 ${a.coldReads.median} → ${b.coldReads.median} ms。旧版启动已延迟加载图鉴和声音，基线发现的额外工作集中于完整关卡对象初始化以及尺寸设置后重复请求首页重绘。

首组实测的最终版本整页冷启动中位数变化 ${fixed(b.cold.median-a.cold.median)} ms，暖重载中位数变化 ${fixed(b.warm.median-a.warm.median)} ms。移除尺寸初始化时多余的帧请求后，冷启动绘制次数仍受宿主分派的 resize 及图片加载事件影响。

在全量回归发现通用 GameView 的可变队列兼容问题后，增加了不可变快照的显式接入条件，并使用最终修复版本重新采集本报告全部新版数据。首个优化候选的冷启动中位数 193.1 ms、暖重载 13.4 ms、稳定绘制回调 142.41 帧/秒，仅作为过程留档。 [中间构建原始数据](intermediate-52429b35.json)

## 跨版本交替启动复核

为了解前述冷启动波动，额外测量12个独立 Chrome 进程。每个进程内两个版本分别使用全新的页面、存储和浏览器上下文，奇数轮先测旧版，偶数轮先测新版。每个版本先加载完整本地脚本资源，再在另一个空白上下文中将已读入内存的同一份真实 game.js 同步插入页面，单独计量脚本解析执行、存档初始化及首帧绘制。这项已读入内存的测量不包含资源下载与读取。表中“成对变化”为同一进程中新减旧的差值中位数，可与分别计算的两列中位数之差不同。

| 指标 | 旧版中位数 ms | 新版中位数 ms | 成对变化 ms | 对数 |
|---|---:|---:|---:|---:|
${[['游戏脚本标签前的页面准备','navHead'],['完整页面至首页','navHome'],['脚本标签至首页','tagToHome'],['完整页面至首张美术','navArt'],['脚本请求持续时间','scriptLoad'],['脚本响应结束至首页','scriptEndToHome'],['已读入内存的脚本插入至首页','preloadedToHome'],['已读入内存的脚本解析及启动总计','preloadedAndInit']].filter(([,k])=>paired[k]).map(([label,k])=>{const p=paired[k];return '| '+[label,p.before.median,p.after.median,p.pairedChange.median,p.n].join(' | ')+' |';}).join('\n')}

两个版本第1关的初始画面用相同视口、真实触摸及同一截图格式记录，PNG 字节 SHA-256 ${crossed.screens.before===crossed.screens.after?'一致':'不同，可查看截图对照'}。 [旧版画面](before-first-battle.png) · [新版画面](after-first-battle.png) · [交叉对照原始数据](startup-crossover.json)

独立进程原始样本与交替运行样本的整页启动耗时分布不同。宿主准备阶段自身有显著波动，首轮实测也出现性能退步；这些数据不足以宣称微信真机冷启动已改善。每组中位数为排序后的中间观测值（偶数时取中心两项均值），P95 使用最近秩。文件协议未提供的 Resource Timing 字段在原始数据中保留为空。

参与全部测量的 game.js SHA-256 为旧版 \`${before.scriptSha256}\`、新版 \`${after.scriptSha256}\`。

每版本在五局中各通过真实触摸快速选取第1关前七个合法队首球，共35次。原始记录包含每次回调的时标、耗时和列号。绘制频率 = 各段有效动画帧间隔数总和 / 各段时间跨度总和。不跨局拼接间隔，不统计没有动画时的空闲时间，不把分数当作显示器实际呈现帧数。JS 回调耗时包含主线程指令发出时间，GPU 合成、屏幕显示和手机热降频未计入。测试机与桌面刷新节拍只适用于本次模拟。7次启动和5次动画样本不足以证明所有设备的性能增幅，保留全部原始离散值。

## 连续50局

每个版本另开一个浏览器，保持同一页面和同一玩家存储，实际触控进入第1关、选球、点击首页并确认退出，重复50次。前5局等七次选取产生的吸附结束；后45局两次选取后立即退出，覆盖吸附中断。游戏引擎对每次命中的选取提交状态，并逐局核对队列变化、50个唯一会话及互不重复的退出结算、体力5。此项覆盖连续重玩和中断，不等于完整通关50次。中间不重载页面。每5局记录浏览器 CDP 的 \`getHeapUsage\`，先读自然状态，再显式 GC 后读取保留堆；浏览器原生和 GPU 总内存无法由该接口测全。记录微信接口跨平台封装实际建立的音频及图片对象数，及页面 DOM 监听数。

| 完成局数 | 基线 GC 后 JS 堆 MiB | 新版 GC 前 / 后 JS 堆 MiB | 新版 DOM 节点 / 监听数 | 新版存档 UTF-16 字符数 | 新版存活音频 / 累计离屏面 | 退出后未完成帧请求 |
|---:|---:|---:|---:|---:|---:|---:|
${b.heap.map((x,i)=>'| '+[x.round,fixed(a.heap[i].post),fixed(x.pre)+' / '+fixed(x.post),x.nodes+' / '+x.jsEventListeners,x.storedUTF16Chars,(x.audioCreated-x.audioDestroyed)+' / '+x.offscreenSurfacesCreated,x.framePending].join(' | ')+' |').join('\n')}

候选50局后仍有 ${end.documents} 份文档、${end.platformSubscriptions} 个平台事件订阅、${end.settlements} 条结算记录和 ${end.framePending} 个等待绘制的帧回调。GC 后 JS 堆第5局至第50局净变化 ${fixed(end.post-h5.post)} MiB；同期间本地存档增加 ${end.storedUTF16Chars-h5.storedUTF16Chars} 个 UTF-16 字符，包含业务要求保存的历史。50局内未出现页面异常或挑战崩溃，GC 后堆仍可能增长，这个结果不能排除长期泄漏。

## 优化依据与回归

60帧、12颗可见球的固定棋盘实测，旧渲染器调用选取规则 ${probe.before.initialSelectReads} 次，新版 ${probe.after.initialSelectReads} 次。切换随手拿或切换到新回合，各重新查询 ${probe.after.grabSelectReads}、${probe.after.stateSelectReads} 次。此项为规则调用计数夹具。新版把棋盘、队列投影、槽位布局复用于相同状态；起飞、新回合及撤销会重新生成必要的表示。每颗像素的起点、落点、剩余容量和音效时刻仍由同一时间线驱动。

新版释放战斗纹理后两个离屏面的像素尺寸为 ${probe.after.afterRelease.map(a=>a.join('×')).join('、')}，再次入场重建所需纹理。画布 resize 只在尺寸变化时重设底层像素，列表的多个拖动事件合并到同一次绘制。专项用例覆盖快照复用、新起飞与撤销的失效、可变棋盘传入、资源回收以及切换道具后的操作许可。

## 复查方法

在完整工程根目录执行以下命令，旧版参数指向保留的 V0.26.2.1 工程。脚本使用本机安装的 Google Chrome。

\`\`\`powershell
node wechat-minigame/tests/performance.mjs before D:/AnimalCatcher/v0262.1-diagonal/wechat-minigame/dist
node wechat-minigame/tests/performance.mjs after D:/AnimalCatcher/v0263/wechat-minigame/dist
node wechat-minigame/tests/render-probe.mjs D:/AnimalCatcher/v0262.1-diagonal D:/AnimalCatcher/v0263
node wechat-minigame/tests/startup-crossover.mjs D:/AnimalCatcher/v0262.1-diagonal/wechat-minigame/dist D:/AnimalCatcher/v0263/wechat-minigame/dist
node wechat-minigame/tests/performance-report.mjs
node --test tests/wechat-v0263-render.test.mjs tests/wechat-capture-timeline.test.mjs
\`\`\`

本机实测见 [before.json](before.json)、[after.json](after.json)、[summary.json](summary.json) 和 [render-probe.json](render-probe.json)。真机冷/热启动、手机物理帧率、微信进程内存、6槽/救援飞行在低端手机上的帧率和系统音频中断效果均待设备实测。
`;
await writeFile(dir+'/README.md',report);
console.log(table(a,b));
