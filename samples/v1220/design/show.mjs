import {chromium} from 'playwright-core'
import {readFileSync} from 'node:fs'
const [team,...nums]=process.argv.slice(2),data=[],src=f=>readFileSync(new URL(f,import.meta.url))
for (const n of nums){
 const id='R'+n.padStart(3,'0'),hd='data:image/png;base64,'+src('../art/'+id+'-hd.png').toString('base64')
 data.push({id,hd,...(team.endsWith('hd')?{}:JSON.parse(src(team[0]+'/'+id+'.json')))})
}
const b=await chromium.launch({channel:'chrome'}),cols=team.endsWith('hd')?5:3
try{
 const p=await b.newPage({viewport:{width:cols*(cols===5?210:395),height:Math.ceil(nums.length/cols)*228}})
 await p.setContent('<style>body{margin:0;display:grid;grid-template-columns:repeat('+cols+',1fr);background:#fff4dc}section{height:228px;text-align:center}img{object-fit:contain;vertical-align:middle}canvas{vertical-align:middle}</style>')
 await p.evaluate(async data=>{
 for(const {id,hd,rows,name,palette} of data){
 const section=document.body.appendChild(document.createElement('section')),im=new Image();im.src=hd;im.width=rows?155:200;im.height=204;section.append(im)
 if(rows){
 const c=section.appendChild(document.createElement('canvas')),ctx=c.getContext('2d'),u=Math.floor(Math.min(228/rows[0].length,201/rows.length))
 c.width=u*rows[0].length;c.height=u*rows.length
 rows.forEach((r,y)=>[...r].forEach((s,x)=>{if(s!=='.'){ctx.fillStyle=palette[+s];ctx.fillRect(x*u,y*u,u,u)}}))
 }
 section.appendChild(document.createElement('div')).textContent=id+' '+(name||'')
 await im.decode()
 }
 },data)
 await p.screenshot({path:'node_modules/.sheet-'+team+'.png'})
}finally{await b.close()}
