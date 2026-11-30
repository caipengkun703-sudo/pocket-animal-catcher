// Wall-clock durations include background time; only settled sessions enter the mean.
export function playtestSummary(backup, events) {
  if(backup.format!=='animal-catcher-internal-playtest')throw Error('请选择内部测试数据');
  const rows=new Map(),counts={};
  const sessions=Object.values(backup.economy?.sessions??{}).sort((a,b)=>a.createdAt-b.createdAt);
  for(const s of sessions){
    const key=s.levelId+'@'+s.version;
    const row=rows.get(key)??{levelId:s.levelId,version:s.version,entries:0,wins:0,losses:0,exits:0,open:0,firstResult:s.status,settled:0,totalMs:0,revives:0,tools:0};
    rows.set(key,row);row.entries++;row.revives+=s.revives;
    const column={won:'wins',lost:'losses',exited:'exits'}[s.status];
    if(column){row[column]++;row.settled++;row.totalMs+=Math.max(0,s.settledAt-s.createdAt);}else row.open++;
  }
  const seen=new Set(),tutorials={},ads={};
  for(const e of events){
    if(e.scope!=='internal'||seen.has(e.eventId))continue;
    seen.add(e.eventId);counts[e.type]=(counts[e.type]??0)+1;
    if(e.type==='tutorial_complete')tutorials[e.params.lesson]=(tutorials[e.params.lesson]??0)+1;
    if(e.type.startsWith('ad_')&&e.params.simulated)ads[e.type]=(ads[e.type]??0)+1;
    const row=rows.get(e.levelId+'@'+e.levelVersion);
    if(e.type==='tool_use'&&row)row.tools++;
  }
  return {format:'animal-catcher-playtest-summary',version:1,events:counts,tutorialCompletions:tutorials,simulatedAds:ads,
    animalsUnlocked:Object.keys(backup.player?.unlocked??{}).length,
    levels:[...rows.values()].map(({totalMs,...row})=>({...row,meanSettledDurationMs:row.settled?Math.round(totalMs/row.settled):null}))};
}
export function summaryCsv(summary){
  const lines=[['group','metric','levelId','version','value']];
  for(const [group,values] of Object.entries({events:summary.events,tutorial:summary.tutorialCompletions,simulatedAds:summary.simulatedAds,collection:{animalsUnlocked:summary.animalsUnlocked}}))
    for(const [metric,value] of Object.entries(values))lines.push([group,metric,'','',value]);
  for(const {levelId,version,...metrics} of summary.levels)
    for(const [metric,value] of Object.entries(metrics))lines.push(['level',metric,levelId,version,value??'']);
  const quote=x=>'"'+String(x).replace(/^[=+@\-\t\r]/,m=>"'"+m).replaceAll('"','""')+'"';
  return '\ufeff'+lines.map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n';
}
