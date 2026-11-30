import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { settings, databaseUrl } from '../dist/config.js'
import { digest, hashPassword, verifyPassword, sessionToken, csrf, validCsrf } from '../dist/security.js'
import { createApp } from '../dist/app.js'

const config = settings({DATABASE_URL:'postgres://127.0.0.1/example',LOG_LEVEL:'silent'})
const offline = {query:async () => { throw new Error('unavailable') }}
let app
before(async () => { app = await createApp(config,offline) })
after(async () => { await app?.close() })

test('production config requires exact HTTPS origins and Secure cookies',() => {
  const env = {NODE_ENV:'production',DATABASE_URL:config.databaseUrl}
  for (const origin of [undefined,'*','http://site.test','https://site.test/path','https://name@site.test']) {
    assert.throws(() => settings({...env,CORS_ORIGINS:origin}))
  }
  assert.throws(() => settings({...env,CORS_ORIGINS:'https://site.test',COOKIE_SECURE:'false'}))
  assert.equal(settings({...env,CORS_ORIGINS:'https://site.test'}).secureCookie,true)
})
test('config rejects invalid bounds and keeps database credentials out of errors',() => {
  for (const value of ['0','-1','10abc','65536']) assert.throws(() => settings({DATABASE_URL:config.databaseUrl,PORT:value}))
  assert.throws(() => settings({DATABASE_URL:config.databaseUrl,NODE_ENV:'prodution'}))
  assert.throws(() => databaseUrl({DATABASE_URL:'private value'}),error => !error.message.includes('private'))
})
test('scrypt uses fresh salts, accepts only matching passwords and verified encodings',async () => {
  const password = randomBytes(24).toString('hex')
  const hash = await hashPassword(password)
  assert.notEqual(hash,await hashPassword(password))
  assert.ok(await verifyPassword(password,hash))
  assert.equal(await verifyPassword(password + 'x',hash),false)
  assert.equal(await verifyPassword(password,'unexpected'),false)
  assert.equal(await verifyPassword(password,undefined),false)
  await assert.rejects(hashPassword('short'))
})
test('CSRF derives from the individual session and compares only valid tokens',() => {
  const a = sessionToken(), b = sessionToken()
  assert.notEqual(a,b)
  assert.notEqual(csrf(a),digest(a))
  assert.ok(validCsrf(a,csrf(a)))
  for (const bad of [a,'',{},[],undefined,csrf(b)]) assert.equal(validCsrf(a,bad),false)
})
test('live works offline and ready returns 503 when PostgreSQL is unavailable',async () => {
  const live = await app.inject('/api/health/live')
  assert.equal(live.statusCode,200)
  assert.equal(live.json().data.status,'live')
  const ready = await app.inject('/api/health/ready')
  assert.equal(ready.statusCode,503)
  assert.equal(ready.json().error.code,'NOT_READY')
})
test('schema rejects missing fields, unexpected fields, invalid types and oversized usernames',async () => {
  for (const payload of [{},{username:'valid'},{username:1,password:'x'},{username:'valid',password:'x',role:'admin'},{username:'a'.repeat(65),password:'x'}]) {
    const res = await app.inject({method:'POST',url:'/api/auth/login',payload})
    assert.equal(res.statusCode,400)
    assert.equal(res.json().error.code,'INVALID_REQUEST')
  }
})
test('login parser consistently rejects non-JSON, malformed JSON and oversized requests',async () => {
  for (const [type,payload,expected] of [['text/plain','name',415],['application/json','{',400],['application/json',JSON.stringify({username:'sample',password:'x'.repeat(9200)}),413]]) {
    const r = await app.inject({method:'POST',url:'/api/auth/login',headers:{'content-type':type},payload})
    assert.equal(r.statusCode,expected)
    assert.equal(r.json().ok,false)
    assert.equal(r.json().requestId,r.headers['x-request-id'])
  }
})
test('cross-origin denial blocks even writes; exact origins permit credentialed preflight',async () => {
  const cross = await app.inject({method:'POST',url:'/api/auth/login',headers:{origin:'https://other.test'},payload:{}})
  assert.equal(cross.statusCode,403)
  assert.equal(cross.headers['access-control-allow-origin'],undefined)
  const preflight = await app.inject({method:'OPTIONS',url:'/api/auth/logout',headers:{origin:config.origins[0],'access-control-request-method':'POST','access-control-request-headers':'X-CSRF-Token'}})
  assert.equal(preflight.statusCode,204)
  assert.equal(preflight.headers['access-control-allow-origin'],config.origins[0])
  assert.equal(preflight.headers['access-control-allow-credentials'],'true')
})
test('signed-out API and unknown paths return standard errors with independent request IDs',async () => {
  const a=await app.inject('/api/auth/me'), b=await app.inject('/not-a-route')
  assert.equal(a.statusCode,401)
  assert.equal(a.json().error.code,'UNAUTHENTICATED')
  assert.equal(b.statusCode,404)
  assert.notEqual(a.json().requestId,b.json().requestId)
  assert.equal(a.headers['cache-control'],'no-store')
})
test('OpenAPI is generated from the active routes and describes cookie and CSRF requirements',async () => {
  const document=(await app.inject('/api/openapi.json')).json()
  const shipped=JSON.parse(await readFile(new URL('../../docs/v0240/openapi.json',import.meta.url),'utf8'))
  assert.deepEqual(document,shipped)
  assert.equal(document.info.version,'0.24.0')
  assert.ok(document.paths['/api/auth/login'].post.requestBody)
  assert.deepEqual(document.paths['/api/auth/logout'].post.security,[{adminCookie:[],csrfToken:[]}])
  assert.ok(document.components.securitySchemes.adminCookie)
})
test('process rate limit returns a request ID and HTTP 429 on the next request',async () => {
  const limited=await createApp({...config,rateMax:1},offline)
  try {
    const request={url:'/api/health/live',remoteAddress:'192.0.2.18'}
    assert.equal((await limited.inject(request)).statusCode,200)
    const r=await limited.inject(request)
    assert.equal(r.statusCode,429)
    assert.equal(r.json().error.code,'RATE_LIMIT')
    assert.ok(r.json().requestId)
  } finally { await limited.close() }
})
test('forwarded client addresses cannot bypass shared proxy budget or claim local health exemption',async () => {
  const limited=await createApp({...config,rateMax:1},offline)
  const remoteAddress='192.0.2.20'
  try {
    const first=await limited.inject({url:'/api/openapi.json',remoteAddress,headers:{'x-forwarded-for':'192.0.2.55'}})
    assert.equal(first.statusCode,200)
    for (const origin of ['192.0.2.56','127.0.0.1','::1']) {
      const probe=await limited.inject({url:'/api/health/ready',remoteAddress,headers:{'x-forwarded-for':origin}})
      assert.equal(probe.statusCode,429)
    }
  } finally { await limited.close() }
})
test('unexpected database failures return sanitized HTTP 500',async () => {
  const response=await app.inject({url:'/api/auth/me',cookies:{ac_admin_v1:sessionToken()}})
  assert.equal(response.statusCode,500)
  assert.deepEqual(response.json().error,{code:'INTERNAL_ERROR',message:'服务暂时无法处理请求，请凭请求编号排查'})
  assert.ok(!response.body.includes('unavailable'))
})

test('running server logs request IDs and route metrics without request secrets',async () => {
  const reserved=createServer()
  reserved.listen(0,'127.0.0.1')
  await once(reserved,'listening')
  const port=reserved.address().port
  await new Promise(resolve => reserved.close(resolve))
  const child=spawn(process.execPath,['dist/server.js'],{
    cwd:new URL('../',import.meta.url), windowsHide:true, stdio:['ignore','pipe','pipe'],
    env:{...process.env, NODE_ENV:'test', LOG_LEVEL:'info', DATABASE_URL:config.databaseUrl, HOST:'127.0.0.1',
      PORT:String(port), CORS_ORIGINS:config.origins[0], COOKIE_SECURE:'false'}
  })
  const ended=once(child,'exit')
  let output=''
  child.stdout.on('data',data => { output+=data })
  child.stderr.on('data',data => { output+=data })
  try {
    for(let i=0;i<100 && !output.includes('Server listening') && child.exitCode===null;i++) await delay(50)
    assert.ok(output.includes('Server listening'))
    const secret=randomBytes(20).toString('hex')
    const r=await fetch('http://127.0.0.1:'+port+'/api/auth/login?marker='+secret,{
      method:'POST',headers:{'Content-Type':'application/json',Cookie:'ac_admin_v1='+secret,
        Authorization:'Bearer '+secret,'X-Request-Id':secret,'X-CSRF-Token':secret},
      body:JSON.stringify({username:'probe',password:secret,unexpected:true})
    })
    const result=await r.json()
    assert.equal(r.status,400)
    assert.notEqual(result.requestId,secret)
    for(let i=0;i<50 && !output.includes(result.requestId);i++) await delay(20)
    const row=output.split('\n').filter(line => line.includes(result.requestId)).map(line => JSON.parse(line))[0]
    assert.equal(row.route,'/api/auth/login')
    assert.equal(row.status,400)
    assert.equal(typeof row.elapsedMs,'number')
    assert.ok(!output.includes(secret))
  } finally { child.kill(); await ended }
})
