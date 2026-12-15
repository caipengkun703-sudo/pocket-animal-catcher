"""Recompute proposal telemetry from exact A/B per-trial traces, with strict pairing."""
from pathlib import Path
from hashlib import sha256
import gzip, json, statistics, csv
root=Path(__file__).resolve().parent
origin=root.parents[1]/"v1220"
def read(p): return json.loads(p.read_text("utf-8-sig"))
def write(p,x): p.write_text(json.dumps(x,ensure_ascii=False,separators=(',',':'))+'\n','utf8')
def hashbytes(data):return sha256(data).hexdigest()
def pct(n):return round(n*100,2)
def agg(p):
 t=p["totals"]
 assert t["runs"]==p['runs'] and p['wins']==t['wins']
 assert t['runs']==t['wins']+sum(t[k] for k in ['full','pairNeedsTwoSlots','noLegalMove'])
 return p | dict(winRate=t['wins']/t['runs'],averageSteps=t['steps']/t['runs'],averageRemaining=t['remaining']/t['runs'],averagePressure=t['pressure']/(t['steps']*5),averagePairs=t['pairs']/t['runs'],averageActivations=t['activations']/t['runs'])
summary=[]
pairs=0
choice=read(root/'search/choice.json')
source=read(origin/'analysis/REPORT.json')['records']
names=['random','release-slots','remove-pixels','lookahead']
memo={
 'R010':'第 9 关过后前瞻通关率陡降至 20.55%。把开局第 1 列的深色大容量球提前，使证明路线前 6 步不再出现唯一正确选择。观察曲线是否过缓。',
 'R016':'原路径中段连续 9 步只有一种正确选择。调整后最长 5 步，备选操作增加 2 个。优先释放策略下降 2.35 个百分点，需实际比较双槽占用和操作习惯。',
 'R034':'不含绑定，原第 10 至 21 步连续要求唯一正确选择。把第 1 列橙色球前移，拆分连续单解段，仍保留中后段高规划要求。',
 'R040':'原首步点第 1 列会进入无解分支。第 3 列另一种颜色前移后首步三种合法操作均存在通关证据。需观察首步后多选是否能缓解双槽阻塞。',
 'R052':'原后段连续 10 个决策缺少容错。只交换第 3 列相邻两球，最长降至 7 步。仍须主动规划末段清理顺序。',
 'R060':'原路径 50 步中只有 29 个可行替代操作，连续 11 步受限且有持续四槽压力。相邻调换两球后仍有 21 个唯一决策，需确认三步前瞻通关率提高后是否保留合适的挑战。',
 'R084':'原路径上的连续受限段和低备选数量叠加，三步前瞻仅 19/2000 局通关。交换第 1 列相邻两球，提高规划路线的容错，关注通关率升幅与实际难度。',
 'R093':'原中段有连续 11 步唯一选择，缩短至 6 步，同时减小四槽压力。注意局部最大消除量不一定是安全选法。'
}
for key in sorted(choice):
 item=source[int(key[1:])-1]
 assert item['id']==key and not item['frozen']
 new=read(root/'data'/f'{key}.json')
 current=read(origin/'data/new'/f'{key}.json')
 col,a,b=choice[key]
 q=current['queue'][col]
 def desc(n):
  ball=q[n]
  assert not ball.get('bond')
  return {**ball,"hex":new['palette'][ball['c']]}
 diff=dict(column=col+1,**{'from':a+1},to=b+1,front=desc(a),back=desc(b))
 q[a],q[b]=q[b],q[a]
 assert new==current
 metrics={};previous=[]
 for kind in ['old','new']:
  rev=kind=='new'
  directory=root/'data' if rev else origin/'data/new'
  analysis=(root if rev else origin)/'analysis/new'
  level=read(directory/f'{key}.json')
  s=read(directory/f'{key}.stats.json')
  proof=read(directory/f'{key}.proof.json')
  assert s['id']==key and s['fingerprint']==proof['fingerprint'] and proof['capacity']==5 and not any(proof[t] for t in ('usesTools','ad','rescue','remainingPixels'))
  assert s['branches']['unknownOperations']==0 and s['importedWithEditor'] and s['solverStatus']=='solved'
  for group in s['groups']:
   letter=group['group']
   buf=(analysis/f'{key}-{letter}.json.gz').read_bytes()
   data=json.loads(gzip.decompress(buf))
   final=read(analysis/f'{key}-{letter}.json')
   assert group['traceSha256']==hashbytes(buf)==final['traceSha256']
   assert data['seed']==group['seed'] and data['fingerprint']==s['fingerprint']==final['fingerprint'] and data['id']==level['id']
   assert data['strategies']==names and len(data['traces'])==4
   for j,rows in enumerate(data['traces']):
    assert len(rows)==1000
    pol=group['policies'][j]
    assert pol['strategy']==names[j] and pol['totals']==final['policies'][j]['totals']
    totals={k:sum(row[k] for row in rows)for k in ['pressure','pairs','activations','steps','remaining']}
    totals.update(runs=len(rows),wins=sum(row['failure']=='none' for row in rows))
    for reason in ['full','pairNeedsTwoSlots','noLegalMove']:totals[reason]=sum(row['failure']==reason for row in rows)
    assert totals==pol['totals']
    if rev:
     i=(0 if letter=='A' else 4)+j
     assert previous[i]==[t['seed'] for t in rows]
     pairs+=len(rows)
    else: previous.append([t['seed'] for t in rows])
   group['policies']=list(map(agg,group['policies']))
  for j,p in enumerate(s['policies']):
   assert p['strategy']==names[j] and p['runs']==2000
   assert p['totals']=={k:sum(g['policies'][j]['totals'][k] for g in s['groups'])for k in p['totals']}
  s['policies']=list(map(agg,s['policies']))
  if rev: write(directory/f'{key}.stats.json',s)
  p=s['policies']
  metrics[kind]=dict(file=('proposals/data/' if rev else 'samples/v1220/data/new/')+key+'.json',fingerprint=proof['fingerprint'],
   width=level['board']['width'],height=level['board']['height'],pixels=s['pixels'],balls=s['balls'],steps=s['steps'],peak=s['peak'],pairs=s['pairs'],
   actualActivations=len(proof['bonds']['activations']),V1=s['score'],V2=statistics.mean(g['scoreV2']for g in s['groups']),seeds=[g['seed']for g in s['groups']],
   pressure=pct(s['pressure']['averageOccupancy']),highRun=s['metrics']['highRun'],high=pct(s['highRatio']),unique=s['metrics']['longestUnique'],uniqueCount=s['metrics']['uniqueCount'],unknown=s['metrics']['unknown'],alternatives=s['alternativeWins'],releaseSteps=s['freeSlotSteps'],maxSameColor=s['maxColorRun'],pixelsPerStep=round(s['pixelsPerStep'],3),
   actualActivationsAvg=round(sum(t['totals']['activations']for t in p)/8000,3),actualSelectionsAvg=round(sum(t['totals']['pairs']for t in p)/8000,3),
   solverMs=round(s['solverMs'],3),policySeconds=round(sum(g['elapsedSeconds']for g in s['groups']),3),
   win=[pct(t['totals']['wins']/t['runs'])for t in p],strategies=p)
 assert metrics['old']['fingerprint']==item['new']['fingerprint']
 for k in ('width','height','pixels','balls','steps','pairs','actualActivations','seeds'):
  assert metrics['old'][k]==metrics['new'][k]
 summary.append({k:v for k,v in item.items()if k in ('id','order','name','category','animalId','levelId','internalOrder','frozen','version')}|metrics|{'change':diff,'reason':memo[key]})
assert pairs==len(summary)*8000
write(root/'REPORT.json',dict(levels=len(summary),matchedTrials=pairs,records=summary))
for r in summary:
 print(r['id'],r['old']['win'],r['new']['win'],r['new']['V2'],r['new']['unique'])
