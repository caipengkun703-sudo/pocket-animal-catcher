import {readFile,writeFile} from 'node:fs/promises';
const folder=new URL('../../docs/v0238/mobile/',import.meta.url);
const r=JSON.parse(await readFile(new URL('results.json',folder),'utf8')),env=r.environment;
const grid=(labels,rows)=>['| '+labels.join(' | ')+' |','| '+labels.map(()=>'---').join(' | ')+' |',...rows.map(row=>'| '+row.join(' | ')+' |')].join('\n');
const sizeTable=grid(['CSS 视口','画布边长','队列下缘','横向溢出','操作区交叠或遮挡','截图'],
 r.layouts.map(g=>[g.size.join('×'),g.metrics.board.width.toFixed(0)+' px',g.metrics.queue.bottom.toFixed(1)+' px',
 g.metrics.horizontalOverflow?'有':'无',g.metrics.overlaps.length+g.metrics.covered.length,'[查看](official-'+g.size.join('x')+'.png)']));
const intro='# 移动端布局与触摸操作\n\nWindows Chrome '+env.browser+' 实际启动'+(env.bundle==='development'?'开发预览':'生产构建 '+env.bundle)+'，使用移动视口、DPR '+env.devicePixelRatio+' 和触屏事件。验收地址为 '+env.origin+'。此次没有使用实体手机。\n\n';
const mobile=intro+sizeTable+'\n\n每种尺寸从首页进入正式百关第一关，触摸已证明路径的第一个球，将实际消除量与共享引擎比对。检查普通槽位、四个道具、背包和四列三排队列的位置，并从屏幕中心逐项命中检测。五个尺寸在本次测试中都无横向滚动，操作后视口缩放倍率均为 1。\n\n'+
 '在 375×667 视口注入 20 px 顶部与 14 px 底部安全区，量得主操作面上边距 '+r.lifecycle.safePadding+'。局中把浏览器导航至编辑器再返回，Chrome 报告 '+r.lifecycle.lifecycleEvents.map(e=>e.type==='visibilitychange'?e.visibility:e.type).join(' → ')+'。返回页面使用原挑战会话，矩阵相同，变更为 430×932 后还能继续选择。另在 360×640 检查复活后的双救援槽、普通槽及队列。\n\n'+
 '四次连续真实触摸在 '+r.fiveBalls.burstMs+' ms 内提交。选择第五颗球后同时观察到 '+r.fiveBalls.trace.peak+' 颗球吸附、'+r.fiveBalls.trace.peakParticles+' 个在途像素。'+r.fiveBalls.trace.visibleParticles+' 次飞行对应 '+r.fiveBalls.trace.distinctPixels+' 个不同像素。另一个绑定救援夹具实测复活 '+r.rescue.revives+' 次后，救援球与普通球同时飞行，终局两个救援槽均释放。跨尺寸调整后仅保留一层绑定连线。捕捉网跨越动态绑定阈值时，动画中提交的绑定、队列与稳定后的实机矩阵一致。另在六颗球的专项夹具中延长送球动画至 750 ms，五个物理槽位仍在展示时预点第六颗，释放后自动重新校验并入槽，六像素各消除一次。\n\n'+
 '在正式第一关以 '+r.firstCapture.steps+' 步完成无道具、无救援通关，首次动物解锁面板展示成功。待救援、复活后通关、[放弃后失败](failure.json)及首次捕捉弹窗的所有可见按钮均在 360×640 和 390×844 复核边界、互不重叠且中心可触摸。浏览器记录了通关及解锁的实际 Web Audio 音符调度，并验证音乐、音效开关可独立操作。实际扬声器听感和实体手机振动强度未测。\n\n'+
 '[首次捕捉画面](first-capture.png) · [五球同时吸附](five-concurrent.png) · [绑定连线](binding-pair.png) · [待救援](rescue-offer.png) · [救援双槽](rescue-slots.png) · [复活通关](rescue-win.png) · [最终失败](final-failure.png) · [原始观测](results.json)\n';
const frames=[...r.layouts.map(g=>[g.size.join('×')+' 正式关首次选球',g.trace]),['360×640 五球并行',r.fiveBalls.trace],['360×640 救援区混合吸附',r.rescue.trace]];
const perf='# 浏览器帧间隔与并行吸附\n\n实测环境为 '+env.os+'、'+env.cpu.trim()+'、'+env.logicalProcessors+' 个逻辑处理器、主机内存约 '+env.memoryGiB+' GiB。Chrome '+env.browser+'，图形渲染器为 '+env.renderer+'。DPR '+env.devicePixelRatio+'，启用触屏模拟，未启用 CPU 限速。\n\n'+
grid(['场景','观测时长 ms','帧间隔数','平均 rAF 次/秒','P50 ms','P95 ms','最长 ms','超过 50 ms','像素粒子峰值'],frames.map(([k,t])=>[k,t.sampledMs,t.frames,t.meanFps,t.p50FrameMs,t.p95FrameMs,t.maxFrameMs,t.over50ms,t.peakParticles]))+
 '\n\n每个场景单次采样，记录相邻 requestAnimationFrame 回调的时间差和同时存在的真实像素飞行节点。P50 与 P95 取升序样本的对应位置；平均频率等于帧间隔数量除以观测秒数。五个正式关样本包含选球、动画与稳定结算。五球与救援样本也包含交互等待、截图和到达通关弹窗的时间，后者开启了诊断输出。回调频率反映本机浏览器调度，不能据此推断手机帧率、GPU 呈现帧率、功耗或发热。\n\n'+
 '每颗球独立播放最多两条飞行轨迹，共享上限为 12 个像素粒子。每条轨迹仅使用一个 DOM 节点，沿曲线飞至自己的精灵球。减少动态效果开启后直接更新容量。吸附和命中共用 130 ms 的音效间隔。\n\n'+
 '[浏览器原始记录与具体设备信息](results.json) · [场景截图与操作记录](mobile.md)\n';
await writeFile(new URL('mobile.md',folder),mobile);
await writeFile(new URL('performance.md',folder),perf);

