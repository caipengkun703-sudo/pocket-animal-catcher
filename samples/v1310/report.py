"""Generate the paired desk review. Input is immutable run output, never fresh simulations."""
from pathlib import Path
from markdown_it import MarkdownIt
import csv, json, hashlib, re
base = Path(__file__).resolve().parent
out=base/'reports'
def load(f):
    return json.loads((base/f).read_text(encoding='utf-8-sig'))
cmp=load('validation/comparison.json')
signals={x['id']:x for x in load('paths/signals.json')}
levels=cmp['levels']
assert cmp['actualRuns']==112000 and cmp['pairedSeeds']==56000
assert len(levels)==len(signals)==7
bands={'轻松':5,'普通':10,'困难':20,'挑战':15}
curve=list(csv.reader((base/'curve/curve-175.csv').read_text(encoding='utf-8-sig').splitlines()))[1:]
assert [int(x[0]) for x in curve]==list(range(1,176))
assert all(sum(x[9]==k for x in curve[125:])==n for k,n in bands.items())
notes={
144:('优先试用建议版','中段容错增加，双选余量保留',
'原版第三列先给深蓝球，奶白球到第 37 步才进入视野。建议版第 33 步就能看见奶白球，第 38 步入槽并当步释放。深蓝球延至第 57 步依然能立即完成。中段可解备选增加 6 个，后段也增加 6 个。两次双选都至少有四个空槽，瓶颈更接近颜色次序。第 51 步的表层颜色误导在新路径上消失。',
'不要照答案点，观察中段是否看得出该让哪种颜色先走。优先消除策略两版都没通关，仍须考虑下一层颜色。'),
145:('先做盲测','前瞻能找到解，快速释放的代价上升',
'前两步全部可解，零胜不能解释为开局无解。原版第 10 步开始连遇四次唯一正确选择。建议版第一列白球提前，两次双选仍恰好只有两空槽，但双球已就绪却缺空位的决策从 8 次降至 4 次。第四列玫红球第 41 步入槽，直到第 51 步才退出。第 45 步的青绿球可当步释放，必须预先给长驻球腾位置。',
'三步前瞻增加 97 胜，优先释放却少 60 胜，平均槽压也升高。先连玩 144、145，再看能否靠三行提示留出双槽。若常被迫猜隐藏颜色，保留原版继续复核。'),
159:('试用并复核后半程','把长驻黄球推迟九步',
'原版第 29 步选入的琥珀黄球要等到第 52 步才释放。建议版改为先选橘红球，第 31 步与另两球一起完成，稳定占用从原版三槽降为两槽。黄球延至第 38 步入槽，第 52 步仍能离开。第 48—51 步两版都连续四步高压。后段可解备选同为 4/10，不能据平均数断言尾段风险消除。',
'观察第 22—26 步的连续单解能否从队列预判，以及第 48—51 步是否仍频繁卡住。不要用首轮降档方案替代此版本。'),
163:('优先试用建议版','修复前两步看不出的死路',
'原版第四列连选两球后仍能继续点，却已没有五槽解。造成差异的第一列第 6、7 颗球此时都不可见。建议版将棕色球提前，第 8 步即可完成它，第 9 步再完成白球。标准证明前段可解备选从 37/49 增至 49/49。后段依然只有 7/23，第 45、49、50 步仍不宜只看当下消除量。',
'两版都先点最右列两次，再独立尝试。建议版有解不保证后续任意操作都能通关。重点是减少看不到的信息造成的失败。'),
164:('先做盲测','缩短连续单解，但中段备选略少',
'原版第四列蓝球第 44 步才被选取，深蓝球第 45 步进入。建议版先在第 41 步接深蓝球，随后蓝球在第 42 步直接释放，深蓝球在第 43 步退出。原版第 42—46 步连续单解被打断。中段可解备选减少 3 个，后段多 2 个。第 64 步依然需要用最后两个空位接绑定球。',
'重点连玩 163、164，记录是否能识别末段必须留两个空位。前瞻只多 9 胜，优先确认连续单解缩短的手感。'),
132:('建议保留原版','策略模拟改善没有解除关键压力',
'两版第 29 步都恰用两个空槽选择一对球，接着第 29—33 步连续五次只有一种可解操作。青绿球提前使第 36 步一次释放三球，但已经晚于最难的阶段。中段仅从 8/59 变为 9/59，表层颜色误导反而增加一步。优先释放、优先消除两种策略仍然都没有胜局。',
'若第 29 步前能辨认双槽需求，建议保留原版挑战。建议版仅供交叉试玩，不能只因前瞻胜局翻倍就换。'),
135:('可选微调','减少中段对直觉的误导',
'两次双选均发生在前七步，余量充足。原版第 37、39 步按底层颜色或即时消除量选择最优，所有并列最佳都无解。调换第三列两球后，橙球第 31 步直接释放，栗红球第 33 步进入并在第 35 步离开，所验路径上这类冲突降至零。中段可解备选少 2 个，后段多 5 个。',
'如果玩家能据当前画面解释为何先拿橙球，可试用建议版。优先释放少 3 胜，差异很小，不必单凭胜率决定。')}
swatch={144:{0:'深蓝',3:'奶白'},145:{2:'青绿',3:'白',4:'玫红'},159:{4:'琥珀黄',2:'橘红'},163:{1:'棕',3:'白'},164:{1:'蓝',0:'深蓝'},132:{2:'青绿',3:'白'},135:{1:'栗红',2:'橙'}}
doc=[]
def para(*lines):doc.extend(lines)
def table(head,rows):
    def row(r):return '| '+' | '.join(map(str,r))+' |'
    para(row(head),row(['---']*len(head)),*[row(r) for r in rows],'')
def arrow(a,b):return f'{a} → {b}'
def pct(a):return f'{a:.2f}%'
def frac(a,b):return f'{a}/{b}'
def both(q,key):return arrow(q['original'][key],q['proposal'][key])
def position(a):return '，'.join(f'第{c}列 {x}↔{y}' for c,x,y in a)
def span(z,k):return f"{z[k+'Start']}–{z[k+'Start']+z[k+'Run']-1}（{z[k+'Run']}步）"
def write_csv(name,fields,rows):
    with (out/name).open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f,lineterminator='\n')
        w.writerow(fields)
        w.writerows(rows)
def link(x,side='original'):
    return f"../web/index.html?id={x['id']}&v={side}"
def refl(x):return f"[{x['order']} {x['name']}]({link(x)})"
para('# 七关难度复核与换位建议','',
'口袋动物捕捉　/　V1.2.0 Stage3.1　/　2026 年 12 月 15 日　/　待逐关确认','',
'**先试第 163 关的开局，再试 144 → 145 和 163 → 164 两组连续关。** 第 159 关要重点观察第 48—51 步。第 132 关建议保留现状。','',
'[进入对照试玩](../web/index.html)　[查看 175 关曲线](../curve/index.html)　[下载逐关表](compare-7.csv)　[填写验收单](review-10.csv)','',
'## 如何选择','',
'7 份提案只交换同列未绑定球，共 8 次换位。原版 175 关保持冻结。即使七份提案全部采用，新增 50 关的分布仍为轻松 5、普通 10、困难 20、挑战 15。V2 分界仍为 20、30、40，等于分界值时属于较低一档。','')
table(['试玩入口','V2','档位','三步前瞻胜局 / 2000','最长连续唯一','建议'],[[refl(x),both(x,'V2'),x['original']['label'],arrow(x['original']['wins'][3],x['proposal']['wins'][3]),both(x,'uniqueRun'),notes[x['order']][0]] for x in levels])
para('**两组连续关不能当作已解决。** 144、145 的前瞻通关率分别从 3.25%、0% 变为 8.70%、4.85%，但 145 释放优先下降。163、164 从 2.60%、2.20% 变为 13.25%、2.65%，改善主要集中在 163。建议先不看答案各玩一次，再互换试玩顺序，记下第一次无法判断的步数。','',
'## 证据范围','',
'本轮最终对照共 **112,000 局**。七关各跑两版，每版四种策略，每种两组种子、每组 1,000 局。原版和建议版按同一种子、同一策略、同一局序号配对，共 56,000 对。下表仅反映模拟策略。选取建议时参考过策略模拟结果，因此不能将增幅视作独立玩家测试结果。','',
'第 159 关第一轮的双换位方案 V2 为 40，已单独隔离，8,000 局不并入最终对照。小样本筛选、历史轨迹和原始曲线也不计入。最终建议版为单换位，指纹以 853865bee590 开头。','',
'14 份标准五槽证明均经原引擎重放。沿这些路径共核验 896 个决策状态，原版和建议版各 448 步。每版开局两步共有 77 种合法组合，原版 76 种有解，建议版 77 种有解。打开任一关可查原版和建议版。','',
'- 开局按实际选入的球组去重。双选可从任一端点发起，两端分别测试，至少一种可解才计为该组有解。可解表示存在后续胜路。','- 可解备选只考察证明路径上偏离当步证明的其他合法操作。多种合法操作中仅一种可解记为唯一正确，只有一个合法操作的强制步不计入。','- 高压指一次操作吸附稳定后至少占用四槽。释放步按至少一颗球完成计算。双槽受阻指已有绑定球同时到首排但只剩一个空位。','- 表层线索按每列最底部连续同色的有效格汇总，对本次可选球按同色容量封顶。只有正向匹配最高的全部选项均无解才计一次误导。即时消除则使用引擎真实消除量。两者都只辅助分析，不参与评分。','- 所有步号、交换行列和下文的点按列号从 1 开始。逐帧证明文件内的 path 为从 0 开始的列号。可见、入槽及释放时间只对应所列的证明路径。','')
data=[]
manual=[]
for x in levels:
    n,name,i=x['order'],x['name'],x['id']
    a,b=x['original'],x['proposal']
    flag,title,cause,prompt=notes[n]
    pair=signals[i]
    assert a['label']==b['label'] and a['steps']==b['steps'] and x['sameSeeds']==8000
    para(f"## {n}　{name} · {title}",'',f"**{flag}**　/　{'P0' if n in [144,145,159,163,164] else 'P1'}　/　{position(x['changes'])}　/　[原版]({link(x)})　[建议版]({link(x,'proposal')})",'',cause,'',f'**实机关注**　{prompt}','')
    table(['策略','原版胜局','建议胜局','仅原版胜','仅建议胜','差值（百分点）'],[[t,f"{a['wins'][j]} · {pct(a['rates'][j])}",f"{b['wins'][j]} · {pct(b['rates'][j])}",k['winOnlyOriginal'],k['winOnlyProposal'],f"{k['changePercentagePoints']:+.2f}"] for j,(k,t) in enumerate(zip(x['byStrategy'],['随机合法','优先释放','优先消除','三步前瞻']))])
    tab=[];moved=[];slopes=[];tt=[]
    for side,l in [('original','原版'),('proposal','建议')]:
        raw=load(f'paths/{side}/{i}.json')
        v=pair[side]
        z=v['summary'];m=x[side]
        assert raw['summary']==z and z['unknown']==z['twoUnknown']==0
        assert m['fingerprint']==z['fingerprint']
        assert hashlib.sha256((base/side/'data'/(i+'.json')).read_bytes()).hexdigest()==m['fileSha256']
        first=frac(z['openingSafe'],z['openingLegal']);second=frac(z['twoSafe'],z['twoTotal'])
        alt=frac(z['recoverable'],z['alternatives'])
        table_id=' · '.join(map(str,[m['V1'],m['V2'],m['label']]))
        tab.append([l,table_id,first,second,alt+' · '+pct(z['recoverPct']),span(z,'unique'),span(z,'high'),pct(m['meanPressure']*100)])
        for sw in v['swaps']:
            for u in sw:
                ball=u['ball']
                moved.append([l,f"{u['c']} 列 {u['row']} 行",f"#{ball['id']} {swatch[n][ball['c']]} × {ball['n']}",u['visible'],u['picked'],u['released']])
        def stepstr(s):return '、'.join(map(str,s)) or '无'
        def part(k):
            p=v['parts'][k]
            return f"{p['from']}–{p['to']} 步 · {p['alt']}/{p['choices']}"
        slopes.append([l,part(0),part(1),part(2),z['releaseSteps'],z['blockedTurns'],stepstr(v['misleading']),stepstr(v['lure'])])
        tt.append([(p['key'],p['activation'],p['pick'],p['free']) for p in raw['pairTrace']])
        data.append([n,name,i,l,flag,position(x['changes']),m['V1'],m['V2'],m['label'],*m['wins'],*m['rates'],m['steps'],m['balls'],z['pairs'],z['openingSafe'],z['openingLegal'],z['twoSafe'],z['twoTotal'],z['recoverable'],z['alternatives'],z['recoverPct'],m['meanPressure']*100,z['releaseSteps'],z['blockedTurns'],z['uniqueCount'],z['uniqueStart'],z['uniqueRun'],z['highStart'],z['highRun'],len(v['misleading']),len(v['lure']),m['fingerprint'],m['fileSha256']])
    assert tt[0]==tt[1]
    table(['版本','V1 · V2 · 档位','首步可解','两步可解','可解备选','最长唯一区间','最长高压区间','平均槽压'],tab)
    table(['版本','前段备选','中段备选','后段备选','释放步数','双槽受阻','表层误导步号','即时消除误导步号'],slopes)
    para(f"两版均为 {a['balls']} 球、{a['steps']} 步、{len(tt[0])} 次双选。两条标准证明的绑定时间相同，0 表示开局。",'')
    table(['绑定球 ID','激活时已走步数','双选步号','选前空槽数'],tt[0])
    table(['版本','初始位置','球号、颜色与容量','首次在三行可见','入槽步号','释放步号'],moved)
    if n==163:
        o,h=pair['original']['rightTwice'],pair['proposal']['rightTwice']
        assert o['status']=='unsolved' and o['visits']==128 and h['verified'] and h['one']==o['one'] and h['two']==o['two'] and len(h['cols'])==62
        para('### 开局复现　4 → 4','',
        '第四列第一个球容量 12，第二个容量 11。两步过后均有两个白球留在槽内，剩余 748 格，前三行可视队列和槽内球逐项一致。原版仍处于可操作状态，但搜索在 50,000 的预算内访问 128 个节点后返回无解。建议版相同开局的完整路径已重放至剩余 0 格。','',
        '下方列号从左到右为 1、2、3、4，每 10 步分组，包含开头两次点击。按一次绑定球算一步。','',
        '**'+ '　'.join(''.join(map(str,h['cols'][k:k+10])) for k in range(0,62,10))+'**','',
        '[查看两版开局及完整列序列](../paths/signals.json)　[直接进入建议版](../web/play.html?id=N34&v=proposal)','')
    para(f"[原版证明](../original/data/{i}.proof.json)　[建议版证明](../proposal/data/{i}.proof.json)　[原版决策](../paths/original/{i}.json)　[建议版决策](../paths/proposal/{i}.json)",'')
    manual.append([n,name,flag,prompt,'','','','',''])
para('## 三个观察关仅保留原版','','下表沿用 Stage3 数据。未安排新配置、同种子复测或改档。可在独立试玩中作为参照。','')
watch=[]
for n,cue in [(155,'观察连续单解时能否预留双槽。'),(156,'观察与前一关连玩后的节奏。'),(174,'观察高槽压区间是否能预判消除颜色。')]:
    r=curve[n-1]
    assert not r[21]
    watch.append([f"[{n} {r[2]}](../web/index.html?id={r[1]}&v=original)",r[8]+' · '+r[9],r[13]+'%',r[16],r[17],cue])
    manual.append([n,r[2],'仅观察',cue,'','','','',''])
table(['关卡','原版 V2','前瞻','最长高压','最长唯一','关注点'],watch)
para('## 查证与回退','','[复测口径与逐组种子](../validation/README.md)　[配对明细](../validation/comparison.json)　[逐步观察表](../paths/signals.csv)　[冻结清单](../candidate-175/SHA256SUMS.txt)','',
'建议版只用于对照。未决定的关卡继续使用冻结原版，无需迁移或回退玩家记录。微信开发者工具官方编译、双端真机手感及逐关采纳决定均待确认。')
write_csv('compare-7.csv','关号,动物,新增编号,版本,建议,换位（从1开始）,V1,V2,档位,随机胜,释放胜,消除胜,前瞻胜,随机%,释放%,消除%,前瞻%,步数,球数,双选,首步可解,首步合法,两步可解,两步合法,可解备选,总备选,可解备选%,平均槽压%,释放步,双槽受阻,唯一正确步数,最长唯一起点,最长唯一长度,最长高压起点,最长高压长度,表层误导步数,即时消除误导步数,引擎指纹,协议文件SHA256'.split(','),data)
write_csv('review-10.csv',['关号','动物','参考建议','试玩问题','设备','先试玩版本','第一次难判断的步数','选择原版或建议版或继续复核','备注'],manual)
md='\n'.join(doc)+'\n'
(out/'review.md').write_text(md,encoding='utf8')
html=MarkdownIt('commonmark').enable('table').render(md)
html=html.replace('<table>','<div class="table"><table>').replace('</table>','</table></div>')
html=re.sub(r'<h2>(\d+)　',r'<h2 id="n\1">\1　',html)
nav=''.join(f'<a href="#n{n}">{n} {curve[n-1][2]}</a>' for n in notes)
css="""
*{box-sizing:border-box}body{margin:0;background:#f3f6f1;color:#253d3b;font:16px/1.75 system-ui,"Microsoft YaHei",sans-serif}
main{max-width:1120px;margin:auto;padding:36px clamp(18px,4vw,60px) 100px;background:#fffefa}
h1,h2,h3{line-height:1.4;letter-spacing:-.02em;color:#154e46}h1{margin:0;font-size:clamp(26px,4vw,40px)}
h1+p{color:#64786d;font-size:14px}h2{margin:42px 0 12px;padding-top:20px;border-top:2px solid #26816c;scroll-margin-top:60px}
a{color:#036c65;text-underline-offset:4px}nav{position:sticky;top:0;overflow:auto;white-space:nowrap;background:#154e46;text-align:center;padding:10px 12px;z-index:1}
nav a{color:#fcfff6;text-decoration:none;display:inline-block;padding:3px 10px;font-size:14px}nav a:hover{background:#377f70;border-radius:6px}
.table{overflow:auto;margin:1em 0;border:1px solid #dce7df;border-radius:10px}table{border-collapse:collapse;font-size:14px;width:100%;font-variant-numeric:tabular-nums;white-space:nowrap}
th,td{padding:8px 12px;text-align:left}th{background:#e0eee8;color:#215c52}tbody tr:nth-child(even){background:#f1f7f4}tbody tr:hover{background:#fff2d2}li{margin:.5em 0}ul{padding-left:22px}strong{color:#8e491d}
@media print{body{background:white;font-size:11pt}nav{display:none}main{padding:0}.table{overflow:visible;break-inside:avoid}th,td{font-size:8pt;padding:4px}h2[id]{break-before:page}a{text-decoration:none}h2{break-after:avoid}}
"""
(out/'review.html').write_text(f'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>口袋动物捕捉 · 七关专项复核</title><style>{css}</style><nav><a href="#">总览</a>{nav}</nav><main>{html}</main></html>',encoding='utf8')
print('Report verified',len(data),'rows and',len(manual),'review slots')
