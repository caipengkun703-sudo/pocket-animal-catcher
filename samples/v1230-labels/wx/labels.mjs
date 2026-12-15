import {label} from '../../../wechat-minigame/src/paint.ts'
import {surface,webButton} from '../../../wechat-minigame/src/web-paint.ts'

// Center-align text and measure at the final font size for narrow viewports.
function badge(c,b,x,y,width,height) {
  const font=Math.min(12,height*.61,(width-8)/b.label.length)
  const w=Math.min(width,Math.round(Math.max(3.65,b.label.length+1.2)*font))
  surface(c,{x:x-w/2,y:y-height/2,w,h:height},height/2,b.fill,b.edge,1)
  label(c,b.label,x,y,font,b.ink,750,'center')
}
export function numbered(c,box,sample,chosen) {
  const {x,y,w,h}=box
  const bg=chosen?'#4fbe78':'#fffef6', edge=chosen?'#25885f':'#b9d8d2'
  webButton(c,box,'',bg,'#1d7685',15,edge,3,14)
  label(c,sample.id.slice(1),x+w/2,y+h*.29,Math.min(17,h*.33),chosen?'#194838':'#1d7685',800,'center')
  badge(c,sample.badge,x+w/2,y+h*.70,w-8,Math.min(20,h*.35))
}
export function caption(c,sample,cx,y,width,h) {
  label(c,sample.id,cx,y+h*.217,Math.min(18,h*.25),'#234a54',800,'center')
  label(c,sample.name,cx,y+h*.495,Math.min(14,h*.22,width/sample.name.length),'#53777b',600,'center')
  badge(c,sample.badge,cx,y+h*.778,width,Math.min(21,h*.30))
}

export function legendRow(c,legend,cx,y,available) {
  const w=Math.min(75,available/legend.length)
  legend.forEach((b,i)=>{
    const x=cx+(i-(legend.length-1)/2)*w
    badge(c,b,x,y,w-15,24)
    if(i)label(c,'›',x-w/2,y-1,18,'#61838a',650,'center')
  })
}
