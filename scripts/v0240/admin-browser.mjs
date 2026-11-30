import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = resolve(process.env.ADMIN_REPORT_DIR || resolve(root, 'docs/v0240/browser'));
const backend = resolve(root, 'backend');
const testClock = () => new Date().toISOString();
const started = testClock();

async function freePort() {
  const socket = createServer();
  await new Promise((done, fail) => socket.once('error', fail).listen(0, '127.0.0.1', done));
  const port = socket.address().port;
  await new Promise(done => socket.close(done));
  return port;
}

async function inspect(origin, accounts, mode, checkAlternateOrigin = false) {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  const evidence = { started, browser: browser.version(), os: process.platform, mode,
    passed: [], statuses: {}, screenshots: [], pageErrors: [] };
  const record = name => evidence.passed.push(name);
  try {
    const context = await browser.newContext({ viewport: {width: 1366, height: 856}, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });
    context.on('page', page => page.on('pageerror', err => evidence.pageErrors.push(err.name)));
    const tab = await context.newPage();
    async function shot(page, name, concealAccount = true) {
      const mask = concealAccount ? [page.locator('.account-info strong, .system-account dl > div:first-child dd')] : [];
      await page.screenshot({ path: resolve(output, name + '.png'), mask, maskColor: '#52655b' });
      evidence.screenshots.push(name + '.png');
    }
    async function status(key, path, expected) {
      const response = await context.request.get(origin + '/api/' + path);
      assert.equal(response.status(), expected);
      evidence.statuses[key] = response.status();
      return response.json();
    }
    const heading = (name, page = tab) => page.getByRole('heading', { name, exact: true });
    async function login(credentials) {
      await tab.getByLabel('管理员账号').fill(credentials.username);
      await tab.getByLabel('密码', {exact:true}).fill(credentials.password);
      await tab.getByRole('button', {name:'登录后台'}).click();
    }
    const nav = name => tab.getByRole('navigation', {name:'主导航'}).getByRole('link',{name, exact:true});
    await tab.goto(origin + '/#/levels');
    await heading('管理员登录').waitFor();
    assert.deepEqual(await tab.locator('nav').count(), 0);
    await status('anonymousOverview', 'admin/overview', 401);
    await status('anonymousAudit', 'admin/audit', 401);
    record('匿名访问深链显示登录页面，受保护的 API 返回 401');
    await shot(tab, 'login', false);
    await login({...accounts.admin, password: randomBytes(24).toString('hex')});
    await tab.getByRole('alert').getByText(/登录信息无效/).waitFor();
    assert.equal(await tab.getByLabel('密码', {exact:true}).inputValue(), '');
    record('错误密码被拒绝并清空输入框');
    await login(accounts.admin);
    await heading('关卡管理待开发').waitFor();
    record('管理员从深链成功登录后进入原目标页面');
    await nav('后台首页').click();
    await tab.getByText('已连接', { exact: true }).waitFor();
    const overview = (await status('authenticatedOverview','admin/overview',200)).data;
    assert.equal(overview.database,'connected');
    assert.equal(await tab.getByText('v' + overview.version,{exact:true}).count(),1);
    await tab.getByRole('button', { name:'刷新状态' }).click();
    await tab.getByText('已连接', { exact:true }).waitFor();
    await shot(tab, 'dashboard');
    record('后台首页连接状态和版本与真实 API 一致，刷新成功');
    const cookie = (await context.cookies()).find(c => c.name === 'ac_admin_v1');
    assert.ok(cookie?.httpOnly && cookie.sameSite === 'Strict' && cookie.path === '/api');
    assert.equal(await tab.evaluate(() => localStorage.length + sessionStorage.length), 0);
    record('会话使用 HttpOnly、SameSite=Strict 的 Cookie，浏览器存储中无凭据');
    for (const name of ['关卡管理','动物资料','玩家管理','运营配置','数据分析']) {
      await nav(name).click();
      await heading(name + '待开发').waitFor();
      assert.equal(await nav(name).getAttribute('aria-current'), 'page');
      await tab.reload();
      await heading(name + '待开发').waitFor();
      record(name + '入口标注待开发，深链刷新成功');
    }
    await shot(tab, 'pending-section');
    await nav('系统管理').click();
    await tab.getByRole('cell', {name:'auth.login', exact: true}).first().waitFor();
    await tab.getByRole('button',{name:'刷新日志'}).click();
    await tab.getByRole('cell', {name:'auth.denied', exact:true}).first().waitFor();
    assert.ok((await status('adminAudit','admin/audit',200)).data.entries.length > 0);
    const docsLink = await tab.getByRole('link',{name:'查看 API 文档'}).getAttribute('href');
    const spec = await (await context.request.get(origin + docsLink)).json();
    assert.ok(spec.paths['/api/auth/login']);
    await shot(tab,'system-audit');
    record('系统页面显示来自 PostgreSQL 的登录及拒绝访问记录，并可打开 OpenAPI');
    const other = await context.newPage();
    await other.goto(origin + '/#/home');
    await other.getByText('已连接', {exact: true}).waitFor();
    await tab.getByRole('button',{name:'退出登录'}).click();
    await heading('管理员登录').waitFor();
    await heading('管理员登录', other).waitFor();
    await status('loggedOutMe','auth/me',401);
    await other.close();
    record('退出撤销会话并同步其他标签页');
    await tab.setViewportSize({width:390,height:844});
    await login(accounts.viewer);
    await heading('后台首页').waitFor();
    await tab.getByRole('button',{name:'打开导航'}).click();
    await nav('系统管理').click();
    await heading('当前会话').waitFor();
    assert.equal(await heading('最近操作日志').count(),0);
    assert.equal(await status('viewerAudit','admin/audit',403).then(body=>body.ok), false);
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot(tab,'viewer-mobile');
    record('390×844 触达侧栏，只读角色可以查看会话，审计请求返回 403');
    await tab.getByRole('button',{name:'打开导航'}).click();
    await tab.getByRole('button',{name:'退出登录'}).click();
    await heading('管理员登录').waitFor();
    if (checkAlternateOrigin) {
      // Same running UI on an actual second hostname, deliberately absent from the API allowlist.
      const alternate = new URL(origin);
      alternate.hostname = 'localhost';
      await tab.goto(alternate.href);
      await heading('管理员登录').waitFor();
      await login(accounts.admin);
      await tab.getByRole('alert').getByText(/CORS_ORIGINS/).waitFor();
      await heading('管理员登录').waitFor();
      record('生产预览来源与允许列表不符时，后台显示协议、主机及端口配置提示');
    }
    assert.equal(evidence.pageErrors.length,0);
    await context.close();
    evidence.finished = testClock();
    await writeFile(resolve(output,'result.json'), JSON.stringify(evidence,null,2) + '\n');
    console.log(JSON.stringify({ passed: evidence.passed.length, screenshots: evidence.screenshots.length, browser: evidence.browser }));
  } finally { await browser.close(); }
}

async function runIsolated(ownerUrl) {
  const {createPool} = await import('../../backend/dist/db.js');
  const {createApp} = await import('../../backend/dist/app.js');
  const {settings} = await import('../../backend/dist/config.js');
  let databaseUrl;
  try { databaseUrl = new URL(ownerUrl); if (!['postgresql:', 'postgres:'].includes(databaseUrl.protocol)) throw Error(); }
  catch { throw Error('ADMIN_BROWSER_OWNER_URL must be a PostgreSQL connection URL'); }
  const controller = createPool(databaseUrl.href);
  const databaseName = 'ac_ui_' + randomUUID().replaceAll('-','');

  databaseUrl.pathname = '/' + databaseName;
  let app, pool, ui, created = false;
  try {
    await controller.query('CREATE DATABASE "' + databaseName + '"');
    created = true;
    function cli(file, args, extra = {}) {
      const result = spawnSync(process.execPath, ['dist/' + file, ...args], {
        cwd:backend, env:{...process.env, DATABASE_URL:databaseUrl.href, ...extra}, stdio:'pipe'
      });
      if (result.status !== 0) throw Error('Fixture CLI failed: ' + file);
    }
    cli('migrate.js',[]);
    const accounts = {};
    for (const role of ['admin','viewer']) {
      accounts[role] = { username: 'browser-' + role, password: randomBytes(32).toString('hex') };
      cli('admin-cli.js',['--username',accounts[role].username,'--role',role],{ADMIN_PASSWORD:accounts[role].password});
    }
    const adminPort = await freePort();
    const origin = 'http://127.0.0.1:' + adminPort;
    pool = createPool(databaseUrl.href);
    app = await createApp(settings({NODE_ENV:'test',DATABASE_URL:databaseUrl.href,CORS_ORIGINS:origin,LOG_LEVEL:'silent'}),pool);
    process.env.ADMIN_API_ORIGIN = await app.listen({port:0,host:'127.0.0.1'});
    ui = await preview({configFile:resolve(root,'admin/vite.config.ts'),preview:{host:'127.0.0.1',port:adminPort,strictPort:true},logLevel:'error'});
    await inspect(origin,accounts,'生产管理端构建 + Vite preview 同源代理 + 实际 Fastify / PostgreSQL 独立临时库', true);
  } finally {
    if (ui) await new Promise(done => ui.httpServer.close(done));
    await app?.close();
    await pool?.end();
    try { if (created) await controller.query('DROP DATABASE "' + databaseName + '"'); }
    finally { await controller.end(); }
  }
}

await mkdir(output,{recursive:true});
if (process.env.ADMIN_BROWSER_OWNER_URL) {
  await runIsolated(process.env.ADMIN_BROWSER_OWNER_URL);
} else {
  const env = process.env;
  if (![env.ADMIN_ORIGIN,env.BROWSER_ADMIN_USER,env.BROWSER_ADMIN_PASSWORD,env.BROWSER_VIEWER_USER,env.BROWSER_VIEWER_PASSWORD].every(Boolean)) {
    throw Error('Supply ADMIN_BROWSER_OWNER_URL for an isolated database, or ADMIN_ORIGIN and BROWSER_{ADMIN,VIEWER}_{USER,PASSWORD} for a dedicated test deployment.');
  }
  await inspect(new URL(env.ADMIN_ORIGIN).origin,{
    admin:{username:env.BROWSER_ADMIN_USER,password:env.BROWSER_ADMIN_PASSWORD},
    viewer:{username:env.BROWSER_VIEWER_USER,password:env.BROWSER_VIEWER_PASSWORD}
  },'已部署管理端及真实认证服务');
}
