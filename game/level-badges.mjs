import scores from './level-badge-data.mjs'

// Player-facing labels only. V2 itself, its editor tiers and each level stay intact.
const badges=[
  {rank:1,label:'轻松',ink:'#1b6545',fill:'#e2f8de',edge:'#8fc894'},
  {rank:2,label:'普通',ink:'#235b89',fill:'#e3f3ff',edge:'#91bedc'},
  {rank:3,label:'困难',ink:'#954108',fill:'#ffebcb',edge:'#eeb366'},
  {rank:4,label:'挑战',ink:'#932f50',fill:'#ffe2ec',edge:'#e39bb5'}
].map(Object.freeze)

export function badgeForScore(score){
  if(!Number.isFinite(score)||score<0||score>100)return null
  return badges[score<=20?0:score<=30?1:score<=40?2:3]
}

// Named variants are for the isolated trial whose data is verified at build time.
export function difficultyBadge(levelId,variant='current'){
  const row=scores[levelId]
  if(!Array.isArray(row))return null
  const item=variant==='proposal'?row[2]:variant==='current'?row[1]:variant==='original'?row[0]:null
  return item?badgeForScore(item[1]):null
}

// Production cards carry their release fingerprint. An unmeasured revision must
// never inherit an earlier label merely because the two boards share an ID.
export function badgeForEntry(entry){
  const row=scores[entry.levelId],hash=entry.fingerprint??entry.sha256??entry.proof?.fingerprint
  if(!Array.isArray(row)||!hash)return null
  const item=row.find(([digest])=>digest===hash)
  return item?badgeForScore(item[1]):null
}
