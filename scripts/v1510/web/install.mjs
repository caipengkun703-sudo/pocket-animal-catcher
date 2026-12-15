import {copyFileSync,cpSync,mkdirSync,readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
const here=fileURLToPath(new URL('.',import.meta.url))
const source=resolve(here,'../../../wechat-minigame/dist-stage51')
const root=resolve(process.argv[2]||'D:/AnimalCatcher/v120-stage5.1-review')
const local=join(root,'wechat-local'),web=join(root,'web')
mkdirSync(web,{recursive:true})
const cfg=JSON.parse(readFileSync(join(source,'project.config.json')))
if(cfg.appid!=='touristappid')throw Error('local build required')
const bin={}
for(const file of readdirSync(source,{recursive:true,withFileTypes:true})){
  if(!file.isFile())continue
  const path=join(file.parentPath,file.name)
  const rel=path.slice(source.length+1).replaceAll('\\','/')
  if(!/^(assets\/|gallery(0[1-9]|10)\/|game\.(js|json)$|project\.config\.json$)/.test(rel))throw Error(rel)
  const bytes=readFileSync(path)
  if(file.name.endsWith('.bin'))bin[rel]=bytes.toString('base64')
  if(rel==='game.js'&&/adunit-[0-9a-f]{16}/i.test(bytes.toString()))throw Error('unexpected ad units')
}
cpSync(source,local,{recursive:true})
for(const name of ['host.js','index.html','local.css'])copyFileSync(join(here,name),join(web,name))
writeFileSync(join(web,'binary.js'),'window.stage51Textures='+JSON.stringify(bin)+'\n')
console.log('local',local,'web',web,'webp binary aliases',Object.keys(bin).length)
