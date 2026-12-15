// Build a human-readable worksheet from the independently validated branch paths.
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {dirname} from 'node:path'
const root=dirname(fileURLToPath(import.meta.url))
const load=p=>JSON.parse(readFileSync(root+'/'+p+'.json','utf8'))
function csv(f,list){
 const escape=v=>'"'+String(v??'').replaceAll('"','""')+'"'
 writeFileSync(root+'/'+f+'.csv','\ufeff'+list.map(row=>row.map(escape).join(',')).join('\r\n')+'\r\n')
}
const good=t=>t.status==='solvable'
const bad=t=>t.status==='unsolvable'||t.status==='failure'
const status={solvable:'有完整解',failure:'立即失败',unsolvable:'后续无解',unknown:'未知'}
const labels=['首步可解/可点','两步可解/合法','非证明备选可解/全部','修复空间下界%','激活后首双选','双选数','仅剩两槽双选数','两球同到首行可点回合','两球同到首行但缺两槽回合','另选仍可解且保留两槽回合','证明释放步数','可选可解释放步数','至少四槽最长连续步数','连续唯一最长步数','连续唯一起始步','优先消除最多必错步数']
const h=['方案','编号','动物']
const summary=[[...h,...labels]]
const first=[[...h,'第1步点击列','第2步点击列','首次操作球ID','第二次操作球ID','后续结论','一条完整可解列序列（含前两步）']]
const links=[[...h,'球ID','激活时已完成步数','同时处于首行在第几步前','正式双选步','刚好余几空槽','此前可点窗口含当步','占四槽暂不可点','另选且下步有两空槽可解窗口','从激活至选中前有释放的步数']]
const variants=t=>t.options.flatMap(o=>o.variants)
const tempting=t=>{
 const choices=variants(t)
 const max=Math.max(...choices.map(v=>v.removed))
 return choices.filter(v=>v.removed===max).every(bad)
}
const focus=[]
const start=['# 实际走法与风险点','',
'所有列号按画面从左至右 1 到 4。重开后依次点击「此前已选列」，在对应步骤比较下表两列操作。数字为点选列号，无需连点。请等到有空位后再操作。每行仅说明指定证明前缀下的局面。','',
'优先选出最大消除量必然走入无解的节点。若无此类节点，选出证明路径上有风险的第一个选择。若全程所有邻近选择均可解，则展示首个绑定点或第一步，风险列留空。只有一条证明的相邻分支得到检验，不据此判断其他开局的死局概率。']
for(const [file,folder,title] of [['summary','current','当前'],['proposals','proposals','建议']]){
 focus.push('','## '+title+'配置','',
 '| 编号 | 此前已选列 | 对照步 | 有解列（消除格） | 失败列（消除格） | 观察点 |','|---|---|---:|---|---|---|')
 for(const r of load(file)){
  const {turns,pairTrace,openings}=load(folder+'/'+r.id)
  const group=[title,r.id,r.name]
  summary.push([...group,r.openingSafe+'/'+r.openingLegal,r.twoSafe+'/'+r.twoTotal,r.recoverable+'/'+r.alternatives,r.recoverPct,r.firstPair,r.pairs,r.tightPairs,r.readyTurns,r.blockedTurns,r.safeReserveTurns,r.releaseSteps,r.releaseChoices,r.highRun,r.uniqueRun,r.uniqueStart,r.deceptivelyGreedy])
  for(const p of openings)for(const v of p.variants)first.push([...group,...v.columns,p.first,p.second,status[v.status],good(v)?[...v.columns,...v.solution].join(' '):''])
  for(const p of pairTrace)links.push([...group,p.key,p.activation,p.firstFront,p.pick,p.free,p.clickable,p.blocked,p.reserve,p.releaseStepsBefore])
  const t=turns.find(tempting)??turns.find(t=>variants(t).some(bad))??turns.find(t=>t.taken===2)??turns[0]
  const fail=variants(t).filter(bad).sort((a,b)=>b.removed-a.removed)[0]
  const prefix=turns.slice(0,t.step-1).map(t=>t.column).join('')||'开局'
  let label=fail?(tempting(t)?'只取最大消除量会失败':'对照安全路线')+'，'+status[fail.status]:t.taken===2?'检查首次双选':'观察首步'
  focus.push('| '+r.id+' '+r.name+' | '+prefix+' | '+t.step+' | '+t.column+'（'+t.removed+'） | '+(fail?fail.column+'（'+fail.removed+'）':'—')+' | '+label+' |')
 }
}
csv('证明路径汇总',summary)
csv('开局两步',first)
csv('绑定时机',links)
writeFileSync(root+'/走法对照.md',[...start,...focus].join('\n')+'\n')
