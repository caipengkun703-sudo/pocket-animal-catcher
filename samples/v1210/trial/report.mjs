import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL(p,import.meta.url));
const data=JSON.parse(read('evidence/browser.json'));
assert.equal(createHash('sha256').update(read('../index.html')).digest('hex'),data.hash);
assert(data.passed&&data.ui.length===60&&data.comparisons.length===10&&Object.keys(data.samples).length===10);
const all=Object.entries(data.samples).sort(([a],[b])=>a.localeCompare(b));
const key=id=>id+' '+JSON.parse(read('../data/new/'+id+'.stats.json')).name;
const size=bytes=>(bytes/1048576).toFixed(2);
const range=v=>Math.min(...v)+'–'+Math.max(...v);
const previous=all.filter(([,s])=>s.measuredBeforeFinalBundle).map(([id])=>id);
const fits=data.comparisons[0].phone.map(s=>s.size);
const unit=u=>Number(u.toFixed(2));
const board=s=>s.logical.map(unit).join(' × ')+' / '+unit(s.unit);
const text=[
 '# 重制验收工具与性能实测',
 '',
 '打开 [独立试玩](../index.html)，在桌面左栏或手机顶部选择样例，点「原版试玩」或「新版试玩」切换，点首排球或按数字键 1 至 4 操作。重来及切换会重置本局。查看右栏或点手机右下「新旧对比」可对照美术、难度、证明和实操。全部资源已内嵌，无需联网或启动服务。',
 '',
 '首次辨识请先打开 [隐藏名称的盲测入口](../index.html#blind)，或在浏览器打开本地 index.html 后在地址末尾添加 #blind 再重新加载。请使用默认缩放，按编号挑选样例。记录动物名称、辨识依据及模糊部位后点「揭晓名称」。隐藏时不会显示名称、类别、正式关号、原画及剪影，仍可试玩新旧两个版本及对照原生与手机尺寸。',
 '',
 '## 测试边界',
 '',
 'Windows 桌面 Chrome '+data.browser+' 无头浏览器，'+data.cpu.trim()+'，手机视口 390 × 844，DPR 2。仅使用桌面浏览器的渲染和输入模拟。iOS、安卓、真机微信帧率、发热、触控密度、真人通关时长均待测。',
 '',
 '试玩直接打包游戏工程的 GameSession、CaptureTimeline、BoardTexture、BallAtlas、webBall 和绑定路径。每次选择只将一个样例放入内存会话，存档写入为空操作，没有微信接口、广告或道具入口。页面策略禁止外部连接。离线验证无外部请求，localStorage 和 sessionStorage 均无写入结果。',
 '',
 previous.length?'先用分关构建实际计时 '+previous.join('、')+'，再在十关总包复查这些关的脚本、界面、媒体、关卡数据和证明。身份哈希排除其他样例行，仅复用完全一致的计时记录。总包重新实测十关选关、手册、触控和尺寸。':'十关均在本次总包中计时。另复查选关、手册、触控和各尺寸几何。',
 '',
 '十个原版关卡均在盲测模式触控首步，对照各自证明核实剩余像素后切回新版。新版十关分三个浏览器进程并行完整回放，最终重查包体、各关脚本及数据指纹和实际视口几何。桌面并行负载可能影响调度与测量值。',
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
 '## 微信布局尺寸对照',
 '',
 '在美术对照中点开尺寸查看器。原生 1∶1 按一个矩阵格对应一个 CSS 像素绘制。手机模式由正式工程 fitPage、webBattleLayout 与 BoardTexture 计算并绘制，独立于试玩操作区。数据按画布宽 × 高 / 单格边长列示，单位为逻辑像素。四组顶部避让与底部安全区依次为 92 / 34、64 / 0、68 / 0、100 / 34，绝对物理尺寸以手机实测为准。',
 '',
 '| 样例 | 原版 390 × 844 | '+fits.map(s=>'新版 '+s.split('·')[0].trim()).join(' | ')+' |',
 '|---|---:|---:|---:|---:|---:|',
 ...data.comparisons.map(c=>'| '+[key(c.id),board(c.phone[0].boards[0]),...c.phone.map(r=>board(r.boards[1]))].join(' | ')+' |'),
 '',
 '原版与新版四种手机规格的完整画布、物理位图以及原生尺寸见 [总包检测记录](evidence/browser.json) 中的 comparisons。程序逐关检查图片解码、原生宽高、模拟手机绘制比例及盲测名称隐藏。20 张原生图与引擎矩阵逐格 RGBA 完全吻合，每张只有六种不透明有效色。下图为 390 × 844 浏览器视口模拟。',
 '',
 ...['R06','R07','R08','R10'].map(id=>'- '+key(id)+'　[尺寸对照上部](evidence/'+id+'-fit.png) · [尺寸对照下部](evidence/'+id+'-fit-new.png)'),
 '',
 '## 高密度画面检查',
 '',
 '另测 360 × 640、375 × 667、393 × 852、430 × 932、820 × 900、1366 × 768 共六个视口，每个视口逐关检查页面尺寸、标题与按钮边界、游戏区域及选择器。单格按设备像素向下取整，宽高使用同一单位。原生像素图无平滑放大，浅色方块使用现有边缘增强。',
 '',
 ...all.map(([id,s])=>'- ['+key(id)+' 手机视口截图](evidence/'+id+'-mobile.png) 在四个额外手机宽度、DPR 1 模拟下单格 '+range(data.ui.filter(u=>u.id===id&&u.width<500).map(u=>u.art.unit))+' CSS px。'),
 '',
 '360 × 640 微信布局模拟中，新版火烈鸟和长颈鹿的单格边长分别为 '+['R10','R06'].map(id=>data.comparisons.find(c=>c.id===id).phone[1].boards[1].unit.toFixed(2)).join('、')+' 逻辑像素。真机请重点检查这两关的长腿、喙、颈部和花纹，再对照横向海豚的吻部和尾鳍、小丑鱼的白条纹。以上为程序对尺寸、比例、边界和操作的检测。物种辨识度还须由未见原画和名称的玩家确认。',
 '',
 '## 可复查记录',
 '',
 '- [总包检测](evidence/browser.json) · [桌面截图](evidence/desktop.png) · [桌面盲测](evidence/blind-desktop.png) · [手机视口盲测](evidence/blind.png)',
 '- '+all.map(([id])=>'['+id+' 逐步检测](evidence/'+id+'.json)').join(' · '),
 '- 总包 SHA-256 '+data.hash,
 '',
 '在完整研发仓库根目录安装锁定依赖并确保已安装 Chrome，运行以下命令可重新构建、按全部十关串行计时并生成报告。',
 '',
 '    node samples/v1210/trial/build.mjs',
 '    node samples/v1210/trial/check.mjs',
 '    node samples/v1210/trial/report.mjs',
 ''
].join('\n');
writeFileSync(new URL('性能报告.md',import.meta.url),text);
