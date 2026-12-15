from size import *
from statistics import median
R=out/'reports'
f=load(R/'perf.json')
b=load(R/'browser.json')
p=load(R/'platform.json')
assert b['passed'] and f['passed'] and f['distinctThumbnails']==210
assert len(load(R/'detail-check.json')['details'])==210
assert len(f['cold'])==7 and len(f['switches'])==70
def mib(v): return f"{v/1048576:.2f}"
def nums(values): return (median(values),sorted(values)[math.ceil(.95*len(values))-1],max(values))
def perf(source):
    cold=nums([x['end'] for x in source['cold']])
    warm=nums([x['ms'] for x in source['switches']])
    return cold,warm
def values(d): return ' | '.join(f"{v:.1f}" for v in d)
def perfline(title,data):
    a,b=perf(data)
    return f"| {title} | {values(a)} | {values(b)} | {mib(data['memory'][10]['ws'])} |"
def allrows():
    for label,x in zip(['首页首批']+[f"第 {i} 轮" for i in range(1,11)]+['显式回收后'],f['memory']):
        yield f"| {label} | {mib(x['ws'])} | {mib(x['private'])} | {mib(x['JSHeapUsedSize'])} | {x['loaded']} |"
def pct(i):return f'{100*i:.1f}%'
def table():
    for name,kind,k in [('高清原画','hd','hd'),('未解锁剪影','shadow','shadow'),('七座浮岛','island','islands')]:
        values=[x for x in media if x['kind']==kind]
        v=sum(x['bytes'] for x in values)
        yield f"| {name} | {len(values)} | {counts[k]:,} | {mib(counts[k])} | {v:,} | {mib(v)} |"
    yield f"| 原生像素图 | 210 | {counts['pixel']:,} | {mib(counts['pixel'])} | 另存 | 由关卡矩阵绘制 |"
def estimates():
    for g in m['scenes']:
        k='album-'+g['id']
        yield f"| {g['name']} | {k} | {sum(row[0]==k for row in mapping)} | {totals[k]:,} | {mib(totals[k])} |"
def times():
    for g in m['scenes']:
        v=[i['ms'] for i in f['switches'] if i['id']==g['id']]
        yield f"| {g['name']} | {len(v)} | {median(v):.1f} | {max(v):.1f} |"
mem=f['memory']
a1,a2=perf(f)
text=f"""# 微信资源、包体与图鉴性能

**建议采用主包加七个普通分包。** 保留 512 像素原画和剪影运行副本，列表小图在微信端按需从运行副本生成，避免每张图都带两种尺寸。用 V1.1.0 现有目录替换图鉴资源后静态估算主包 {mib(primary)} MiB、总量 {mib(proposed)} MiB。当前仍是独立图鉴，未修改任何生产分包，也未进行微信编译、上传或真机性能测试。

## 1　冻结文件和运行副本

MiB 按 1,048,576 字节计算。体积均为文件字节数，不含文件系统簇开销。验收 ZIP 还含母版、预览图及报告，不能用于判断微信包大小。

| 类型 | 张数 | 冻结原件字节 | 原件 MiB | 运行字节 | 运行 MiB |
|---|---:|---:|---:|---:|---:|
{chr(10).join(table())}

全部 637 张原件共 **{sum(counts.values()):,} 字节（{mib(sum(counts.values()))} MiB）**。图鉴及浮岛 427 张运行图共 {vol:,} 字节（{mib(vol)} MiB），较同范围原件减小 {pct(1-vol/(sum(counts.values())-counts['pixel']))}。独立验收页另有 420 张 208 像素卡片图，共 {small:,} 字节（{mib(small)} MiB）。两种尺寸合计 {mib(vol+small)} MiB。页面沿用天空、图册两张现有界面图，另计 106,154 字节。

- 210 张高清原画中有 181 张使用 WebP 质量 96，5 张使用质量 100，24 张使用无损编码。210 张剪影全部无损。旧五岛沿用原 WebP，两座新增 PNG 浮岛生成质量 96 的独立 WebP 副本。文件路径和校验值见[高清副本明细](runtime.json)和[卡片明细](thumbs.json)。
- 逐像素检查 427 个输出的透明度，原件与运行文件的透明度差异为零。对可见区和半透明边缘分别计算每通道的均方根误差。以透明度加权 RGB 色差，相当于在同一不透明背景上合成后比较，取值范围 0–255。高清副本中各图的最高均方根误差为 {max(t['rms'] for t in media):.3f}，半透明边缘最高为 {max(t['edgeRms'] for t in media):.3f}。超过 4.0 或 4.2 的转更高质量或无损。这是本轮筛查条件，不能替代美术评价。卡片图独立缩小，原画与对应剪影的 208 像素透明度完全一致。
- [原件与运行资源对照](../quality.html)可切换浅色与深色底。抽看边缘均方根误差最高的[加拉帕戈斯象龟](../screens/edge.png)，深色底下未观察到明显杂边。未逐张进行手机肉眼对照，仍须检查微信解码后的色彩和边缘。

## 2　独立浏览器离线实测

{f['platform']}，{f['cpu'].strip()}，Chrome {f['browser']} 无头模式，390 × 844 逻辑像素，设备像素比 1。浏览器禁网，直接读取本地解压目录。每次首次打开使用新浏览器上下文，计算导航开始到首屏及预取行图片解码完成后再经过两次动画帧回调的时间。操作系统文件缓存未清空，不代表首次下载或真实手机冷启动。分类切换从触发标签起按同样解码口径计时。P95 取升序后第 ⌈0.95n⌉ 个样本，样本量为 7 时等于最大值。

| 测试实现 | 首开中位 ms | P95 | 最慢 | 切换中位 ms | P95 | 最慢 | 10 轮后工作集 MiB |
|---|---:|---:|---:|---:|---:|---:|---:|
{perfline('直接用高清图',load(R/'perf-hd-list.json'))}
{perfline('独立小图',load(R/'perf-thumbs-no-cache.json'))}
{perfline('小图按需复用，交付版',f)}

首开 7 次，切换 70 次。交付版首屏载入 18 张小图和图册图标，按可见图片的宽 × 高 × 4 估算 {mib(f['cold'][0]['decodedBytes'])} MiB，不含 CSS 天空背景、显存和浏览器缓存。未解码全部高清动物。每组测试有操作系统和进程调度波动，不能用一次峰值判定差异。

| 目标分类 | 切换次数 | 中位 ms | 最慢 ms |
|---|---:|---:|---:|
{chr(10).join(times())}

每轮依次浏览七类，每类翻到 25%、50%、75% 和底部，打开最后一个动物的详情后关闭。交付版共观察到 210 个不同卡片文件、280 次滚动、70 次详情开关。列表只挂载可视区域及前后一行，按 animalId 复用已看过的小图。切换模拟存档时清空缓存。若浏览全部 210 种，保留的小图解码像素上界约为 {mib(210*208*208*4)} MiB，不含浏览器开销。

| 采样点 | 工作集 MiB | 进程私有字节 MiB | JS 堆已用 MiB | 页面带源图片 |
|---|---:|---:|---:|---:|
{chr(10).join(allrows())}

采集浏览器专用的 {mem[0]['n']} 个渲染进程总工作集与私有内存，JavaScript 堆单独通过 CDP 读取。工作集包含浏览器及共享页，不能直接视为图鉴独占内存，也没有覆盖全部 GPU 开销。第 5 到第 10 轮工作集仍增加 {mib(mem[10]['ws']-mem[5]['ws'])} MiB，增长放缓。第 10 轮后单独请求一次垃圾回收，仅用于诊断，页面正常运行没有强制回收。短时测试不能排除长时内存风险。[原始数据](perf.json) · [高清列表参照](perf-hd-list.json) · [小图未复用参照](perf-thumbs-no-cache.json)

## 3　微信分包预算

{p[0]['checked'][:10]} 重新读取[微信小游戏分包说明]({p[0]['url']})和[官方加载接口]({p[1]['url']})，两次均为 HTTP 200，[保存了页面摘要](platform.json)。官方标示主包与单个独立分包各限 4M，主包及全部分包合计 30M，普通分包未设单包大小上限。估算余量采用更保守的 4,000,000 与 30,000,000 字节。正式数值由开发者工具在集成后复核。

1. 只读统计稳定版 wechat-upload，剔除原十个图鉴分包，保留主目录及其余资源共 {mainbytes:,} 字节，含开发者工具配置文件。原小鸡、赤狐、狮子三个首包动物的六张图共 {sum(replace.values()):,} 字节，在预算中按运行副本 {totals['main']:,} 字节替换。五座既有浮岛共 {sizes['retainedIslands']:,} 字节已包含在主包，逐一比对摘要后只计一次。主包估计 {primary:,} 字节，剩余 {4_000_000-primary:,} 字节。
2. 七个普通分包按分类键分组。每张高清图及每张剪影只放一处，新增浮岛随分类包，前三类已放入主包的动物不再重复存放。详见[427 项装配清单](package-plan.csv)。

| 分类场景 | 建议普通分包 | 资源文件数 | 字节 | MiB |
|---|---|---:|---:|---:|
{chr(10).join(estimates())}

3. 主包加七个普通分包预计 {proposed:,} 字节，总量余量 {30_000_000-proposed:,} 字节。若将全部 420 张网页小图也装入，估计 {proposed+small:,} 字节，余量仅 {30_000_000-proposed-small:,} 字节，故不推荐。预算没有计入新增关卡编码、运行时索引、代码变化、包入口和平台处理差异。[实测与估算原始值](size.json)
4. 正式集成时重新生成单一 ID 注册表，编码和资源加载沿用现有 WebP 文件处理链路。关卡像素从原关卡矩阵绘制。若主包不足，优先把不影响首页的分类浮岛随类迁移，禁止重复打包。若总包不足，先核对重复资源和冗余索引，重新执行透明度和边缘复检后再考虑调节编码，严禁直接降低母版质量。

## 4　Stage5 加载顺序与验收

- 启动只读本地进度和主包必需资源。赤狐和默认岛随主包。用户打开图鉴后才请求当前类的普通分包，按包名合并并发请求，同一时刻只让一个新分类加载。切换分类增加请求序号，旧回调可缓存资源，不能改写当前面板。
- 由 wx.loadSubpackage 加载已打包的本地资源。首次取得尚未安装的微信分包可能需要网络，不能保证全新设备离线可看全部图片。无自建服务器或远程图片地址。已可用的包和主包可独立读取。断网且缺包时保留进度与返回操作，提供重新加载入口，禁止用占位图冒充原画或改变解锁。
- 卡片优先加载屏幕内和下一行，首轮每帧最多派发两项解码，使用离屏画布生成 208 像素小图，按动物 ID、锁定状态与资源哈希区分。建议微信端先试 24 张小图的最近使用缓存，约 {mib(24*208*208*4)} MiB。只保留当前详情和下一张高清图，每张约 1 MiB。浮岛只驻留当前一张，切换后释放旧引用。退出图鉴、收到内存警告时清缓存，禁止持久化到玩家存档。
- 验证低内存 Android 和 iOS 的透明 WebP 解码，冷热启动与重复进出、断网及缓存失效、快速滑动、授权或广告返回后 UI 恢复。若目标基础库无法保证透明 WebP 正确显示，须用独立兼容变体重算包体。未实测前不可声称微信性能、离线可用性或包体审核通过。
"""
(R/'performance.md').write_text(text,'utf8')
print(a1,a2)
