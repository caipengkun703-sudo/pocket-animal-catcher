import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const read=f=>readFileSync(f,'utf8'), partial=process.argv.includes('--partial')
const catalog=JSON.parse(read('../'+(partial?'partial':'catalog')+'.json'))
const data=catalog.map(x=>{
 const stem=(x.sample?'../../v120/':'../')+'art/'+x.id
 return {...x,src:'data:image/png;base64,'+readFileSync(stem+'.png').toString('base64'),palette:JSON.parse(read(stem+'.json')).palette}
})
writeFileSync('index.html',read('home.html').replace('/*PACK*/',()=>JSON.stringify(data).replaceAll('<','\\u003c')).replace('/*SCRIPT*/',()=>read('home.js')))
console.log(data.length)
