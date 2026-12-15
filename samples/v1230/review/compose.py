"""Summarize historical trace evidence separately from new candidate simulations."""
from pathlib import Path
import json, csv, math
from statistics import mean
d=Path(__file__).resolve().parents[1]
here=d/'review'
def q(f):return json.loads((d/f).read_text('utf-8-sig'))
def write(f,s):(here/f).write_text(s.strip()+'\n',encoding='utf8')
def table(f,rows):
 with (here/f).open('w',encoding='utf-8-sig',newline='') as fi:csv.writer(fi).writerows(rows)
h=q('review/verified-history.json')
s=h['results'];o={i['id']:i for i in h['original']};p=q('paths/summary.json')
old=q('../v1220/analysis/REPORT.json')['records']
pro={i['id']:i for i in q('proposals/REPORT.json')['records']}
alt={i['id']:i for i in q('paths/proposals.json')}
assert len(alt)==len(pro)==8
comments={
1:'四列开局全部有解，主路径前五步每步都释放球。作为无绑定教学参照，锁定。',
2:'两步开局全可补救，前五步释放四次。观察颜色切换，不引入绑定。',
3:'开局宽松。第 42 步起有连续八个唯一节点，但前瞻通过率 99.60%，保留已验收路线。',
4:'首个绑定在开局已亮，第 2 步双选时有五个空槽，前五步都可释放。适合第一次理解双槽，保留。',
5:'两次双选时都恰好只有两空槽。开局两步全可解，首对在第 13 步后激活。重点观察玩家是否会预留两槽。',
6:'第三步双选时有五个空槽，前五步每步释放，可作为第 5 关后的缓冲。',
7:'三种首步及九种两步均有解。风险在后段，第 30 步起连续五步唯一，三步前瞻反而弱于随机。保留，观察玩家会不会提前耗掉机动颜色。',
8:'开局与沿证明的其他选择全部有解，无绑定，保留为节奏缓冲。',
9:'双选三次，前两步全部有解。需观察优先释放是否错过换色，三步前瞻仍可通过 98.35%。保留，试玩时对照不同策略。',
10:'首步均可走，但一半两步组合会失去通路，前五步仅释放一次。优先试换位，观察早期路线是否更易读。',
13:'第 10 步双选时空槽充足，改选后仍有解的比例超过九成。保留，观察后段四步连续唯一选择。',
14:'首个双选推迟到第 8 步，另一次仅余两槽。前五步均有选择余地，保留并观察后段预留。',
16:'首对开局就亮，到第 26 步才取。第 13 步起连续九步唯一，需对照换位能否缩短受限段并避免长期缺槽。',
17:'绑定在第 3 步已取走。第 36 步后高压与唯一选择靠近，前瞻仍有较大优势，保留后段规划。',
18:'双选时至少还有四槽。后段连续六步唯一的影响高于绑定，保留并观察第 21 步后的选色。',
21:'没有绑定。第 23 步起连续六步唯一，但整条路径还有 82 个可通关备选，先保留并盲试这一段。',
25:'第 2 步已能双选，证明第 6 步取走。这段有五个决策点各有推迟的可解选法。主要考验放弃眼前最大消除，保留。',
26:'开局两步三组动作可解，按发起列为 11、22 或 23（同一对）、44。其后备选宽松，建议重点人测开局是否能读出该规律，暂不改。',
29:'前两步有五组可解，前五步仅两步释放。第 2 步双选本身不紧张，优先观察开局选错是否易理解。',
34:'未配置绑定。核心瓶颈在第 10 至 21 步连续十二次唯一选择，十个节点选最大消除量会走入死路。优先试中段换位。',
37:'三次双选中两次刚好两空槽。第 20–27 步连续八步唯一，容错仍高于六成，先保留，观察重复双槽管理。',
38:'第 4 步双选至少余三槽，最长高压仅一步。第 33–39 步连续唯一，前瞻失败中位第 27 步，保留并检查中段。',
40:'开局第一列无解。前瞻策略点此列的 688 局全部失败，首对激活频率不足以解释。试调开局，但需权衡后续缺双槽增加。',
43:'前两步均可解，前瞻失败中位在第 46 步。考验尾段容量配合，先保留，重点看失败后能否理解应提前释放哪种颜色。',
48:'第 8 步取双球时余四槽，最长唯一仅两步。前排双球有六次可解的让位选择，保留。',
51:'开局分支充足，首次双选在第 12 步。虽有缺双槽终局，沿证明改选仍有解超过 85%，保留。',
52:'首五步仅一步释放，但开局分支仍多。第 32 步起连续十步唯一，第 36 步附近易满槽，试调后半列序。',
56:'无绑定。第 23 步附近高压和连续唯一选择相遇，最大消除量会误导。保留挑战样本，单独观察是否需要缓解中盘。',
58:'第 20 步后才激活，双选时有四槽。主要风险在第 32 步后的连续选择，保留。',
60:'其他合法操作中仅 29 个可通关，连续唯一步数与高压重合。优先试换位，看是否能在第 15 步后保住第二条路线。',
64:'首对在第 19 步选取，一次双选刚好两空槽。可保留或恢复空间的动作时机较多，保留。',
69:'双选在第 21 步且只余两槽。前瞻失败集中在后段，整条证明有 90 个备选，保留并复试收尾。',
72:'第 2 步就能空场双选，连续高压仅两步。激活增多对选择余地影响小，保留。',
77:'无绑定，首五步仅一次释放。失败中位第 15 步，明显早于尾段最长唯一区间。保留并检验前段颜色依赖是否可读。',
83:'第 2 步可空场双选，连续唯一最多三步，其他合法动作有七成以上仍可通关。保留为多步规划关。',
84:'成功路线到第 40 步后才激活首对，失败中位却是第 18 步。主要是中盘可行选项少，建议只调中段。',
85:'第 4 步双选时空槽充足，后半程第 31 步起才出现八步唯一段，保留并观察收尾。',
88:'第 10 步双选时仍有五槽，九个状态可以延后双选，其他动作超七成可解。保留为主动规划关。',
91:'最早在第 7 步双选，最少还有三槽，连续唯一仅两步。保留早期分色和换列选择。',
93:'第 17 步双选时仍有五槽，紧接着第 19 步起连续唯一步过长。试调同列次序，保留绑定位置。',
98:'唯一一次双选恰余两槽。第 11–14 步高压，第 21–24 步再次高压并与第 21–28 步连续唯一段重合。先保留作高压对照。',
100:'首对在第 14 步后激活，第 32–34 步连续三步四槽压力。改选空间较大，保留。',
105:'首对在第 3 步取走，开局只有两种动作。三步前瞻显著优于贪心，保留，观察连续双选前是否能看出预留顺序。',
107:'前排有较多延后双选机会，虽然实际双选多，其他合法动作近九成仍有解，保留。',
111:'两次双选都恰好两空槽，前瞻优势明显。保留，重点看玩家能否及时识别第二对。',
114:'有一次前排双球暂缺两槽，但可通过其他操作恢复。第 45 步起才集中出现唯一段，保留并复测。',
116:'连续高压达六步，但改选后仍有解超过八成。保留，验证玩家能否利用释放时机。',
124:'第 2 步可双选，后续一次双选较紧。中段选择与最大消除策略容易冲突，保留并观察双槽预留。'}
types={34:'C',40:'D',43:'A',52:'C',56:'B',77:'B',83:'A',84:'B',88:'A',98:'B'}
def amt(x):return '—' if x is None else str(x)
def num(x):return str(round(x,3)).rstrip('0').rstrip('.') if isinstance(x,float) else str(x)
def pct(x):return str(x)+'%'
def play(a):
 link='../play.html?level='+str(a['order'])
 return f"[{a['id']} {a['name']}]({link})"
def f(a,b):return f'{a}/{b}'
def dual(a,b):return f'{amt(a)}→{amt(b)}'
def bind(x):
 a=x['all']
 return f"{a['avgActivation']:.3f} / {a['avgPair']:.3f}"
def win(x):return ' / '.join(str(v) for v in x['win'])
def rating(x):return f"{x['V1']} / {x['V2']}"
def lines(t,hd,rows):
 return t+'\n\n| '+' | '.join(hd)+' |\n|'+'---|'*len(hd)+'\n'+''.join('| '+' | '.join(map(str,row))+' |\n' for row in rows)
def fix(x):
 y=old[x['order']-1]
 if x['prior']:return []
 v=o[x['id']]
 flags=[k for k in x['stage22'] if k not in ['激活增多','双选增多','释放下降超10点','连续高压']]
 if v['win'][1]-x['win'][1]>10:flags.append("释放下降超10点")
 if x['highRun']>=4 and x['highRun']>y['old']['highRun']+2 and (x['order']<=25 or y['old']['V1']<=35 or v['win'][1]>=25):flags.append("连续高压")
 for k,l in [('avgActivation','激活增多'),('avgPair','双选增多')]:
  if round(x['all'][k]*1000)-round(v['all'][k]*1000)>=500:flags.append(l)
 return flags
focus=[];early=[];hard=[];curve=[];review=[];suggest=[]
for x,b in zip(s,p):
 n=x['order'];key=x['id']
 assert x['fingerprint']==b['fingerprint'] and x['steps']==b['steps'] and x['proofActivations']==b['pairs']
 x['corrected']=fix(x)
 x['why']=comments.get(n,'');x['type']=types.get(n)
 x['suggested']=key in pro
 x['path']=b
 a=x['all'];t=x['policies'][3]
 basic=[play(x),rating(x),win(x),x['steps'],pct(x['pressure']),bind(x)]
 curve.append(basic+[f(b['highRun'],b['uniqueRun']),pct(b['recoverPct']),'对照' if key in pro else '锁定' if x['prior'] else '维持'])
 if x['group32']:
  focus.append([play(x),'、'.join(x['corrected']) or '重算未触发',x['steps'],bind(x),f(b['firstActivation'] if b['firstActivation'] is not None else '—',amt(b['firstPair'])),f(b['tightPairs'],b['pairs']) if b['pairs'] else '—',f(b['safeReserveTurns'],b['blockedTurns']),f(b['highRun'],b['uniqueRun']),f(b['releaseSteps'],b['releaseChoices']),f(b['recoverable'],b['alternatives'])+' · '+pct(b['recoverPct']),'**试换位** ' +comments[n] if key in pro else comments[n]])
 if x['beginner']:
  early.append([play(x),f(b['openingSafe'],b['openingLegal']),f(b['twoSafe'],b['twoTotal']),f(b['firstFiveSafe'],b['firstFiveLegal']),b['firstFiveReleases'],f(amt(b['firstActivation']),amt(b['firstPair'])),pct(x['pressure']),f(b['highRun'],b['uniqueRun']),x['steps'],pct(x['win'][1])+' / '+pct(x['win'][3]),amt(t['lossP50']),comments[n]])
 if x['hard']:
  hard.append([play(x),types[n],win(x),f(b['twoSafe'],b['twoTotal']),f(b['highRun'],b['uniqueRun']),pct(b['recoverPct']),b['deceptivelyGreedy'],amt(t['lossP50']),comments[n]])
 if key in pro:
  v=pro[key]['new'];z=alt[key];change=pro[key]['change']
  assert z['fingerprint']==v['fingerprint'] and x['steps']==v['steps'] and pro[key]['old']['win']==x['win']
  x['swap']=[change['column'],change['from'],change['to']]
  x['option']={k:v[k] for k in ['V1','V2','pressure','win','steps','fingerprint']}
  x['option']['path']=z
  suggest.append([play(x),f"第 {x['swap'][0]} 列 {x['swap'][1]} ↔ {x['swap'][2]}",dual(b['twoPct'],z['twoPct']),dual(b['uniqueRun'],z['uniqueRun']),dual(b['recoverPct'],z['recoverPct']),dual(b['blockedTurns'],z['blockedTurns']),dual(x['win'][3],v['win'][3]),'待策划决定'])
 if x['group32'] or x['hard'] or x['beginner'] or x['suggested']:
  review.append([n,key,x['name'],'、'.join(k for k,v in [('32关',x['group32']),('新手',x['beginner']),('高难',x['hard'])] if v),'对照' if x['suggested'] else '已锁定' if x['prior'] else '保留观察',comments[n],'','', '', ''])
assert len(focus)==32 and len(early)==len(hard)==10
assert [x['order'] for x in s if x['group32']!=bool(x['corrected'])]==[40]
table('待人工复核.csv',[['展示关','编号','动物','复核组','建议','观察重点','机型','当前体验','对照体验','策划结论'],*review])
print('review groups',len(review))
header=['展示关','编号','名称','V1','V2均分','随机%','优先释放%','优先消除%','三步前瞻%','证明步数','槽位压力%','每局实际激活','每局实际双选','激活覆盖局%','双选覆盖局%','证明激活对','四槽连续','连续唯一','可解备选','全部备选','其他选择可解%','有释放的步数','前两步可解数','合法两步总数','前瞻失败步中位','绑定恰余两槽','前排双选可推迟','前排缺双槽状态','来源','关卡指纹','A组日志SHA256','B组日志SHA256','指定32关','复算标记','有建议换位']
table('125关难度曲线.csv',[header]+[[x['order'],x['id'],x['name'],x['V1'],x['V2'],*x['win'],x['steps'],x['pressure'],*(x['all'][k] for k in ['avgActivation','avgPair','activationPct','pairPct']),x['proofActivations'],*(b[k] for k in ['highRun','uniqueRun','recoverable','alternatives','recoverPct','releaseSteps','twoSafe','twoTotal']),x['policies'][3]['lossP50'],b['tightPairs'],b['safeReserveTurns'],b['blockedTurns'],'Stage2.1' if x['prior'] else 'Stage2.2',x['fingerprint'],*(g['sha256'] for g in x['groups']),x['group32'],'、'.join(x['corrected']),x['suggested']] for x,b in zip(s,p)])
write('dashboard.json',json.dumps([{k:v for k,v in x.items() if k not in ('groups','policies','proofSha','levelSha','statsSha')} for x in s],ensure_ascii=False,separators=(',',':')))

assert len(review)==48
disclaimer="""
表内数字来自已核对指纹的历史策略逐局记录及本次五槽证明重放。列号从 1 算，点关名打开当前重制试玩。胜率按随机、优先释放、优先消除、三步前瞻排列，单位为 %。每项 2,000 局，不是玩家胜率。详见[所有关卡](../index.html)、[逐步依据](../paths/README.md)和[逐关走法](../paths/走法对照.md)。
"""
evidence="""
- 每局激活和双选是四种策略合计 8,000 局的实测次数均值，包括失败局。激活统计到达可见条件并生效的绑定，双选计两球同时入槽的实际动作。激活后不一定有机会选取。首次激活为 0 表示开局激活，空缺表示无事件。每关激活与双选的覆盖局比例另见 CSV。
- 恰两槽指证明中双选时刚好有两个空位。可推迟指双球都到列首，另选一个可解动作后仍可保留或恢复双槽的决策点。缺槽表示已到列首但临时仅一空位。两类状态可能交叠。[按绑定对查看](../paths/绑定时机.csv)。
- 连续高压为稳定后至少四槽已占的最长步数。连续唯一只计有多种合法动作但仅一种有解，排除只剩一种合法操作。每个位置都有实际分支校验。释放步为结算释放至少一球的证明步，有释放解为该步存在至少一种可通关且会释放球的选法。
- 改选有解以证明上各步的其他合法动作为分母，绑定两端发起合为同一动作。当前共 8,799 / 12,409 个可通关备选，未决 0。开局两步另按发起列穷举，有 1,614 / 1,677 种可解列序，合并同一个绑定的两端后有 1,565 / 1,624 个可解动作组，未决 0。结论限于这些状态，不能推广到任意中盘，也不能保证任意失误都能补救。
"""
write("32关难度偏差复核.md", """# 指定的 32 关逐关复核

仍按原名单逐关检查，未按阈值批量降难。**4 关**另做同列换位对照，分别为 16、40、60、93。其余 28 关保留当前配置。另有 4 项提议来自新手和高难专项。

## 对 Stage2.2 汇总的更正

460 份原版与重制版日志的分组统计总量一致。发现 18 项合并策略的部分派生量不符，其中 14 项涉及胜率。原报告未核对所有派生量，历史写入原因未能复现。[逐项旧值和复算值](../paths/派生指标核查.md)。本报告以各组胜场和逐局轨迹为准，无历史文件改写，未改 V1 或 V2 公式。

1. 第 9 关原版释放策略应为 624/2,000 即 31.20%，此前误列为 0%。重制版 169/2,000 即 8.45%，下降 **22.75 个百分点**。此前没有下降超过 10 点的结论有误。第 13 关随机从 0.50% 升到 17.60%，也不宜沿用旧的下降判断。
2. 第 40 关平均激活数 0.57775 → 1.06775，平均双选数 0.021375 → 0.3735，增量均小于 0.5。按原条件复算，115 关中有 31 关触发，和原 32 关只差第 40 关。首列开局无解仍值得复核。
""" +disclaimer+evidence+lines("## 逐关判断",['关卡','复算标记','步数','每局激活 / 双选','首次激活后步 / 首次双选步','恰两槽 / 双选总数','可推迟 / 缺槽','连续高压 / 唯一','释放步 / 有释放解','改选有解 / 备选','建议和依据'],focus))
write("新手关卡专项.md","""# 前十关的学习节奏

**第 10 关优先对照。** 四个首选都有路，但第二次点击后一半组合已无解。2,000 局三步前瞻的 1,589 次失败中，1,580 次发生在前十步。主证明首次激活发生在第 37 步后，首次双选在第 39 步。先验证前半列能否释放，避免把早败归因于后段绑定。建议配置交换第一列第 4 与第 7 颗球。前两步可解从 8/16 到 16/16，前瞻由 20.55% 到 65.20%，仍需人测节奏是否过松。

**其余四个重点关先保留。** 第 4 关首对可在第 2 步选，失败后可以直观看到预留双槽的意义。第 5 关在中段引入双选，首次需要提前考虑释放。第 7 关前瞻从前一关的 97.20% 降至 41.25%，但随机为 49.85%，两步组合全可解，前瞻失败步中位为 37。建议看后段能否从误选中学习，避免把算法偏好误判为开局过难。第 9 关释放策略下降明显，但优先消除为 56%，前瞻 98.35%，可让玩家比较先清哪种颜色更划算。

第 1、2、3 关沿用已验收配置。第 12 关也已锁定。建议不提示答案先试玩一次，记录首次移动、首次留两槽、首次受阻步与重试时改变的列。实际玩家失败频率与学习感受尚待核实。
""" +disclaimer+lines("## 新手逐关结果",['关卡','开局可解 / 合法','前两步可解 / 全部','前五步可解动作 / 合法','前五步释放步','首次激活 / 双选','压力','连续高压 / 唯一','步数','释放 / 前瞻','前瞻失败步中位','复核重点'],early))
write("高难度关卡专项.md","""# 十个低策略胜率关卡的原因辨别

- **A 有规划价值**。第 43、83、88 关开局两步全部可解。第 43 关主要难在收尾，第 83、88 关可解的其他选择超过七成。保留挑战。
- **B 可选余地偏少**。第 56、77、84、98 关证明外可行选择不足一半。第 56、77 关没有绑定，先观察选色能否学会。第 98 关检查能否在高压阶段保住双槽。第 84 关另给中段换位试玩。
- **C 连续唯一过长**。第 34、52 关有 12 步和 10 步连续唯一的局部瓶颈。建议用相同操作长度的版本对照，均缩短到 7 步。
- **D 队列时机问题**。第 40 关开局第一列合法但不可解。三步前瞻试了该列 688 次，无胜局。建议版本三种首选均可通关，但后续缺双槽决策由 2 处增至 5 处，需要权衡。未发现违反绑定规则的配置。

分类只概括主因。选择建议试玩的标准是有没有能定位并单独缓解的难点，低胜率本身不构成替换理由。下表『最大消除误导』指最大即时消除量的所有并列发起方式均无法通关的证明决策点数。
"""+disclaimer+lines('## 逐关证据',['关卡','分类','四策略胜率','可解两步 / 全部','连续高压 / 唯一','可解备选比例','最大消除误导','前瞻失败步中位','判断'],hard))
write("建议与原配置对照.md","""# 8 项待批对照

**尚未替换任何一关。** 各方案只交换一列中两颗原本未绑定的球，位置从队首算起。先试玩 10、34、60，再看 52、93。16、40、84 的收益和代价应分别判断。第 16 关释放策略从 15.50% 降为 13.15%，第 40 关开局变宽但预留双槽更难，第 84 关前瞻从 0.95% 升为 15.30%，注意是否削弱原有挑战。

[逐球 ID、评分及全部四策略](../proposals/README.md) · [表格](../proposals/compare.csv) · [八关对照试玩](../play.html?group=compare&level=10) · [待填结论](待人工复核.csv)

每个建议新执行 8,000 局，两组独立种子各四策略，每策略每组 1,000 局，合计 64,000 局。小样搜索不混入正式统计。所有建议已分别通过容量、队列、绑定、五槽求解和通关重放。百分比箭头左侧为当前重制配置，右侧为独立建议。仅待人测，没有将任何建议列为正式基线。
""" + lines("## 前后关系",['关卡','交换位置','前两步可解 %','连续唯一','可解备选 %','缺双槽','三步前瞻 %','状态'],suggest))
def numbers(rs):return [a['order'] for a in rs]
assert numbers(x for x in s if x['win'][3]<10)==[34,35,38,40,41,43,52,54,56,69,71,77,83,84,88,98]
assert numbers(x for x in s if x['win'][3]<5)==[34,56,77,84]
write("125关难度曲线.md","""# 125 关难度与压力

[打开交互曲线](../index.html) · [完整明细与指纹](125关难度曲线.csv) · [查看长图](125关难度曲线.png)

**最需要连玩的区间是 34 至 43 关。** 采用三步前瞻低于 10% 作为局部排查线，全程共 16 关，其中该区间占 6 关。出现 34–35、40–41、83–84 三组连续两关，未出现连续三关。改用低于 5% 的更严格观察线，仅第 34、56、77、84 关，无连续两关。第 41 关锁定，建议把第 40 关的两种配置分别与第 41 关联测。

**评分和策略胜率要分开读。** V2 实测范围为 4 至 55 分。按本批 V2 ≥45 观察，有 34–35 和 86–87 两组连续关。三步前瞻的低胜率区间并不完全重叠。两处筛选线均为找相邻风险的辅助视角，未当作项目正式难度分档，也未改动历史评分。

**前期波动。** 前 16 关中，第 7、10、12、16 关比上一关的三步前瞻通关率下降逾 50 个百分点。7 是后段策略差异，10 开局有明确死路，12 是锁定关，16 有连续九次唯一选择。优先对照 10、16，其他不动。

**计算依据。** 所有曲线均按原展示顺序，未使用建议版本替代。V1 和 V2 为同一重制关的项目两种评分，V2 取两组原始分数的均值。125 关使用已核指纹的 100 万局，其中 Stage2.1 的 10 关共 8 万局，Stage2.2 的 115 关共 92 万局。另重读 Stage2.2 原版 92 万局作偏差复核。合计复用 192 万局，未重复生成。早期日志缺少激活数时按实际点击路径重放并计入终局未选的激活绑定，无绑定时记零。表中压力为主证明原有平均占槽率。
""" +disclaimer+evidence+lines("## 当前重制数据",['关卡','V1 / V2','四策略胜率','证明步数','压力','每局激活 / 双选','连续高压 / 唯一','可解备选比例','建议'],curve))
t=here/'dashboard.html'
if t.exists():
 (d/'index.html').write_text(t.read_text(encoding='utf8').replace('__DATA__',(here/'dashboard.json').read_text(encoding='utf8')),encoding='utf8')
