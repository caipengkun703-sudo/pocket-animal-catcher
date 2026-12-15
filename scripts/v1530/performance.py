"""Rebuild the paired offline performance report from captured JSON. No game writes."""
import sys, json, math, hashlib
from pathlib import Path
from statistics import median
root = Path(sys.argv[1]).resolve()
dest = root / 'reports'
def read(k):
    return json.loads((dest / (k+'.json')).read_bytes())
def percentile(data,p):
    return sorted(data)[math.ceil(len(data)*p)-1]
def mib(v):
    return round(v/1048576,2)
def stats(data):
    return {'n':len(data), 'median':round(median(data),2),'p95':round(percentile(data,.95),2),'max':round(max(data),2)}
ben,starts,traces,weak = map(read,['bench','startup','timeline','weak'])
assert ben['passed'] and starts['passed'] and weak['passed']
assert len(weak['failedAttempts'])==3 and len(weak['attemptsAfterReturn'])==4 and weak['offline']['revision']==1
sha=hashlib.sha256((root/'wechat-review/game.js').read_bytes()).hexdigest()
assert sha==weak['gameSha256']==read('browser')['gameSha256']
result={}
for group,log in [('before','soak-before'),('after','soak-final')]:
    t = read(log)
    assert t['clock']=='real' and (t['sha256']==sha)==(group=='after')
    if '--short' not in sys.argv:
        assert t['passed'] and not t['errors'] and t['ms']>=1800000 and t['cycles']>=1
        assert [w['n'] for w in t['wins']]==list(range(126,156))
        assert [w['steps'] for w in t['wins']]==[r['steps'] for r in read('soak-before')['wins']]
        assert all(s['errors']==0 for s in t['samples'])
        assert all(p['isolated'] for p in t['pages'])
    b,s,tt=([i for i in data if i['build']==group] for data in [ben['runs'],starts['runs'],traces])
    assert len(b)==8 and len(s)==len(tt)==6
    for trial in b+s+tt:
        assert not trial['errors'] and trial['browser']==t['browser']
        assert trial.get('sha256',t['sha256'])==t['sha256']
        assert all(p['isolated'] and p['clock']=='real' and p['viewport']=={'width':390,'height':844} for p in trial['pages'])
    for trial in b:
        assert len(trial['switches'])==14 and trial['details']>=14
        packages=trial['pages'][0]['packs']
        assert len(packages)==len(set(packages))==9
    view=result[group]={'sha256':t['sha256'],'browser':t['browser']}
    launches=[a for x in s for a in x['launches']]
    assert not any(a['packs'] for a in launches)
    view['start']={name:{k:stats([a[k] for a in launches if a['mode']==name]) for k in ['entryMs','homeMs','albumMs']} for name in ['新玩家','旧档 125','继续试玩']}
    view['first']={k:stats([i['trace']['first'][k] for i in tt]) for k in ['counter','assembly','eight','actor']}
    view['first']['read']=stats([i['trace']['reads'][0][1] for i in tt])
    paths={tuple(sorted({r[0] for r in i['trace']['reads']})) for i in tt}
    assert len(paths)==1
    view['homeAssets']=list(paths.pop())
    view['homeTextureBytes']=sum((root/'wechat-review'/p).stat().st_size for p in view['homeAssets'])
    view['mixed']={k:stats([trial[k] for trial in b]) for k in ['entryMs','homeMs','albumMs']}
    view['mixed']['switch']=stats([s['ms'] for trial in b for s in trial['switches']])
    view['mixed'].update(details=sum(x['details'] for x in b),
        sampledPeakMiB=mib(max(h['usedSize'] for i in b for h in i['heap'])),
        postGcMiB=mib(median(i['heap'][-1]['usedSize'] for i in b)),
        postGcImages=median(i['heap'][-1]['alive'] for i in b),
        postGcRgbaMiB=mib(median(i['heap'][-1]['rgba'] for i in b)))
    if '--short' in sys.argv:continue
    end=t['wins'][-1]['elapsed']
    view['soak']={'games':len(t['wins']),'winsMs':end,'moves':sum(w['steps'] for w in t['wins']),
                  'peakHeapMiB':mib(max(d['usedSize'] for d in t['samples'])),
                  'playPeakMiB':mib(max(d['usedSize'] for d in t['samples'] if d['ms']<=end)),
                  'details':t['details'],'retries':t['retries'],'cycles':t['cycles'],'ms':t['ms'],
                  'samples':len(t['samples']),'errors':len(t['errors'])}
assert result['after']['homeAssets']==result['before']['homeAssets']
if '--short' in sys.argv:
    for i in result.values(): print(i['first'],i['mixed'],i['start'])
    sys.exit()
(dest/'performance.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def vals(path):
    pair=[]
    for item in result.values():
        for k in path.split('/'):item=item[k]
        pair.append(item)
    return pair
def row(name,path):
    a,b=vals(path)
    return f'| {name} | {a:,.2f} | {b:,.2f} | {b-a:+,.2f} |'
def table(rows):
    return '\n'.join(['| 指标 | Stage5.2 | Stage5.3 | 变化 |','|---|---:|---:|---:|']+[row(*r) for r in rows])
top=[]
for mode,caption in [('新玩家','新玩家'),('旧档 125','旧档升级'),('继续试玩','重启续玩')]:
    top+=[(caption+' · 完整首页','start/'+mode+'/homeMs/median'),(caption+' · 首次打开图鉴','start/'+mode+'/albumMs/median')]
startup=table([('加载到本地入口','start/新玩家/entryMs/median')]+top)
stages=table([('首次读图','first/read/median'),('收藏数量文字','first/counter/median'),('狐狸开始拼接','first/assembly/median'),('8 张界面图片绘制','first/eight/median'),('狐狸完整合成绘制','first/actor/median')])
mixed=table([('首次旧档直接启动 · 毫秒','mixed/homeMs/median'),('首次图鉴 · 毫秒','mixed/albumMs/median'),('切换中位数 · 毫秒','mixed/switch/median'),('切换 P95 · 毫秒','mixed/switch/p95'),('详情开合总次数','mixed/details'),('采样 JS 堆峰值 · MiB','mixed/sampledPeakMiB'),('回收后 JS 堆中位数 · MiB','mixed/postGcMiB'),('回收后图片对象中位数','mixed/postGcImages'),('回收后 RGBA 估算 · MiB','mixed/postGcRgbaMiB')])
soak=table([('正常时钟总时长 · 毫秒','soak/ms'),('连续通关数','soak/games'),('生效操作数','soak/moves'),('30 关结算用时 · 毫秒','soak/winsMs'),('未生效后重试点击数','soak/retries'),('完整七类浏览轮次','soak/cycles'),('详情打开并返回次数','soak/details'),('堆内存采样次数','soak/samples'),('游戏阶段 JS 堆采样峰值 · MiB','soak/playPeakMiB'),('全程 JS 堆采样峰值 · MiB','soak/peakHeapMiB'),('页面异常数','soak/errors')])
intermediate='另有[内存告警修正前的中间构建](soak-after.json)，其摘要不同，未计入对照。' if (dest/'soak-after.json').is_file() else ''
doc=f"""# PERF-002 · 同机离线性能对照

**桌面 Chrome {result['after']['browser']}，390 × 844，DPR 1，真实时钟，本地素材，网络关闭。** 对照为验收版 Stage5.2，本轮为 Stage5.3 最终包。两版交替用独立浏览器环境启动，均在同一台 Windows 电脑上执行。机器还在运行长测，桌面调度、缓存冷热与帧边界会产生波动。数据不可替代微信渲染、手机进程内存、GPU、真机网络或声音测试。

## 首页与图鉴首开

每版 6 个新的浏览器环境，每组依次打开新玩家、旧档 125、继续试玩。下表为中位毫秒。入口从文档导航开始，首页从点击入口到捕捉计数、8 张界面图与角色完整绘制。图鉴从点击到本屏所有卡片贴图均见于实际画布。

{startup}

进入首页未请求图鉴分包。独立跟踪新玩家时，两版按需读取同一组 {len(result['after']['homeAssets'])} 张主包图，合计 {result['after']['homeTextureBytes']:,} 字节，此值不包括脚本、音频、解码内存和其他非纹理资源。

{stages}

分段复测各 6 次，以点击为零点，记录读图、第一块 64 像素拼片、界面图与完整角色绘制。首屏部分内容更早显示，但角色完全合成的中位时点较迟。将完整首页延后列为 P2 待复核，不能把局部优化解释为整个首页加速。保留原角色动画和帧节奏。独立采样的 CPU 记录中空闲样本较多，未将等待时间归因于单个函数。

[启动原始数据](startup.json) · [分段数据](timeline.json) · [CPU 抽样](profile.json)

## 七类图鉴连续浏览

另一组每版 8 次，从全新环境直接加载旧档 125，含生成隔离输入的耗时。各次按同一顺序连续两轮，合计每版切换 112 次，每类滚到全部 30 种出现，反复进入详情并验证返回原位。每个环境九个分包脚本各加载一次。分类切换包含首次分包读取和已读取后的切换，与只切换预热首屏的测试条件不同。

{mixed}

回收前后测量均在交互计时段外。每类结束采样，每轮末尾主动执行浏览器垃圾回收。图片对象用弱引用统计，按原始宽高乘四估算 RGBA，不与 JS 堆相加。另做满图鉴 70 次预热切换和模拟内存告警，见[页面回归](browser.md)及[配对原始记录](bench.json)。

## 连续 30 关和 30 分钟

{soak}

同一份脚本顺序挑战 126 至 155 关。每步按冻结证明点击，读取存档修订号判定是否生效。若动画尚未释放输入，等待 170 毫秒后重试，不改写棋盘。每次结算检查获胜、对应原画和收藏 ID。30 关后持续浏览七类图鉴直至满 30 分钟并完成当前轮。两版在同一台机器上错峰启动，均没有跳时或修改游戏时钟。轮次差异与总时长有关。

每 10 秒及关末采集浏览器 JS 堆，峰值是观测到的最大值。连续阶段不强制垃圾回收，弱引用对象可能尚未回收。未观察到脚本崩溃或操作停滞，不能据此承诺手机不存在掉帧或泄漏。保留[优化前](soak-before.json)、[最终包](soak-final.json)的全程样本。{intermediate}

## 弱网与缺包模拟

在浏览器本地分包接口注入失败，真实时钟。模拟进度显示 30%，连续三次失败后出现手动重试。第 4 次成功恢复 {weak['restoredCards']} 张可见卡片，往返没有重复读取同一分包。另一个独立页面让该分包始终失败，仍能从旧档进入第 126 关并完成第一步操作。真实弱网及缓存后断网待手机复核。

[进度](../screens/weak-progress.png) · [自动重试](../screens/weak-auto.png) · [手动重试](../screens/weak-manual.png) · [恢复](../screens/weak-recovered.png) · [缺包点球](../screens/weak-play.png) · [记录](weak.json) · [对照指标](performance.json)
"""
(dest/'performance.md').write_text(doc,encoding='utf-8')
print(soak)
