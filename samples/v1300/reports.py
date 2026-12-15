"""Stage 3 signed-data report generator. Run in the checkout after verify and measure."""
from pathlib import Path
import hashlib,json,sys,csv,itertools,collections,subprocess
root=Path(__file__).resolve().parent
repo=root.parents[1]
output=Path(sys.argv[1]) if len(sys.argv)>1 else Path('D:/AnimalCatcher/v120-stage3-review')
frozen=output/'remaster-125-v2-final'
to=root/'reports'
to.mkdir(exist_ok=True)
sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
def read(f):
    return json.loads(f.read_text(encoding='utf-8-sig'))
def save(f,d):
    f.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def csvout(name,head,data):
    with (to/name).open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f); w.writerow(head.split());w.writerows(data)
def entry(path,name):
    return {'file':name,'sha256':sha(path)}
def dist(levels):
    return [sum(x['rank']==i for x in levels) for i in range(1,5)]
def total(arr,k):
    return sum(x[k] for x in arr)
def groups(arr):
    return [list(g) for v,g in itertools.groupby(arr,lambda a:a['rank']==4) if v]
def cn(x):
    return '史前动物' if x['order']<=150 else '昆虫王国'
def val(v):return ('%.2f'%v).rstrip('0').rstrip('.')
def wins(x):return ' / '.join(map(val,x['win']))
def route(x):
    return ('原样例' if x['sample'] else '本轮新增')
base=read(frozen/'manifest.json')
assert sha(frozen/'manifest.json')=='f3863c6d958109ddd3be26ad8b649a4cd0ec26d77bc7c71511069f340f19fd80'
checks=(frozen/'SHA256SUMS.txt').read_text(encoding='utf-8-sig').splitlines()
for line in checks:
    digest,name=line.split('  ',1)
    assert sha(frozen/name)==digest,name
protection=read(frozen/'protection.json')
assert sorted(base['selectedProposals'])==['R010','R016','R034','R040','R052','R060','R084','R093']
for f,d in protection['engines'].items():
    assert sha(repo/f)==d,f
assert len(checks)==887
t=read(root/'catalog.json')
a={r['id']:r for r in read(root/'analysis/summary.json')}
assert read(root/'analysis/audit.json')['actualRuns']==360000
mapped=[]
for x in base['levels']:
    row=x.copy()
    for r in ['data','stats','proof']:
        row[r]=dict(x[r],file=frozen.name+'/'+x[r]['file'])
    row['art']={k:dict(o,file=frozen.name+'/'+o['file']) for k,o in x['art'].items()}
    row['source']=frozen.name
    mapped.append(row)
labels=['轻松','普通','困难','挑战']
categories={r['category'] for r in mapped}
for x in t:
    i=x['id']
    d=read(root/'paths/results'/(i+'.json'))['summary']
    assert d['fingerprint']==x['fingerprint'] and x['highRun']==d['highRun']
    x.update(d)
    assert x['unknown']==0 and x['twoUnknown']==0
    if not x['sample']:
        u=a[i]
        assert u['longestUnique']==d['uniqueRun'] and u['actualSelections']==x['doublePicks'] and u['win']==x['win'] and u['V2']==x['V2']
        x.update(simPressure=u['simulationPressure'],simDoubles=u['actualSelectionsAvg'],releaseSteps=u['releaseSteps'])
    source=root.parent/'v120' if x['sample'] else root
    def link(f):return entry(source/f,'stage3-50/'+f)
    row=dict(x,displayOrder=x['order'],source=route(x),data=link('data/'+i+'.json'),proof=link('data/'+i+'.proof.json'),stats=link('data/'+i+'.stats.json'),art={'pixel':link('art/'+i+'.png'),'matrix':link('art/'+i+'.json')},outcome='win',left=0,activations=x['pairs'])
    if x['sample']:row['art'].update(hd=link('art/'+i+'-hd.png'),shadow=link('art/'+i+'-shadow.png'))
    mapped.append(row)
assert len(mapped)==175 and [x['displayOrder'] for x in mapped]==list(range(1,176))
for k in ['name','levelId','animalId','id','fingerprint']:
    assert len({r[k] for r in mapped})==175,k
assert len({x['art']['pixel']['sha256'] for x in mapped})==175
counts=collections.Counter(r['category'] for r in mapped)
assert sorted(counts.values())==[25]*7
assert all((r['rank']==1+(r['V2']>20)+(r['V2']>30)+(r['V2']>40) and r['label']==labels[r['rank']-1]) for r in mapped)
new=[x for x in t if not x['sample']];old=[x for x in t if x['sample']]
assert len(new)==45 and len(old)==5
save(to/'candidate-175.json',dict(version='V1.2.0 Stage3',environment='offline-review',production=False,displayOrderIsAuthoritative=True,source=sha(frozen/'manifest.json'),counts=counts,labels=dict(zip(labels,dist(mapped))),levels=mapped))
csvout('candidate-175.csv','展示关号 内部序号 候选编号 名称 类别 动物ID 关卡ID V1 V2 标签 五槽步数 关卡文件 通关证明 原生画 矩阵 关卡指纹',([r['displayOrder'],r['internalOrder'],r['id'],r['name'],r['category'],r['animalId'],r['levelId'],r['V1'],r['V2'],r['label'],r['steps'],r['data']['file'],r['proof']['file'],r['art']['pixel']['file'],r['art']['matrix']['file'],r['fingerprint']] for r in mapped))
save(to/'difficulty-50.json',t)
csvout('difficulty-50.csv','关号 ID 动物 分类 来源 V1 V2 档位 V2甲 V2乙 随机% 优先释放% 优先消除% 三步前瞻% 步数 球数 绑定 实际双选 证明槽压% 模拟槽压% 模拟平均双选 高压最长 高压起点 唯一最长 唯一起点 首两步可解 首两步总数 首两步可解% 可解备选 备选总数 备选可解% 未知 种子甲 种子乙 指纹',([x['order'],x['id'],x['name'],cn(x),route(x),x['V1'],x['V2'],x['label'],*x['groupV2'],*x['win'],x['steps'],x['balls'],x['pairs'],x['doublePicks'],x['pressure'],x.get('simPressure'),x.get('simDoubles'),x['highRun'],x['highStart'],x['uniqueRun'],x['uniqueStart'],x['twoSafe'],x['twoTotal'],x['twoPct'],x['recoverable'],x['alternatives'],x['recoverPct'],x['twoUnknown']+x['unknown'],*x['seeds'],x['fingerprint']] for x in t))
csvout('review-50.csv','关号 ID 动物 分类 来源 标签 美术 难度 真机及机型 备注',([x['order'],x['id'],x['name'],cn(x),route(x),x['label'],'','','',''] for x in t))
splt=lambda h:' / '.join(map(str,dist(h)))
runs=groups(t)
no=[[x['order'] for x in series] for series in runs if len(series)>1]
assert max(map(len,runs))<3
assert [x['order'] for x in t if x['twoSafe']!=x['twoTotal']]==[163]
assert [x['order'] for x in t if x['sample']]==[126,127,130,151,170]
pressure=lambda x: f"{x['pressure']}%"
picks=sum(x['doublePicks'] for x in new)
lines=['# 史前动物与昆虫王国 · 难度与通关报告','',
       '保留策划指定的 126–175 展示顺序。两类各 25 关，不写入正式目录。以下百分比来自自动模拟，不能代表真实玩家通关率。','',
       '## 分布与节奏','',
       '档位依次为轻松、普通、困难、挑战。按原 V2 公式分别计算两组结果，再取两个组别分数的算术平均值，分界为 ≤20、≤30、≤40、>40。V1 是原分析器评分，仅供对照。','',
       '|范围|档位数量|证明操作数|双球选择|','|---|---|---:|---:|']
for label,arr in [('本轮新增',new),('原样例',old),('史前动物',t[:25]),('昆虫王国',t[25:]),('合计',t)]:
    lines.append(f"|{label}|{splt(arr)}|{total(arr,'steps')}|{total(arr,'doublePicks')}|")
lines+=['','连续挑战最长两关，出现在 '+ '、'.join(f'{g[0]}–{g[1]}' for g in no)+'。第 126、127 关均为已验收样例，随后第 128 关迅猛龙回落至轻松。第 170、171 关之后，第 172 关象鼻虫回落至普通。保留了既定顺序与样例配置。','',
 '![50 关曲线](../web/views/curve.png)','',
 '## 难度证据','',
 f"本轮 45 关 × 4 种策略 × 2 组种子 × 1,000 局，合计 360,000 局。每个百分比合并 2,000 次模拟。90 组文件分别核对种子、SHA-256、关卡指纹、逐局计数和 V2 评分。初筛和候选试算不计入总数。样例沿用原组别结果，重放了通关证明并复核路径分支。另有 125 关的既有模拟复核，未计入本轮。",'',
 f"45 个新关卡共 {total(new,'steps'):,} 步，实选绑定 {picks} 次。证明路径中最长连续高压 {max(x['highRun'] for x in new)} 步，最长连续唯一正确 {max(x['uniqueRun'] for x in new)} 步。首两步共 {total(new,'twoTotal')} 种合法组合，{total(new,'twoSafe')} 种存在通关续解。证明路径非选中备选共 {total(new,'alternatives'):,} 个，{total(new,'recoverable'):,} 个有完整续解。两项均无求解未决。",'',
 '槽压为证明路径的平均占用除以 5。高压指每次操作结算后仍占至少 4 槽。唯一正确只计有至少两种合法选择且仅一项有续解的决策，单选被迫步另记。绑定两端按一种操作计数，并分别验证可点击方向。首两步比率以全部合法开局组合为分母，备选比例以证明沿途除实际选择外的合法操作为分母。最长区间针对所附通关路径，不代表全分支极值。','',
 '## 建议优先试玩','',
 '1. 第 145 关蛇颈龙。三步前瞻 0/2,000，优先释放 88/2,000。建议尝试先清掉低容量球，再为后续绑定留双槽。程序短视策略可能错过有效顺序。','2. 第 159 关蚂蚁。四策略最多仅 35/2,000 局获胜。第 163 关蚕蛾最多 52/2,000，开局连选右起第一列两次后不能完成，其他 8 种开局有解。建议关注错误操作后能否看出补救路径。','3. 第 132 关棘龙、第 164 关天牛。重点检查策略风险是否能通过球色与后续队列辨认。建议先盲玩，再查证明路径。','4. 对照第 139、143 关的剪影辨识度，在第 155 关检查浅黄与橙黄的区分度。人工评语和真机体验尚未录入。','',
 '## 逐关复核','',
 '胜率列依次显示随机、优先释放、优先消除、三步前瞻，单位为 %。绑定列为配对数和实选次数。高压及唯一列为最长连续步数，开局与备选列均为有解占比。','',
 '|关号|动物|V1|V2|档位|四策略胜率|步数|球数|绑定|槽压|高压|唯一|开局|备选|',
 '|---:|---|---:|---:|---|---|---:|---:|---|---:|---:|---:|---:|---:|']
for x in t:
    lines.append(f"|{x['order']}|{x['name']}{'〈样例〉' if x['sample'] else ''}|{x['V1']}|{x['V2']}|{x['label']}|{wins(x)}|{x['steps']}|{x['balls']}|{x['pairs']}/{x['doublePicks']}|{pressure(x)}|{x['highRun']}|{x['uniqueRun']}|{x['twoPct']}%|{x['recoverPct']}%|")
lines+=['','可筛选总表见 [difficulty-50.csv](difficulty-50.csv)。[逐组原始日志与计算说明](../stage3-50/analysis/README.md) 包含统计口径。stage3-50/paths/results 的对应 JSON 保存开局顺序和备选判断。通关证明 path 列号为 0–3，路径报告 columns 列号为 1–4。表内分数来自实际计算，人工通过与否独立记录。']
(to/'difficulty.md').write_text('\n'.join(lines)+'\n',encoding='utf8')
summary=dict(frozenFiles=len(checks),engineFiles=len(protection['engines']),verifiedSteps=total(mapped,'steps'),doublePicks=total(mapped,'doublePicks'),newSteps=total(new,'steps'),newDoubles=total(new,'doublePicks'),newTwoSafe=total(new,'twoSafe'),newTwoTotal=total(new,'twoTotal'),newAlternatives=total(new,'alternatives'),recoverable=total(new,'recoverable'),maxChallengeStreak=max(map(len,runs)),distribution=dist(t))
print(summary)
for path,field,src in [('web/play-checks/browser-results.json','sha256','web/play.html'),('wx/checks/desktop-checks.json','gameSHA256','wx/dist/game.js')]:
    detail=read(root/path)
    assert detail[field]==sha(root/src) and len(detail['screens'])==6
    assert len(detail['replays'])==50 and {r['id'] for r in detail['replays']}=={r['id'] for r in t}
    for r in detail['replays']:
        x=next(v for v in t if v['id']==r['id'])
        assert r['steps']==x['steps'] and r['fingerprint']==x['fingerprint']
assert len(read(root/'web/views/verification.json')['screen'])==5
save(to/'checks.json',summary)
