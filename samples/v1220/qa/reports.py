"""Regenerate the human review sheets and read-only performance summary from frozen evidence."""
from pathlib import Path
import hashlib, json, statistics, csv
root=Path(__file__).resolve().parents[1]
def j(path):return json.loads((root/path).read_text('utf-8'))
def csvout(name,rows):
    with (root/name).open('w',encoding='utf-8-sig',newline='') as f:
        csv.writer(f).writerows(rows)
def save(name,items): (root/name).write_text('\n'.join(items)+'\n',encoding='utf-8')
def sha(name):return hashlib.sha256((root/name).read_bytes()).hexdigest()
report=j('analysis/REPORT.json')
stats=report['records']
perf=j('trial/evidence/browser.json')
assert sha('index.html')==perf['hash']
art={r['id']:r for i in range(1,6) for r in j(f'qa/Batch0{i}.json')}
wx=j('wx/desktop-checks.json')['rows']
assert len(wx)==1250 and len(art)==len(stats)==125
cells={(r['id'],r['width']):r['cell'] for r in wx if r['version']=='new'}
form=[['展示关号','编号','名称','分类','制作状态','图形特征','美术建议','常规筛查','明显偏易','其他策略下降超10点','证明步数','峰值','小屏单格px','设备型号','盲测作答','辨识评价','难度评价','已试玩版本','结论','备注']]
blind=[['展示关号','编号','机型','第一眼辨认结果','辨识困难处','实际操作感受','建议']]
timings=[['编号','动物','矩阵宽','矩阵高','有效格','球数','证明步数','桌面会话初始化ms','微信布局360单格px','375','390','393','430','求解ms','8000局策略计时s','耗时来源']]
risk={4:'对照蓝鲸的胸鳍和下颌',27:'对照座头鲸的胸鳍和下颌',8:'小屏检查黑白面纹',11:'小屏辨识长腿与冠羽',12:'小屏辨识弯喙和支撑腿',48:'双螯与步足在侧视下是否清楚',56:'确认触臂与外套膜能否分辨',59:'对照水牛的角基',98:'对照非洲水牛的角基',77:'确认横向头突是否明显',81:'小屏检查长颈与斑块',101:'对比黑猩猩的肩背和前臂',102:'对比另两种灵长类的白颊和长臂',103:'对比大猩猩的口鼻和肩背',107:'小屏辨识须毛和尾巴',111:'卧姿能否辨识腿部条纹',118:'冠羽与收起的长腿是否易辨',121:'对照巨蜥的吻、齿和背甲',122:'小屏检查宽喙与趾部',124:'对照扬子鳄的分叉舌和尾部'}
easy=set(j('analysis/reverse-review.json')['ids'])
loc={'zoo':'动物园','forest':'森林','domestic':'家养','grassland':'草原','ocean':'海洋'}
observations=['# 试玩复核顺序','',
'建议先做隐藏名称测试，再比同一关的新旧版。下表每个数字均为展示关号。此清单记录开发侧检查，实际玩家判断待填。','',
'## 物种和小屏观察','',
'| 关号 | 名称 | 重点 |','|---|---|---|']
modes=['随机','优先释放','优先消除','前瞻']
findings=[]
for r in stats:
    key,i,name=r['id'],r['order'],r['name']
    a=art[key]
    t=r['new']
    check=next(x for x in perf['checks'] if x['id']==key and x['mode']=='new')
    assert check['pixels']==t['pixels']==a['valid'] and check['steps']==t['steps']
    flag='、'.join(r['flags'])
    extra=[] if r['frozen'] else [modes[k]+f" {r['old']['win'][k]}%→{t['win'][k]}%" for k in [0,2] if t['win'][k]-r['old']['win'][k]<-10]
    highlight='再看偏易' if key in easy else ''
    if i in risk:observations.append(f"| {key} | {name} | {risk[i]} |")
    if flag or extra or highlight:
        reasons='、'.join(filter(bool,[flag,highlight,*extra]))
        action=[]
        if flag=='连续唯一增加':action.append('核实连续受限选择是否有明确提示线索')
        elif flag:action.append('试玩预留两槽后能否重新获得选球空间')
        if highlight:action.append('根据旧版体感确认是否过于顺畅')
        if extra:action.append('对照相同开局策略的容错')
        findings.append(f"| {key} {name} | {reasons} | {r['old']['steps']}→{t['steps']} | {r['old']['unique']}→{t['unique']} | {r['old']['actualSelectionsAvg']}→{t['actualSelectionsAvg']} | {'，'.join(action)} |")
    state='冻结' if r['frozen'] else '本轮重制'
    form.append([i,key,name,loc[r['category']],state,a['traits'],risk.get(i,''),flag,highlight,'、'.join(extra),t['steps'],t['peak'],round(cells[key,360],2),'','','','','','已验收冻结' if r['frozen'] else '待人工验收',''])
    blind.append([i,key,'','','','',''])
    timings.append([key,name,t['width'],t['height'],t['pixels'],t['balls'],t['steps'],check['initMs'],*(round(cells[key,w],3) for w in (360,375,390,393,430)),t['solverMs'],t['policySeconds'],'冻结关求解及模拟为历史，其余本轮' if r['frozen'] else '本轮'])
csvout('125关人工验收.csv',form)
csvout('盲测记录.csv',blind)
csvout('trial/逐关性能.csv',timings)
observations+=['','## 难度差异','',
'32 关触发常规筛查，其中 31 关实际激活或双选增多，另有第 21 关连续唯一正确决策增多。18 关触发反向变易筛查，合并去重 44 关。试玩页「难度待复核」额外收录第 79 关的优先消除偏差，共 45 关。此表进一步收入所有随机或优先消除下降超过 10 个百分点的关卡，合并去重 '+str(len(findings))+' 关。','',
'首轮可从第 4、5 关的学习曲线开始。第 21 关虽比原版更容易被三步前瞻策略解开，仍有连续唯一选择风险。第 79 关要检查只选最大消除量时为何更易卡住。第 124 关有绑定压力，前瞻胜率下降 8 个百分点。','',
'| 关号 | 筛查 | 步数 | 最长连续唯一 | 每局双选 | 观察重点 |','|---|---|---|---|---|---|',*findings]
save('复核建议.md',observations)
print(len(findings),'review union')
metrics=j('analysis/paired-summary.json')
details=['# 性能与运行验证','',
'本次未在手机上采集性能。以下为离线桌面测量，不能推断微信客户端、低端手机实测速率或玩家用时。','',
f"设备为 {perf['cpu'].strip()}，Windows，Chrome {perf['version']} 无头模式。浏览器离线运行实际交付的 index.html。依次切换全部 125 组新旧关卡，验证了 250 次初始化、两版通关序列和图像载入。切换及核对前后强制回收的 JS 堆分别为 {perf['before']/1048576:.2f} 和 {perf['after']/1048576:.2f} MiB，包含图册缓存。单轮差值不足以判断长期泄漏。",'',
'逐关性能.csv 的初始化为独立试玩 GameSession 构造至 start 返回，浏览器时钟有精度限制，0 代表低于本轮时钟分辨率。各宽度单格来自微信构建在桌面受控环境中的布局计算，单位为逻辑像素。最低值见第 12 关 360×640 屏幕。','',
'## 实时路径回放','',
'移动窗口 390×844，DPR 2。最后一行改用 360×640 并开启 Chrome 四倍 CPU 限速。每组新建浏览器上下文，在合法且距上次至少 105 ms 时点击证明指定的队列列首。每次与原生证明核对球 ID 和剩余像素，保留 180 ms 飞行和实际退场，无虚拟时间加速。','',
'| 关号 | 矩阵 | 格数 / 球数 | 会话中位 ms | 单格 px | 总秒数 | 帧回调 Hz | 动画帧 P95 ms | 绘制提交 P95 ms | 同帧目标峰值 | 堆增量 KiB |','|---|---|---|---|---|---|---|---|---|---|---|']
for sample in ('R004-1x','R012-1x','R049-1x','R050-1x','R081-1x','R122-1x','R124-1x','R050-4x'):
    a=j('trial/evidence/'+sample+'.json')
    assert a['hash']==perf['hash'] and a['outcome']=='win' and a['left']==0 and a['maxSimultaneousTargets']>=2 and a['fingerprint']==stats[int(a['id'][1:])-1]['new']['fingerprint']
    g=a['geometry']
    details.append(f"| {sample} | {g['width']}×{g['height']} | {a['pixels']} / {a['ballCount']} | {a['initMedianMs']} | {g['unit']:.2f} | {a['elapsedMs']/1000:.2f} | {a['rafHz']} | {a['activeP95Ms']:.2f} | {a['submittedPaintP95Ms']} | {a['maxSimultaneousTargets']} | {a['jsHeap']['delta']/1024:.1f} |")
details+=['','第 49 关家兔有 288 个浅色格（RGB 分量均大于 205），第 50 关东北虎的 700 格与 62 球均为本轮峰值。第 81、122 关为高窄构图，第 124 关为宽画布。初始化取 7 次重开中位，帧回调为 Chrome requestAnimationFrame 平均频率，帧间隔按活动区段，绘制仅测脚本提交，不含 GPU 显示时间。堆增量为两次强制回收后的 JS 堆之差，不含原生图形内存。详见 evidence 目录下逐关 JSON。','',
f"115 关新版求解中位 {metrics['new']['solverMs']['median']} ms，最高 {metrics['new']['solverMs']['max']} ms。每关新版 8,000 局策略计算中位 {metrics['new']['policySeconds']['median']} 秒，最高 {metrics['new']['policySeconds']['max']} 秒。计时含并发和部分校验，不能叠加为实际历时。",'',
'## 真机待验','',
'建议在 iOS、安卓及一台低性能设备上用微信独立试玩码，先选第 12、49、50、122、124 关，查看小屏辨识度，连点不同颜色到满槽并观察释放，连续切换关卡后复测。记录机型、客户端版本、单格可读性、本局记录中的耗时与动画帧率，内存需另用性能工具采集。缺少这些记录时保留待验。']
save('trial/性能报告.md',details)

