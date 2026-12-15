// Same standalone trial namespace on menu and play. The fragment travels locally with file: links.
export const tags=['物种清晰','辨识困难','偏简单','难度合适','偏难','双槽压力','节奏拖沓','小屏拥挤','显示异常']
export const verdicts=['待确认','通过','需调整']
const blank=()=>({verdict:0,tags:[],memo:'',at:0})
const key=s=>'pocket-animal.stage31.manual.v1.'+s.id+'.'+s.fp
function parse(note){
  if(!note||!Number.isInteger(note.verdict)||!verdicts[note.verdict]||!Array.isArray(note.tags)||!Number.isSafeInteger(note.at)||note.at<1||typeof note.memo!=='string')return blank()
  return {verdict:note.verdict,tags:tags.filter(t=>note.tags.includes(t)),memo:Array.from(note.memo).slice(0,96).join(''),at:note.at}
}
export function notesFor(rows){
  let carried={}
  try{carried=JSON.parse(new URLSearchParams(location.hash.slice(1)).get('log'))||{}}catch{}
  const local={}
  function put(s,n){
    local[s.fp]=n
    try{localStorage.setItem(key(s),JSON.stringify(n));return true}catch{return false}
  }
  for(const s of rows){
    let prior=blank()
    try{prior=parse(JSON.parse(localStorage.getItem(key(s))))}catch{}
    const remote=parse(carried[s.fp])
    if(remote.at>prior.at)put(s,remote)
    else local[s.fp]=prior
  }
  const records=()=>Object.fromEntries(Object.entries(local).filter(([,n])=>n.at))
  const fragment=()=>location.protocol==='file:'&&Object.keys(records()).length?'#log='+encodeURIComponent(JSON.stringify(records())):''
  return {
    get:s=>local[s.fp],fragment,
    save(s,record){
      const n=parse({...record,at:Date.now()})
      const ok=put(s,n)
      try{history.replaceState(null,'',location.href.split('#')[0]+fragment())}catch{}
      return ok
    },
    export(){
      const notes=rows.filter(s=>local[s.fp].at).map(s=>({
        id:s.id,order:s.order,name:s.name,variant:s.variant,fingerprint:s.fp,
        ...local[s.fp],result:verdicts[local[s.fp].verdict]
      }))
      const file=new Blob([JSON.stringify({edition:'1.2.0-stage3.1',exportedAt:new Date().toISOString(),notes},null,2)],{type:'application/json'})
      const anchor=document.createElement('a')
      anchor.href=URL.createObjectURL(file)
      anchor.download='stage3.1-review.json'
      anchor.click()
      setTimeout(()=>URL.revokeObjectURL(anchor.href),5000)
    }
  }
}
