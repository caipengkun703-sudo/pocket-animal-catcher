// Only the WeChat open data context may access friend records and identities.
'use strict';
const { boardGeometry } = require('./geometry.js');
const KEY = 'animal_collection_count_v1';
const EXTENDED_KEY = 'animal_collection_count_v2';
const LEGACY_TOTAL = 125;
const EXPANDED_TOTAL = 210;
// A 210-client never mirrors an intermediate score to either blind-overwrite
// legacy field. Even a delayed write must be harmless to an unseen older client.
// 2 legacy + 86 single-score + 37 shared keys = 125 possible fields per player.
const SINGLE_FROM = LEGACY_TOTAL;
const PREFIX = 'acr1_';
const keys = [KEY, EXTENDED_KEY];
const slots = [];
for (let k = 0; k < 25; k++) keys.push(PREFIX + 'p' + k);
for (let k = 0; k < 12; k++) keys.push(PREFIX + 'g' + k);
for (let n = 0; n <= EXPANDED_TOTAL; n++) {
  if (n >= SINGLE_FROM) {
    const key = PREFIX + 's' + n;
    keys.push(key);
    slots.push([key]);
  } else {
    // Distinct degree <= 2 polynomials over F5 agree in <= 2 of 5
    // coordinates. A lower score from the same 25-score band c can
    // overwrite at most one of these. From the same b,c it overlaps none.
    const a = n % 5, b = Math.floor(n / 5) % 5, c = Math.floor(n / 25);
    const row = [];
    for (let x = 0; x < 5; x++) {
      row.push(PREFIX + 'p' + (5 * x + (a + b * x + c * x * x) % 5));
    }
    // An earlier b never contains all the guard bits of a later b.
    // Erasing the guards needs two writes in this band, or a same-b
    // write. Either leaves >=1 of five coordinates after three lower
    // scores in all. Band zero has no lower bands. Not an atomic max.
    if (c > 0) {
      const mask = b + 1;
      for (let bit = 0; bit < 3; bit++) {
        if (mask & (1 << bit)) row.push(PREFIX + 'g' + ((c - 1) * 3 + bit));
      }
    }
    slots.push(row);
  }
}
const keysFor = total => total === EXPANDED_TOTAL ? keys.slice() : [KEY];
const CHANNEL = 'friend-ranking-v1';
const TIMEOUT = 8000;
const AVATAR_LIMIT = 40;
const canvas = wx.getSharedCanvas();
const ctx = canvas.getContext('2d');
const colors = { text: '#294956', muted: '#536e76', panel: '#fffaf0', active: '#dff2dd', edge: '#c4d6d9' };
const awards = [
  { face: '#ffe7a0', edge: '#d5a34f', ink: '#765019' },
  { face: '#e3eaf0', edge: '#a4b8c4', ink: '#49606d' },
  { face: '#f3d0b4', edge: '#cc936e', ink: '#7e503a' },
];

let visible = false;
let probe = false;
let page = 0;
let syncGeneration = 0;
let backgroundJob = 0;
let localScore = 0;
let confirmedScore = null;
const desiredScores = new Map();
const observedScores = new Map();
let catalogTotal = LEGACY_TOTAL;
let ownId = '';
let ownRow;
let identityError = '';
let rows = [];
let totalInvalid = 0;
let state = 'loading';
let notice = '';
let offset = 0;
let scale = 1;
let ownQueue = Promise.resolve();
let pendingNativeWrite = null;
let paintTicket = 0;
let paintQueued = false;
const avatars = new Map();

function validScore(n, limit = LEGACY_TOTAL) {
  return Number.isInteger(n) && n >= 0 && n <= limit;
}

function field(kvs, key) {
  const entries = kvs.filter(item => item && item.key === key);
  if (!entries.length) return undefined;
  const value = entries[0].value;
  if (entries.length !== 1 || typeof value !== 'string' || !/^(0|[1-9][0-9]{0,2})$/.test(value) || !validScore(Number(value), key === KEY ? LEGACY_TOTAL : EXPANDED_TOTAL)) {
    throw Error('已有成绩格式无效，已保留原成绩');
  }
  return Number(value);
}

function stored(kvs, total) {
  if (!Array.isArray(kvs)) throw Error('微信返回了无效的托管数据');
  const legacy = field(kvs, KEY);
  if (total !== EXPANDED_TOTAL) return legacy;
  const expanded = field(kvs, EXTENDED_KEY);
  let best = legacy;
  if (expanded !== undefined && (best === undefined || expanded > best)) best = expanded;
  const seen = new Set();
  for (const item of kvs) {
    if (!item || typeof item.key !== 'string' || !item.key.startsWith(PREFIX)) continue;
    const n = Number(item.value);
    if (seen.has(item.key) || !validScore(n, EXPANDED_TOTAL) || item.value !== String(n) ||
        !slots[n].includes(item.key)) throw Error('已有成绩格式无效，已保留原成绩');
    seen.add(item.key);
    if (best === undefined || n > best) best = n;
  }
  return best;
}

function ordered(records, total) {
  if (!Array.isArray(records)) throw Error('微信未返回好友成绩列表');
  const unique = new Map();
  let invalid = 0;
  for (const player of records) {
    try {
      const value = stored(player.KVDataList, total);
      if (value === undefined) continue;
      if (typeof player.openid !== 'string' || !player.openid) {
        invalid++;
        continue;
      }
      const known = unique.get(player.openid);
      if (!known || known.value < value) {
        unique.set(player.openid, { id: player.openid, name: player.nickname || '微信好友', url: player.avatarUrl, value });
      }
    } catch {
      invalid++;
    }
  }
  const list = [...unique.values()].sort((a, b) => b.value - a.value);
  for (let i = 0; i < list.length; i++) {
    list[i].rank = i && list[i].value === list[i - 1].value ? list[i - 1].rank : i + 1;
  }
  return { list, invalid };
}

let reviewDiagnostics=false;
let displayDiagnostics=false;
let operations=[];
function record(method,status){
  if((typeof __RANK_RELEASE__ !== 'undefined' && __RANK_RELEASE__) || !reviewDiagnostics)return;
  operations.push(method+' '+status);
  if(operations.length>16)operations.shift();
  if(displayDiagnostics)paint();
}
function native(method, params) {
  record(method,'调用');
  return new Promise((resolve, reject) => {
    if (typeof wx[method] !== 'function') return reject(Error('当前基础库缺少 ' + method));
    wx[method](Object.assign({}, params, {
      success(value){record(method,'success');resolve(value);},
      fail(e) {
        const codes = [];
        if (e && e.errno !== undefined) codes.push('errno=' + e.errno);
        if (e && e.errCode !== undefined) codes.push('errCode=' + e.errCode);
        const detail=[...codes,e && (e.errMsg || e.message) || '调用失败'].join(' ');
        record(method,detail);
        reject(Error(method+' '+detail));
      },
    }));
  });
}

function deadline(promise, method) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error(method + ' 等待微信回调超时')), TIMEOUT);
    promise.then(value => { clearTimeout(timer); resolve(value); }, err => { clearTimeout(timer); reject(err); });
  });
}

function call(method, params) {
  return deadline(native(method, params), method);
}

// Preserve both older fields. Only their true ceilings are safe to write from
// a 210-client. Never invent a 125 for a device that jumped straight to 126+.
function changes(score, total, snapshot) {
  const value = String(score);
  if (total === LEGACY_TOTAL) return [{ key: KEY, value }];
  const list = slots[score].map(key => ({ key, value }));
  if (score === LEGACY_TOTAL || score === EXPANDED_TOTAL) {
    list.push({ key: score === LEGACY_TOTAL ? KEY : EXTENDED_KEY, value });
  }
  const present = row => snapshot.some(item => item && item.key === row.key && item.value === value);
  return list.every(present) ? [] : list;
}

function writeScore(KVDataList, total) {
  const operation = native('setUserCloudStorage', { KVDataList });
  pendingNativeWrite = operation;
  const release = () => { if (pendingNativeWrite === operation) pendingNativeWrite = null; };
  operation.then(release, release);
  const result = deadline(operation, 'setUserCloudStorage');
  // A callback can be lost altogether. On R1's isolated fields a later
  // authorized attempt may proceed. A late native callback owns only its lock.
  if (total === EXPANDED_TOTAL) result.catch(release);
  return result;
}

function mergeScore(local, total, current) {
  desiredScores.set(total, Math.max(desiredScores.get(total) || 0, local));
  const job = ownQueue.then(async () => {
    if (!current()) return null;
    if (pendingNativeWrite) await deadline(pendingNativeWrite, 'setUserCloudStorage');
    if (!current()) return null;
    const before = await call('getUserCloudStorage', { keyList: keysFor(total) });
    if (!current()) return null;
    const best = stored(before.KVDataList, total);
    const target = desiredScores.get(total);
    // An older response must not demote a high score already seen in this session.
    // A high-water mark can suppress a write, never create a score to upload.
    const highest = Math.max(best === undefined ? -1 : best, observedScores.has(total) ? observedScores.get(total) : -1);
    observedScores.set(total, highest);
    // Only a genuine local score can seed or repair its own missing fields.
    // A legacy high seen on a lower device never becomes an upload source.
    if (highest > target || (total === LEGACY_TOTAL && highest === target)) {
      record('setUserCloudStorage','跳过（托管成绩已达标）');
      return highest;
    }
    const update = changes(target, total, before.KVDataList);
    if (update.length) await writeScore(update, total);
    if (current()) observedScores.set(total, target);
    return target;
  });
  ownQueue = job.catch(() => {});
  return job;
}

function roundBox(x, y, w, h, radius, fill) {
  if (w <= 0 || h <= 0) return;
  const r = Math.min(radius, w / 2, h / 2);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}

function text(value, x, y, font, color = colors.text, align = 'left') {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(String(value), x, y);
}

function fit(value, width) {
  const name = typeof value === 'string' ? value : '微信好友';
  if (ctx.measureText(name).width <= width) return name;
  let out = '';
  for (const ch of name) {
    if (ctx.measureText(out + ch + '…').width > width) break;
    out += ch;
  }
  return out + '…';
}

function message(value, x, y, width, bottom) {
  ctx.font = '13px sans-serif';
  let line = '';
  for (const ch of value) {
    if (line && ctx.measureText(line + ch).width > width) {
      text(line, x, y, ctx.font, colors.muted);
      y += 18;
      if (y > bottom) return;
      line = '';
    }
    line += ch;
  }
  if (line && y <= bottom) text(line, x, y, ctx.font, colors.muted);
}

function invalidate() {
  if (paintQueued || !visible) return;
  paintQueued = true;
  const ticket = ++paintTicket;
  Promise.resolve().then(() => {
    if (ticket !== paintTicket) return;
    paintQueued = false;
    if (visible) paint();
  });
}

function forgetImage(entry) {
  if (entry.image) {
    entry.image.onload = null;
    entry.image.onerror = null;
  }
}

function imageFor(url) {
  if (!url || typeof url !== 'string' || !/^https?:\/\/([a-z0-9-]+\.)*(qlogo\.cn|qpic\.cn|weixin\.qq\.com|wx\.qq\.com)\//i.test(url) || typeof wx.createImage !== 'function') return null;
  let entry = avatars.get(url);
  if (entry) {
    avatars.delete(url);
    avatars.set(url, entry);
    return entry.ready ? entry.image : null;
  }
  if (avatars.size >= AVATAR_LIMIT) {
    const oldest = avatars.keys().next().value;
    forgetImage(avatars.get(oldest));
    avatars.delete(oldest);
  }
  entry = { image: null, ready: false };
  avatars.set(url, entry);
  try {
    const image = wx.createImage();
    entry.image = image;
    const ticket = page;
    image.onload = () => {
      if (!visible || ticket !== page || avatars.get(url) !== entry) return;
      entry.ready = true;
      invalidate();
    };
    image.onerror = () => { entry.ready = false; };
    image.src = url.replace(/^http:/i, 'https:');
  } catch {
    entry.ready = false;
  }
  return null;
}

function disc(x, y, radius, fill) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
}

function avatar(row, x, y, r) {
  if (r < 2) return;
  disc(x, y, r + 1, '#bdceca');
  disc(x, y, r, '#eff1dc');
  const img = imageFor(row.url);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  let drawn = false;
  if (img) {
    try { ctx.drawImage(img, x - r, y - r, r * 2, r * 2); drawn = true; } catch { /* use the same default portrait */ }
  }
  if (!drawn) {
    disc(x, y - r * 0.23, r * 0.32, '#96aaa0');
    disc(x, y + r * 0.92, r * 0.68, '#96aaa0');
  }
  ctx.restore();
}

function podium(w, g) {
  const top = g.podiumTop;
  const h = g.podiumHeight;
  if (h < 30 || !rows.length) return;
  const leaders = rows.slice(0, 3);
  if (leaders.length === 3 && leaders[0].rank !== leaders[1].rank) [leaders[0],leaders[1]] = [leaders[1],leaders[0]];
  const gap = 5;
  const width = Math.max(1, Math.min(128, (w - g.margin * 2 - gap * 2) / 3));
  const left = (w - leaders.length * width - (leaders.length - 1) * gap) / 2;
  for (let i = 0; i < leaders.length; i++) {
    const row = leaders[i], tone = awards[row.rank - 1];
    const x = left + i * (width + gap);
    const y = top + Math.min(10, h * 0.08) * (row.rank - 1);
    const bottom = top + h;
    roundBox(x, y + 2, width, bottom - y - 2, 10, tone.edge);
    roundBox(x, y, width, bottom - y - 3, 10, tone.face);
    const mid = x + width / 2;
    text('第 ' + row.rank + ' 名', mid, y + 16, 'bold 12px sans-serif', tone.ink, 'center');
    const portraitSpace = bottom - y - 54;
    if (portraitSpace > 12) avatar(row, mid, y + 20 + portraitSpace / 2, Math.min(20, portraitSpace / 2 - 1));
    if (bottom - y >= 52) {
      ctx.font = 'bold 12px sans-serif';
      text(fit(row.name, width - 8), mid, bottom - 21, ctx.font, colors.text, 'center');
    }
    if (bottom - y >= 32) text(row.value + ' 只', mid, bottom - 6, '12px sans-serif', tone.ink, 'center');
  }
}

function maxOffset(g) {
  return Math.max(0, rows.length * g.rowHeight - (g.listBottom - g.listTop));
}

function drawRows(w, g) {
  if (g.listBottom <= g.listTop) return;
  offset = Math.max(0, Math.min(offset, maxOffset(g)));
  const first = Math.floor(offset / g.rowHeight);
  const count = Math.ceil((g.listBottom - g.listTop) / g.rowHeight) + 1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, g.listTop, w, g.listBottom - g.listTop);
  ctx.clip();
  for (let i = first; i < rows.length && i < first + count; i++) {
    const row = rows[i];
    const y = g.listTop + i * g.rowHeight - offset;
    const cy = y + g.rowHeight / 2;
    if (y >= g.listBottom) break;
    roundBox(g.margin, y + 1, w - 2 * g.margin, g.rowHeight - 4, 8,
      row.id === ownId ? colors.active : i % 2 ? '#faf4e8' : '#fffdf5');
    text(row.rank, g.margin + 19, cy + 4, 'bold 13px sans-serif', colors.muted, 'center');
    avatar(row, g.margin + 52, cy - 1, Math.min(16, g.rowHeight / 2 - 4));
    const nameX = g.margin + 76;
    ctx.font = '14px sans-serif';
    text(fit(row.name, Math.max(5, w - g.margin - nameX - 60)), nameX, cy + 4, ctx.font);
    text(row.value + ' 只', w - g.margin - 8, cy + 4, 'bold 13px sans-serif', colors.muted, 'right');
  }
  if (rows.length === 1 && ownRow && g.listBottom - g.listTop >= g.rowHeight + 36) {
    message('暂时只有你上榜，邀请朋友一起捕捉动物吧！', g.margin + 7, g.listTop + g.rowHeight + 23, w - 2 * g.margin - 14, g.listBottom);
  }
  ctx.restore();
}

function footer(w, g) {
  let rank = '暂未上榜';
  if (state === 'loading' || (ownRow && confirmedScore !== null && ownRow.value < confirmedScore)) rank = '同步中';
  else if (state === 'ready' && ownRow) rank = '第' + ownRow.rank + '名';
  else if (state === 'error' || (rows.length && !ownId)) rank = '暂未获取';
  const extra = Boolean(identityError) && g.footerHeight >= 32;
  const y = g.footerTop + g.footerHeight / 2 + (extra ? -3 : 4);
  roundBox(g.margin, g.footerTop, w - 2 * g.margin, Math.max(1, g.footerHeight - 2), 10, colors.active);
  text('我的排名：' + rank, g.margin + 8, y, 'bold 13px sans-serif');
  text('已捕捉 ' + localScore + '/' + catalogTotal, w - g.margin - 8, y, '13px sans-serif', colors.muted, 'right');
  if (extra) {
    ctx.font = '10px sans-serif';
    text(fit(identityError, w - 2 * g.margin - 16), g.margin + 8, y + 14, ctx.font, colors.muted);
  }
}

function paint() {
  if (!visible) return;
  const w = canvas.width / scale, h = canvas.height / scale;
  if (!(w > 0 && h > 0)) return;
  const g = boardGeometry(w, h);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = colors.panel;
  ctx.fillRect(0, 0, w, h);
  if ((typeof __RANK_RELEASE__ === 'undefined' || !__RANK_RELEASE__) && probe) text('微信开放数据域', 4, 10, '10px sans-serif', colors.muted);
  if (state === 'ready' && rows.length) {
    podium(w, g);
    drawRows(w, g);
  } else {
    message(notice, g.margin + 4, Math.min(h / 2, Math.max(28, g.podiumHeight / 2)), w - 2 * g.margin - 8, g.footerTop - 4);
  }
  if (state === 'ready' && totalInvalid && !rows.length) {
    message('部分成绩格式异常，请稍后刷新。', g.margin + 4, g.listTop + 12, w - 2 * g.margin - 8, g.footerTop - 4);
  }
  if((typeof __RANK_RELEASE__ === 'undefined' || !__RANK_RELEASE__) && displayDiagnostics && reviewDiagnostics){
    ctx.fillStyle=colors.panel;
    ctx.fillRect(0,0,w,h);
    message(operations.join(' / ') || '尚无开放域调用',8,24,w-16,h-8);
  }else footer(w, g);
  ctx.restore();
}

function failure(error) {
  const detail = String(error && error.message || error);
  let reason;
  if (/缺少|not support/i.test(detail)) reason = '当前设备或基础库不支持排行榜。';
  else if (/permission|scope|denied|auth|权限/i.test(detail)) reason = '排行榜权限不足，请检查好友授权。';
  else if (/network|timeout|超时|disconnect|offline/i.test(detail)) reason = '网络连接异常，请稍后重试。';
  else if (/setUserCloudStorage|getUserCloudStorage/i.test(detail)) reason = '成绩同步失败，请稍后重试。';
  else reason = '好友成绩读取失败，请稍后刷新。';
  return (typeof __RANK_RELEASE__ === 'undefined' || !__RANK_RELEASE__) && (probe || reviewDiagnostics) ? reason + ' ' + detail : reason;
}

function clearPage() {
  page++;
  paintTicket++;
  paintQueued = false;
  for (const entry of avatars.values()) forgetImage(entry);
  avatars.clear();
  rows = [];
  ownId = '';
  ownRow = undefined;
  identityError = '';
  confirmedScore = null;
  totalInvalid = 0;
  offset = 0;
  notice = '';
}

async function read(local, diagnostic, total = LEGACY_TOTAL) {
  clearPage();
  const ticket = page;
  const current = () => visible && page === ticket;
  localScore = local;
  catalogTotal = total;
  visible = true;
  probe = diagnostic;
  state = 'loading';
  notice = '正在同步成绩，读取好友排行榜…';
  paint();
  try {
    const best = await mergeScore(local, total, current);
    if (!current()) return;
    confirmedScore = best;
    const response = await call('getFriendCloudStorage', { keyList: keysFor(total) });
    if (!current()) return;
    const result = ordered(response.data, total);
    rows = result.list;
    totalInvalid = result.invalid;
    state = 'ready';
    notice = totalInvalid ? '未取得有效好友成绩。' : '暂无好友成绩，邀请朋友一起捕捉动物吧！';
    paint();
    if (rows.length && typeof wx.getUserInfo === 'function') {
      try {
        const res = await call('getUserInfo', { openIdList: ['selfOpenId'], lang: 'zh_CN' });
        if (current()) {
          const me = res && Array.isArray(res.data) && res.data[0];
          ownId = me && typeof me.openId === 'string' ? me.openId : '';
          ownRow = ownId ? rows.find(row => row.id === ownId) : undefined;
          paint();
        }
      } catch (error) {
        if (current()) {
          identityError = (typeof __RANK_RELEASE__ === 'undefined' || !__RANK_RELEASE__) && (probe || reviewDiagnostics) ? String(error && error.message || 'getUserInfo 未完成') : '暂时无法识别本人的排名';
          paint();
        }
      }
    }
  } catch (error) {
    if (!current()) return;
    state = 'error';
    notice = failure(error);
    paint();
  }
}

function sync(local, total) {
  const authorization = syncGeneration;
  const ticket = ++backgroundJob;
  // The main domain retains the latest pending local score and retries only on
  // the next authorized connectivity / foreground / ranking-entry signal.
  mergeScore(local, total, () => syncGeneration === authorization && backgroundJob === ticket).catch(() => {});
}

function resize(msg) {
  const { width, height, dpr } = msg;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 8192 || height > 8192 ||
      !Number.isFinite(dpr) || dpr < 1 || dpr > 4) return;
  // WeChat only permits the main domain to set the shared canvas dimensions.
  scale = dpr;
}

function stop() {
  visible = false;
  syncGeneration++;
  backgroundJob++;
  desiredScores.clear();
  observedScores.clear();
  clearPage();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

wx.onMessage(msg => {
  if (!msg || typeof msg !== 'object') return;
  const formal = msg.channel === CHANNEL;
  if (msg.channel && !formal) return;
  if (formal) {
    if((typeof __RANK_RELEASE__ === 'undefined' || !__RANK_RELEASE__) && (msg.type==='show'||msg.type==='sync')){
      reviewDiagnostics=msg.reviewDiagnostics===true;
      displayDiagnostics=false;
      if(msg.type==='show')operations=[];
    }
    if ((typeof __RANK_RELEASE__ === 'undefined' || !__RANK_RELEASE__) && msg.type==='diagnostics' && visible && reviewDiagnostics) {
      displayDiagnostics=!displayDiagnostics;
      paint();
      return;
    }
    const total = msg.catalogTotal === undefined ? LEGACY_TOTAL : msg.catalogTotal;
    if ((msg.type === 'show' || msg.type === 'sync') && total !== LEGACY_TOTAL && total !== EXPANDED_TOTAL) return;
    switch (msg.type) {
      case 'show':
        if (validScore(msg.localCount, total)) { resize(msg); void read(msg.localCount, false, total); }
        break;
      case 'sync':
        if (validScore(msg.localCount, total)) sync(msg.localCount, total);
        break;
      case 'resize':
        resize(msg); paint();
        break;
      case 'scroll':
        if (visible && state === 'ready' && Number.isFinite(msg.dy)) {
          const g = boardGeometry(canvas.width / scale, canvas.height / scale);
          const target = Math.max(0, Math.min(offset + msg.dy, maxOffset(g)));
          if (target !== offset) { offset = target; paint(); }
        }
        break;
      case 'hide':
      case 'suspend':
        stop();
        break;
    }
  } else if ((typeof __RANK_RELEASE__ === 'undefined' || !__RANK_RELEASE__)) {
    // The isolated Stage1 harness still exercises its original protocol.
    if (msg.type === 'hide') stop();
    else if (msg.type === 'size') { resize(msg); paint(); }
    else if (msg.type === 'read' && validScore(msg.score)) void read(msg.score, true);
  }
});
