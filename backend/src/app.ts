import { registerContentRoutes } from './content-routes.js'
import { ContentError } from './content-model.js'
import Fastify, { LogController, type FastifyRequest, type FastifyReply } from 'fastify'
import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import swagger from '@fastify/swagger'
import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import type { Settings } from './config.js'
import { audit, authenticate, currentAdmin, listAudit, revoke } from './accounts.js'
import { csrf, validCsrf } from './security.js'
import { databaseReady, migrationFiles } from './migrations.js'
import { adminData, auditData, emptyQuery, healthData, loginBody, logoutData, overviewData, responses, secured } from './contracts.js'

const cookieName = 'ac_admin_v1'
const loopbackPeers = new Set(['127.0.0.1','::1','::ffff:127.0.0.1'])
const healthRoutes = new Set(['/api/health/live','/api/health/ready'])

function isInternalProbe(req:FastifyRequest) {
  const peer = req.raw.socket.remoteAddress
  return req.method === 'GET' && Boolean(peer && loopbackPeers.has(peer)) &&
    healthRoutes.has(req.routeOptions.url ?? '')
}
class Fault extends Error {
  constructor(readonly statusCode: number, readonly code: string, message: string) { super(message) }
}
const denied = () => new Fault(401,'UNAUTHENTICATED','请先登录管理后台')
const ok = <T>(req: FastifyRequest, data:T) => ({ok:true,data,requestId:req.id})
const reject = (req:FastifyRequest, reply:FastifyReply, status:number, code:string, message:string) =>
  reply.code(status).send({ok:false,error:{code,message},requestId:req.id})

export async function createApp(config:Settings, pool:Pool) {
  const app = Fastify({
    logger:{level:config.logLevel}, logController:new LogController({disableRequestLogging:true}), trustProxy:false,
    requestIdHeader:false, genReqId:() => randomUUID(), bodyLimit:8192, requestTimeout:15000,
    ajv:{customOptions:{coerceTypes:false,removeAdditional:false,useDefaults:false}}
  })
  const files = await migrationFiles()
  const cookieOptions = {path:'/api', httpOnly:true, sameSite:'strict' as const, secure:config.secureCookie}
  async function session(req:FastifyRequest) {
    const token = req.cookies[cookieName]
    const admin = await currentAdmin(pool,token)
    if (!admin || !token) throw denied()
    return {admin,token}
  }
  app.addHook('onRequest',async (req,reply) => {
    reply.header('X-Request-Id',req.id).header('Cache-Control','no-store').header('X-Content-Type-Options','nosniff')
    if (req.headers.origin && !config.origins.includes(req.headers.origin)) throw new Fault(403,'ORIGIN_DENIED','来源不受信任')
  })
  app.addHook('onResponse',async (req, reply) => {
    // Never write raw URLs, query values, credentials or request bodies to logs.
    req.log.info({method:req.method,route:req.routeOptions.url ?? '(unmatched)',status:reply.statusCode,elapsedMs:reply.elapsedTime}, 'request')
  })
  await app.register(cors,{origin:config.origins,credentials:true,methods:['GET','POST'],allowedHeaders:['Content-Type','X-CSRF-Token'],maxAge:600})
  await app.register(cookie)
  await app.register(rateLimit,{max:config.rateMax,timeWindow:60000,cache:10000,allowList:isInternalProbe,
    errorResponseBuilder:() => new Fault(429,'RATE_LIMIT','请求过于频繁，请稍后再试')})
  await app.register(swagger,{openapi:{openapi:'3.0.3',info:{title:'动物捕捉器管理 API',version:'0.24.0'},
    components:{securitySchemes:{adminCookie:{type:'apiKey',in:'cookie',name:cookieName},csrfToken:{type:'apiKey',in:'header',name:'X-CSRF-Token'}}}}})
  app.setErrorHandler((error: Error & {statusCode?:number, code?:string, validation?:unknown},req,reply) => {
    if (error instanceof Fault || error instanceof ContentError) return reject(req,reply,error.statusCode,error.code,error.message)
    if (Array.isArray(error.validation) && req.routeOptions.url==='/api/admin/levels/import') {
      const issue=error.validation[0]
      const index=Number(/^\/entries\/(\d+)/.exec(issue?.instancePath ?? '')?.[1])
      const levelId=(req.body as {entries?:Array<{levelId?:unknown}>} | null)?.entries?.[index]?.levelId
      const position=typeof levelId==='string'?levelId.slice(0,80):Number.isInteger(index)?'第 '+(index+1)+' 项':'批量目录'
      return reject(req,reply,400,'INVALID_REQUEST','关卡 '+position+'：'+(issue?.instancePath??'')+' '+(issue?.message??'参数错误'))
    }
    if (error.validation || error.statusCode === 400) return reject(req,reply,400,'INVALID_REQUEST','请求参数或 JSON 格式不正确')
    if (error.statusCode === 415) return reject(req,reply,415,'UNSUPPORTED_MEDIA','请使用 application/json')
    if (error.statusCode === 413) return reject(req,reply,413,'REQUEST_TOO_LARGE','请求超过大小限制')
    if (error.statusCode === 429) return reject(req,reply,429,'RATE_LIMIT','请求过于频繁，请稍后再试')
    req.log.error({component:'api',requestId:req.id},'request failed')
    return reject(req,reply,500,'INTERNAL_ERROR','服务暂时无法处理请求，请凭请求编号排查')
  })
  app.setNotFoundHandler((req,reply) => reject(req,reply,404,'NOT_FOUND','未找到接口'))

  app.get('/api/health/live',{schema:{summary:'进程存活状态',response:responses(healthData)}},async req => ok(req,{status:'live'}))
  app.get('/api/health/ready',{schema:{summary:'数据库及迁移状态',response:responses(healthData)}},async req => {
    try { await databaseReady(pool,files) }
    catch { throw new Fault(503,'NOT_READY','数据库或迁移尚未就绪') }
    return ok(req,{status:'ready'})
  })
  app.get('/api/openapi.json',{schema:{hide:true}},async () => app.swagger())
  app.post<{Body:{username:string,password:string}}>('/api/auth/login',{
    schema:{summary:'登录并创建管理员会话',body:loginBody,querystring:emptyQuery,response:responses(adminData)},
    onRequest:async req => {
      if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) throw new Fault(415,'UNSUPPORTED_MEDIA','请使用 application/json')
    }
  },async (req,reply) => {
    const result = await authenticate(pool,config,req.body.username,req.body.password,req.ip,req.id,req.cookies[cookieName])
    if (result.status === 'limited') {
      reply.header('Retry-After',result.retry)
      throw new Fault(429,'LOGIN_LIMIT','登录尝试过多，请稍后重试')
    }
    if (result.status === 'invalid') throw new Fault(401,'INVALID_CREDENTIALS','用户名或密码不正确')
    reply.setCookie(cookieName,result.token,{...cookieOptions,maxAge:config.sessionHours*3600})
    return ok(req,{admin:result.admin,csrfToken:result.csrfToken})
  })
  app.get('/api/auth/me',{schema:{summary:'获取当前管理员及防跨站请求令牌',security:secured,response:responses(adminData)}},async req => {
    const {admin,token} = await session(req)
    return ok(req,{admin,csrfToken:csrf(token)})
  })
  app.post('/api/auth/logout',{schema:{summary:'撤销当前会话',security:[{adminCookie:[],csrfToken:[]}],response:responses(logoutData)}},async (req,reply) => {
    const {admin,token} = await session(req)
    if (!validCsrf(token,req.headers['x-csrf-token'])) {
      await audit(pool,'auth.csrf_denied',admin.id,req.id)
      throw new Fault(403,'CSRF_DENIED','请刷新页面后重试')
    }
    if (!await revoke(pool,token,req.id)) throw denied()
    reply.clearCookie(cookieName,cookieOptions)
    return ok(req,{loggedOut:true})
  })
  app.get('/api/admin/overview',{schema:{summary:'数据库状态与接口版本',security:secured,response:responses(overviewData)}},async req => {
    await session(req)
    await databaseReady(pool,files)
    return ok(req,{database:'connected',version:'0.24.1'})
  })
  app.get('/api/admin/audit',{schema:{summary:'最近 50 条管理员操作日志（admin）',security:secured,response:responses(auditData)}},async req => {
    const {admin} = await session(req)
    if (admin.role !== 'admin') {
      await audit(pool,'audit.forbidden',admin.id,req.id)
      throw new Fault(403,'FORBIDDEN','当前角色无审计访问权限')
    }
    return ok(req,{entries:await listAudit(pool,admin.id,req.id)})
  })
  registerContentRoutes(app,pool,session)
  return app
}
