import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Pool } from 'pg'
import { migrate, migrationFiles, databaseReady } from '../dist/migrations.js'
import { settings } from '../dist/config.js'
import { createApp } from '../dist/app.js'
import { provision } from '../dist/accounts.js'
import { digest } from '../dist/security.js'

const connectionString=process.env.TEST_DATABASE_URL
if (!connectionString) throw new Error('TEST_DATABASE_URL must point to a PostgreSQL test database with CREATE SCHEMA permission')
const schema='test_api_'+randomBytes(12).toString('hex')
const owner=new Pool({connectionString})
const pool=new Pool({connectionString,options:'-c search_path='+schema})
const config=settings({DATABASE_URL:connectionString,LOGIN_MAX:'2',RATE_MAX:'1000',LOG_LEVEL:'silent'})
const password=randomBytes(24).toString('base64url')
let app, baseUrl
const login=(username='manager',pass=password) => app.inject({method:'POST',url:'/api/auth/login',payload:{username,password:pass}})
async function credentials(name) {
  const r=await login(name)
  assert.equal(r.statusCode,200)
  return {cookie:r.headers['set-cookie'].split(';')[0],'x-csrf-token':r.json().data.csrfToken}
}

before(async () => {
  await owner.query('CREATE SCHEMA '+schema)
  await migrate(pool)
  await Promise.all(['manager','other','limited','viewer','parallel','expires'].map(name => provision(pool,name,password,name==='viewer'?'viewer':'admin',randomUUID())))
  app=await createApp(config,pool)
  baseUrl=await app.listen({port:0,host:'127.0.0.1'})
})
after(async () => {
  try { await app?.close(); await pool.end(); await owner.query('DROP SCHEMA '+schema+' CASCADE') }
  finally { await owner.end() }
})

test('live PostgreSQL readiness succeeds over a real TCP HTTP listener',async () => {
  const r=await fetch(baseUrl+'/api/health/ready')
  assert.equal(r.status,200)
  assert.deepEqual((await r.json()).data,{status:'ready'})
})
test('loopback health checks and application requests have independent budgets on a real listener',async () => {
  const limited=await createApp({...config,rateMax:1},pool)
  try {
    const url=await limited.listen({port:0,host:'127.0.0.1'})
    for (const [path,status] of [['/api/health/ready',200],['/api/health/ready',200],['/api/openapi.json',200],
      ['/api/openapi.json',429],['/api/health/live',200],['/api/health/ready',200]]) {
      assert.equal((await fetch(url+path)).status,status,path)
    }
  } finally { await limited.close() }
})
test('concurrent reruns do not reapply migrations or produce duplicate ledger rows',async () => {
  const [x,y]=await Promise.all([migrate(pool),migrate(pool)])
  assert.deepEqual(x.applied,[])
  assert.deepEqual(y.applied,[])
  assert.equal((await pool.query('select * from schema_migrations')).rowCount,(await migrationFiles()).length)
})
test('migration drift is refused; failed DDL rolls back as one transaction',async () => {
  const dir=await mkdtemp(join(tmpdir(),'ac-migrate-'))
  try {
    const files=await migrationFiles()
    for (const f of files) await writeFile(join(dir,f.name),f.sql)
    await writeFile(join(dir,'999_failure.sql'),'CREATE TABLE rollback_marker(id int); SELECT * FROM missing_failure_marker;')
    await assert.rejects(migrate(pool,dir))
    assert.equal((await pool.query("select to_regclass('rollback_marker') as found")).rows[0].found,null)
    await writeFile(join(dir,files[0].name),'SELECT 1;')
    await assert.rejects(migrate(pool,dir),/history differs/)
    await databaseReady(pool,files)
  } finally { await rm(dir,{recursive:true,force:true}) }
})
test('duplicate provisioning cannot replace or reset an existing account',async () => {
  await assert.rejects(provision(pool,'Manager',randomBytes(22).toString('hex'),'viewer',randomUUID()))
  assert.equal((await login('MANAGER')).statusCode,200)
})
test('session, cookie and audit storage exclude raw credentials',async () => {
  const r=await login()
  assert.equal(r.statusCode,200)
  assert.match(r.headers['set-cookie'],/HttpOnly/)
  assert.match(r.headers['set-cookie'],/SameSite=Strict/)
  assert.match(r.headers['set-cookie'],/Path=\/api/)
  const raw=r.cookies[0].value
  const db=await pool.query('SELECT token_hash FROM admin_sessions WHERE token_hash=$1',[digest(raw)])
  assert.equal(db.rowCount,1)
  const hashed=(await pool.query("SELECT password_hash FROM admins WHERE username='manager'")).rows[0].password_hash
  assert.match(hashed,/^scrypt\$/)
  for (const secret of [raw,r.json().data.csrfToken,password,hashed]) {
    assert.ok(!JSON.stringify((await pool.query('SELECT * FROM admin_audit_logs')).rows).includes(secret))
  }
})
test('valid session sees live overview; viewer role cannot read audit, admin can',async () => {
  const viewer=await credentials('viewer'), admin=await credentials('manager')
  assert.equal((await app.inject({url:'/api/admin/overview',headers:viewer})).json().data.database,'connected')
  assert.equal((await app.inject({url:'/api/admin/audit',headers:viewer})).statusCode,403)
  const r=await app.inject({url:'/api/admin/audit',headers:admin})
  assert.equal(r.statusCode,200)
  const entries=r.json().data.entries
  assert.equal(entries[0].action,'audit.viewed')
  assert.ok(entries.some(e => e.action==='auth.login'))
  assert.ok(entries.every((e,i) => i===0 || BigInt(e.id)<BigInt(entries[i-1].id)))
})
test('CSRF rejection preserves session, valid logout revokes it and clears cookie',async () => {
  const headers=await credentials('manager'), other=await credentials('other')
  const bad=await app.inject({url:'/api/auth/logout',method:'POST',headers:{cookie:headers.cookie,'x-csrf-token':other['x-csrf-token']}})
  assert.equal(bad.statusCode,403)
  assert.equal((await app.inject({url:'/api/auth/me',headers})).json().data.csrfToken,headers['x-csrf-token'])
  const out=await app.inject({url:'/api/auth/logout',method:'POST',headers})
  assert.equal(out.statusCode,200)
  assert.equal(out.cookies[0].value,'')
  assert.equal((await app.inject({url:'/api/auth/me',headers})).statusCode,401)
  const rows=await pool.query('SELECT * FROM admin_audit_logs WHERE request_id=$1',[out.json().requestId])
  assert.equal(rows.rows[0].action,'auth.logout')
})
test('account throttle persists across HTTP service instances and recovers after its window',async () => {
  assert.equal((await login('limited',password+'x')).statusCode,401)
  assert.equal((await login('limited',password+'x')).statusCode,401)
  const second=await createApp(config,pool)
  try {
    const r=await second.inject({method:'POST',url:'/api/auth/login',payload:{username:'limited',password}})
    assert.equal(r.statusCode,429)
    assert.ok(Number(r.headers['retry-after'])>0)
  } finally { await second.close() }
  await pool.query("UPDATE admin_login_limits SET window_start=now()-interval '1 day' WHERE key_hash=$1",[digest('name:limited')])
  assert.equal((await login('limited')).statusCode,200)
})
test('simultaneous bad logins cannot bypass configured account cap',async () => {
  const attempts=await Promise.all(Array.from({length:5},()=>login('parallel',password+'x')))
  assert.deepEqual(attempts.map(r=>r.statusCode).sort(),[401,401,429,429,429])
})
test('disabled accounts and expired sessions are rejected immediately',async () => {
  const headers=await credentials('expires')
  await pool.query("UPDATE admin_sessions SET created_at=now()-interval '3 hours', expires_at=now()-interval '1 hour' WHERE token_hash=$1",[digest(headers.cookie.split('=')[1])])
  assert.equal((await app.inject({url:'/api/auth/me',headers})).statusCode,401)
  const fresh=await credentials('expires')
  await pool.query("UPDATE admins SET enabled=false WHERE username='expires'")
  assert.equal((await app.inject({url:'/api/auth/me',headers:fresh})).statusCode,401)
  assert.equal((await login('expires')).statusCode,401)
})
