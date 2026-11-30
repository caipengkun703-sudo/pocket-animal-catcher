import type { FastifyInstance,FastifyReply,FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import type { Admin } from './accounts.js'
import { audit } from './accounts.js'
import { transaction } from './db.js'
import { validCsrf } from './security.js'
import { ContentError, dataHash, noRecord, type Actor } from './content-model.js'
import { snapshot } from './content-store.js'
import { publicLevel } from './content-release.js'
import { assetBytes,configureLevel,editAnimal,importEntries,preview,publish,reorder,restoreLevel,rollback,upload,workspace } from './content-service.js'

type Schema = Record<string,unknown>
const str=(maxLength:number,minLength=1)=>({type:'string',minLength,maxLength})
const int=(minimum=0)=>({type:'integer',minimum,maximum:2147483647})
const id={type:'string',pattern:'^(?!(?:__proto__|prototype|constructor)$)[A-Za-z0-9_-]{1,80}$'}
const obj=(properties:Schema,required=Object.keys(properties),additionalProperties=false)=>({type:'object',properties,required,additionalProperties})
const body=(rest:Schema,required=Object.keys(rest))=>obj({revision:int(),...rest},['revision',...required])
const sha={type:'string',pattern:'^[a-f0-9]{64}$'}
const version={type:'string',pattern:'^[1-9][0-9]{0,9}$'}
function numberId(raw:string) {
  const value=Number(raw)
  if (!Number.isInteger(value) || value<1 || value>2147483647) throw new ContentError(400,'INVALID_REQUEST','版本号超出范围')
  return value
}
const entrySchema=obj({levelId:id,animalId:id,name:str(160),level:{type:'object'},proof:{type:'object'},
  analysisSummary:{anyOf:[{type:'object'},{type:'null'}]},expectedVersion:int()},
  ['levelId','animalId','name','level','proof'],true)
type Session = (req:FastifyRequest)=>Promise<{admin:Admin;token:string}>
type Call = (r:FastifyRequest,p:FastifyReply)=>Promise<unknown>
type Access = 'public'|'viewer'|'admin'|'write'
type RouteSchema = {params?: ReturnType<typeof obj>; body?:Schema}
export function registerContentRoutes(app:FastifyInstance,pool:Pool,session:Session) {
  const paths:Record<string,Record<string,unknown>>={}
  function route(method:'GET'|'POST',url:string,summary:string,access:Access,schema:RouteSchema,handler:Call,binary=false,bodyLimit?:number) {
    const docPath=url.replace(/:([A-Za-z][A-Za-z0-9]*)/g,'{$1}')
    const parameters=Object.entries(schema.params?.properties??{}).map(([name,schema])=>({name,in:'path',required:true,schema}))
    const dataResponse=binary?{'image/png':{schema:{type:'string',format:'binary'}}}:
      {'application/json':{schema:obj({ok:{enum:[true]},data:{},requestId:{type:'string'}})}}
    const spec={summary,parameters,security:access==='public'?[]:[access==='write'?{adminCookie:[],csrfToken:[]}:{adminCookie:[]}],
      ...(schema.body?{requestBody:{required:true,content:{'application/json':{schema:schema.body}}}}:{}),
      responses:{'200':{description:'成功',content:dataResponse},default:{description:'标准错误信封，包含 error.code、error.message 和 requestId'}}}
    ;(paths[docPath]??={})[method.toLowerCase()]=spec
    app.route({method,url,bodyLimit,schema:{...schema,hide:true},
      ...(access==='public'?{config:{rateLimit:{max:4000,timeWindow:60000,groupId:'public-content'}}}:{}),
      onRequest:async req=>{
        if (access==='public') return
        const {admin,token}=await session(req)
        if (access!=='viewer' && admin.role!=='admin') {
          await audit(pool,'content.forbidden',admin.id,req.id)
          throw new ContentError(403,'FORBIDDEN','需要管理员权限')
        }
        if (access==='write' && !validCsrf(token,req.headers['x-csrf-token'])) {
          await audit(pool,'content.csrf_denied',admin.id,req.id)
          throw new ContentError(403,'CSRF_DENIED','请刷新后台后重试')
        }
        actors.set(req,{id:admin.id,requestId:req.id})
      },
      handler:async(req,reply)=>{
        const data=await handler(req,reply)
        if (access==='public' && schema.params) reply.header('Cache-Control','public, max-age=31536000, immutable')
        if (binary) return reply.type('image/png').send(data)
        return {ok:true,data,requestId:req.id}
      }})
  }
  const actors=new WeakMap<FastifyRequest,Actor>()
  const actor=(r:FastifyRequest)=>actors.get(r)!
  const params=(r:FastifyRequest)=>r.params as Record<string,string>
  function post<T extends {revision:number}>(path:string,label:string,schema:Schema,cb:(a:Actor,b:T)=>Promise<unknown>,limit?:number) {
    route('POST','/api/admin/'+path,label,'write',{body:schema},async req=>cb(actor(req),req.body as T),false,limit)
  }
  route('GET','/api/admin/content','关卡、动物及发布工作区','viewer',{},()=>workspace(pool))
  route('GET','/api/admin/levels/:levelId','私有关卡历史、分析与通关证明','admin',{params:obj({levelId:id})},async req=>{
    const {rows}=await pool.query(`SELECT v.version,COALESCE(v.display_name,l.name) AS name,v.animal_id AS "animalId",
      v.fingerprint,v.created_at AS "createdAt",v.level_data AS level,v.proof,v.analysis_summary AS "analysisSummary"
      FROM level_versions v JOIN official_levels l ON l.id=v.level_id WHERE v.level_id=$1 ORDER BY v.version DESC`,[params(req).levelId])
    if (!rows.length) throw noRecord('关卡')
    return {versions:rows}
  })
  route('GET','/api/admin/releases/:releaseId','内部完整发布清单与发布记录','admin',{params:obj({releaseId:version})},req=>
    transaction(pool,async c=>{
      const record=await snapshot(c,numberId(params(req).releaseId))
      const {rows:[release]}=await c.query(`SELECT s.note,s.published_at AS "publishedAt",COALESCE(a.username,'系统初始化') AS "publishedBy"
        FROM release_snapshots s LEFT JOIN admins a ON a.id=s.published_by WHERE s.id=$1`,[record.releaseId])
      return {...record,...release,animalCatalogVersion:dataHash({categories:record.manifest.categories,animals:record.manifest.animals})}
    }))
  route('GET','/api/admin/animals/:animalId','动物素材和资料版本','viewer',{params:obj({animalId:id})},async req=>{
    const {rows}=await pool.query('SELECT version,profile,assets,created_at AS "createdAt" FROM animal_versions WHERE animal_id=$1 ORDER BY version DESC',[params(req).animalId])
    if (!rows.length) throw noRecord('动物')
    return {versions:rows}
  })
  route('GET','/api/admin/assets/:sha256','后台素材预览','viewer',{params:obj({sha256:sha})},req=>assetBytes(pool,params(req).sha256),true)
  post<{revision:number;entries:Parameters<typeof importEntries>[3]}>('levels/import','单个或批量导入，原子写入',body({
    entries:{type:'array',minItems:1,maxItems:100,items:entrySchema}
  }),(a,b)=>importEntries(pool,a,b.revision,b.entries),8*1024*1024)
  post<Parameters<typeof configureLevel>[2]>('levels/configure','编辑关卡名称、启用状态',body({
    levelId:id,name:str(160),enabled:{type:'boolean'}
  },['levelId']),(a,b)=>configureLevel(pool,a,b))
  post<{revision:number;levelIds:string[]}>('levels/order','重排目录',body({
    levelIds:{type:'array',maxItems:10000,uniqueItems:true,items:id}
  }),(a,b)=>reorder(pool,a,b.revision,b.levelIds),1024*1024)
  post<{levelId:string;version:number;revision:number}>('levels/restore','复制历史版本至新草案版本',body({levelId:id,version:int(1)}),
    (a,b)=>restoreLevel(pool,a,b.revision,b.levelId,b.version))
  post<Parameters<typeof editAnimal>[2]>('animals/edit','编辑动物资料',body({
    animalId:id,name:str(80),description:str(4000,0),enabled:{type:'boolean'}
  },['animalId']),(a,b)=>editAnimal(pool,a,b))
  post<Parameters<typeof upload>[2]>('animals/upload','上传 PNG 生成新素材版本',body({
    animalId:id,kind:{type:'string',enum:['collection','silhouette']},base64:str(2796204)
  }),(a,b)=>upload(pool,a,b),3*1024*1024)
  post<{revision:number}>('releases/preview','独立验证和预览待发布清单',body({}),(_a,b)=>preview(pool,b.revision))
  post<{revision:number;note:string}>('releases/publish','原子发布清单',body({note:str(1000)}),(a,b)=>publish(pool,a,b.revision,b.note))
  post<{revision:number;releaseId:number}>('releases/rollback','复验历史版本并切换发布指针',
    body({releaseId:int(1)}),(a,b)=>rollback(pool,a,b.revision,b.releaseId))

  route('GET','/api/public/current','当前公开版本指针','public',{},async()=>{
    const {rows:[row]}=await pool.query('SELECT s.id AS "releaseId",s.sha256 FROM release_head h JOIN release_snapshots s ON s.id=h.active_id WHERE h.singleton')
    if (!row) throw noRecord('正式发布')
    return row
  })
  route('GET','/api/public/releases/:releaseId','固定版本公开清单','public',{params:obj({releaseId:version})},(req,reply)=>{
    return transaction(pool,c=>snapshot(c,numberId(params(req).releaseId)))
  })
  route('GET','/api/public/releases/:releaseId/levels/:levelId/:version','固定版本公开关卡','public',
    {params:obj({releaseId:version,levelId:id,version})},(req,reply)=>{
      const p=params(req)
      return transaction(pool,c=>publicLevel(c,numberId(p.releaseId),p.levelId,numberId(p.version)))
    })
  route('GET','/api/public/releases/:releaseId/assets/:sha256','固定版本 PNG','public',
    {params:obj({releaseId:version,sha256:sha})},(req,reply)=>{
      return assetBytes(pool,params(req).sha256,numberId(params(req).releaseId))
    },true)
  app.get('/api/content/openapi.json',{schema:{hide:true},onRequest:async req=>{await session(req)}},async()=>({
    openapi:'3.1.0',info:{title:'动物捕捉器内容与发布 API',version:'0.24.1'},
    components:{securitySchemes:{adminCookie:{type:'apiKey',in:'cookie',name:'ac_admin_v1'},csrfToken:{type:'apiKey',in:'header',name:'X-CSRF-Token'}}},paths
  }))
}
