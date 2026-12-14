import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL(p,import.meta.url));
const data=JSON.parse(read('evidence/browser.json'));
assert.equal(createHash('sha256').update(read('../index.html')).digest('hex'),data.hash);
assert(data.passed&&data.ui.length===30);
const all=Object.entries(data.samples).sort(([a],[b])=>a.localeCompare(b));
const key=id=>id+' '+JSON.parse(read('../data/'+id+'.json')).name;
const size=bytes=>(bytes/1048576).toFixed(2);
const range=v=>Math.min(...v)+'–'+Math.max(...v);
const previous=all.filter(([,s])=>s.measuredBeforeFinalBundle).map(([id])=>id);
const text=[
 '# 独立试玩与性能验证',
 '',
 '打开 [index.html](../index.html) 直接选样例。点击第一排或使用数字键 1 至 4。手机可从右下角打开观察手册。切换样例或重来会清除本局记录。全部资源已内嵌，无需联网或启动服务。',
 '',
 '## 测试边界',
 '',
 'Windows 桌面 '+data.browser+' 无头浏览器，'+data.cpu+'，手机视口 390 × 844，DPR 2。仅使用桌面浏览器的渲染和输入模拟。iOS、安卓、真机微信帧率、发热、触控密度、真人通关时长均待测。',
 '',
 '试玩直接打包游戏工程的 GameSession、CaptureTimeline、BoardTexture、BallAtlas、webBall 和绑定路径。每次选择只将一个样例放入内存会话，存档写入为空操作，没有微信接口、广告或道具入口。页面策略禁止外部连接。离线验证无外部请求，localStorage 和 sessionStorage 均无写入结果。',
 '',
 previous.length?'先用分关构建实际计时 '+previous.join('、')+'，再在五关总包复查这些关的脚本、界面、媒体、关卡数据和证明。身份哈希排除其他样例行，仅复用完全一致的计时记录。其余样例直接在总包计时。总包重新实测五关选关、手册、触控和尺寸。':'五关均在本次总包中计时。另复查选关、手册、触控和各尺寸几何。',
 '',
 '## 自动操作通关',
 '',
 '在公开选球按钮上按五槽无道具证明点击。相邻点击间隔至少 105 毫秒，只在当前列可选且有足够真实空槽时提交。未加速动画，每个像素按 180 毫秒直线飞行。每步比较引擎移出球 ID 及剩余像素，检查满槽拦截和最终结果。用时自首次有效操作至最后退场，未包括玩家思考。',
 '',
 '| 样例 | 原生宽 × 高 | 有效像素 | 显示宽 × 高（CSS px） | 单格（CSS px） | 球数 | 步数 | 余像素 | 用时（秒） |',
 '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
 ...all.map(([id,s])=>'| '+[key(id),s.geometry.width+' × '+s.geometry.height,s.pixels,s.geometry.board.w+' × '+s.geometry.board.h,s.geometry.unit,s.ballCount,s.steps,s.left,(s.elapsedMs/1000).toFixed(2)].join(' | ')+' |'),
 '',
 '## 初始化、并行与绘制',
 '',
 '初始化是内存会话创建及进入关卡 7 次的中位数。求解时间来自对应队列实测。浏览器帧频为全局回放期间的 requestAnimationFrame 回调频率，反映桌面调度，不等于真机帧率。动画间隔只计活跃帧，并行帧要求同一帧至少两颗球正在接收飞行色块。绘制计时记录同步提交耗时，不包括 GPU 合成。',
 '',
 '| 样例 | 初始化 ms | 求解 ms | 帧频 Hz | 活跃间隔 P95 ms | 并行间隔 P95 ms | 绘制 P95 ms | 并行峰值球数 | 并行绘制帧数 |',
 '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
 ...all.map(([id,s])=>'| '+[key(id),s.initMedianMs,s.solverMs.toFixed(2),s.rafHz,s.activeP95Ms.toFixed(2),s.parallelP95Ms.toFixed(2),s.submittedPaintP95Ms,s.maxSimultaneousTargets,s.parallelPaintCount].join(' | ')+' |'),
 '',
 '## JS 堆（MiB）',
 '',
 'Chrome DevTools Protocol 读取 JS 数据堆，用例前和结算后显式回收。运行峰值为页面 performance.memory 近似采样，未测量 GPU、图片解码、系统音频等原生内存。单次通关的堆差值不能排除长时间运行时的泄漏。',
 '',
 '| 样例 | 开始前 | 运行峰值约 | 结算 | 回收后 | 净变化 |',
 '|---|---:|---:|---:|---:|---:|',
 ...all.map(([id,s])=>'| '+[key(id),size(s.jsHeap.before),size(s.peakPageHeapApprox),size(s.jsHeap.settled),size(s.jsHeap.collected),size(s.jsHeap.delta)].join(' | ')+' |'),
 '',
 '## 高密度画面检查',
 '',
 '另测 360 × 640、375 × 667、393 × 852、430 × 932、820 × 900、1366 × 768 共六个视口，每个视口逐关检查页面尺寸、标题与按钮边界、游戏区域及选择器。单格按设备像素向下取整，宽高使用同一单位。原生像素图无平滑放大，浅色方块使用现有边缘增强。',
 '',
 ...all.slice(3).map(([id,s])=>'- ['+key(id)+' 手机视口截图](evidence/'+id+'-mobile.png) 在四个额外手机宽度、DPR 1 模拟下单格 '+range(data.ui.filter(u=>u.id===id&&u.width<500).map(u=>u.art.unit))+' CSS px。'),
 '',
 '请重点检查小屏幕上的螳螂花瓣轮廓、霸王龙手臂与尾部，以及高频并行吸附时的底部颜色区分。如果真机难辨，建议优先减少透明空列或缩短横向矩阵，保留方块正方形比例与现有边缘增强。S05 接近千格，未以 1000 格整做真机压力结论。',
 '',
 '## 可复查记录',
 '',
 '- [总包检测](evidence/browser.json) · [桌面截图](evidence/desktop.png)',
 '- '+all.map(([id])=>'['+id+' 逐步检测](evidence/'+id+'.json)').join(' · '),
 '- 总包 SHA-256 '+data.hash,
 '',
 '在完整研发仓库根目录安装锁定依赖并确保已安装 Chrome，运行以下命令可重新构建、按全部五关串行计时并生成报告。',
 '',
 '    node samples/v120/trial/build.mjs',
 '    node samples/v120/trial/check.mjs',
 '    node samples/v120/trial/report.mjs',
 ''
].join('\n');
writeFileSync(new URL('性能报告.md',import.meta.url),text);

