// Only the WeChat open data context may access friend records and identities.
'use strict';
const { boardGeometry } = require('./geometry.js');
// First release only. One namespace per domain instance, selected by the main
// domain from runtime metadata. Missing / changing environments fail closed.
const TOTAL = 210;
const PREFIXES = Object.freeze({release:'acf12_', trial:'acf12t_', develop:'acf12d_'});
let namespace = '';
let keys;
let slots;

// GF(16), irreducible polynomial X^4 + X + 1. Distinct lines share at most
// one point. The seventh coordinate is their slope (point at infinity).
function product(a, b) {
  let result = 0;
  while (b) {
    if (b & 1) result ^= a;
    a = (a << 1) ^ ((a & 8) ? 0x13 : 0);
    b >>= 1;
  }
  return result;
}

function selectNamespace(env) {
  if (typeof env !== 'string' || !Object.prototype.hasOwnProperty.call(PREFIXES, env)) return false;
  if (namespace) return namespace === PREFIXES[env];
  namespace = PREFIXES[env];
  keys = Array.from({length:112}, (_, i) => namespace + ('00' + i).slice(-3));
  slots = Array.from({length:TOTAL+1}, (_, n) => {
    if (n >= 208) return [keys[109 + n - 208]];
    const slope = n >> 4, intercept = n & 15;
    const row = [];
    for (let x = 0; x < 6; x++) row.push(keys[16*x + (intercept ^ product(slope,x))]);
    row.push(keys[96+slope]);
    return row;
  });
  return true;
}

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
let page = 0;
let syncGeneration = 0;
let backgroundJob = 0;
let localScore = 0;
let confirmedScore = null;
let desiredScore = -1;
let observedScore = -1;
const catalogTotal = TOTAL;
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
// A timeout does not cancel a native write. Only the native callback frees
// the single write slot. New reads remain possible while the slot is busy.
let unresolvedWrite = null;
let paintTicket = 0;
let paintQueued = false;
const avatars = new Map();

function validScore(n) {
  return Number.isInteger(n) && n >= 0 && n <= TOTAL;
}

// A surviving field carries a real submitted score. Never infer a score
// from its address. Absence of an entry differs from an explicit zero.
function stored(kvs) {
  if (!Array.isArray(kvs)) throw Error('微信返回了无效的托管数据');
  const seen = new Set();
  let best;
  for (const item of kvs) {
    if (!item || typeof item.key !== 'string') throw Error('托管数据异常');
    if (!item.key.startsWith(namespace)) continue;
    const n = Number(item.value);
    if (seen.has(item.key) || !validScore(n) || item.value !== String(n) ||
        !slots[n].includes(item.key)) throw Error('已有成绩格式无效，已保留原成绩');
    seen.add(item.key);
    if (best === undefined || n > best) best = n;
  }
  return best;
}

function ordered(records) {
  if (!Array.isArray(records)) throw Error('微信未返回好友成绩列表');
  const unique = new Map();
  let invalid = 0;
  for (const player of records) {
    try {
      const value = stored(player.KVDataList);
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

function native(method, params) {
  return new Promise((resolve, reject) => {
    if (typeof wx[method] !== 'function') return reject(Error('当前基础库缺少 ' + method));
    wx[method](Object.assign({}, params, {
      success(value){resolve(value);},
      fail(e) {
        const codes = [];
        if (e && e.errno !== undefined) codes.push('errno=' + e.errno);
        if (e && e.errCode !== undefined) codes.push('errCode=' + e.errCode);
        const detail=[...codes,e && (e.errMsg || e.message) || '调用失败'].join(' ');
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

function completeRow(n, rows) {
  return slots[n].every(key => rows.some(row => row.key === key && row.value === String(n)));
}

async function snapshot() {
  const { KVDataList } = await call('getUserCloudStorage', {keyList:keys.slice()});
  return {rows:KVDataList, best:stored(KVDataList)};
}

// Serialize this device only. Neither a local queue nor read-back is a
// cross-device transaction. A timeout is an unknown result, not a retry.
function mergeScore(local, current) {
  desiredScore = Math.max(desiredScore, local);
  const job = ownQueue.then(async () => {
    if (!current()) return null;
    const before = await snapshot();
    if (!current()) return null;
    const target = desiredScore;
    observedScore = Math.max(observedScore, before.best === undefined ? -1 : before.best);
    if (observedScore > target || completeRow(target, before.rows)) return observedScore;
    // One request. Even a repair may only use this client's real collection.
    const KVDataList = slots[target].map(key => ({key,value:String(target)}));
    if (unresolvedWrite) throw Error('setUserCloudStorage pending');
    const attempt = native('setUserCloudStorage', {KVDataList});
    unresolvedWrite = attempt;
    const settled = () => { if (unresolvedWrite === attempt) unresolvedWrite = null; };
    attempt.then(settled, settled);
    await deadline(attempt, 'setUserCloudStorage');
    if (!current()) return null;
    const check = await snapshot();
    if (!current()) return null;
    if (check.best === undefined || check.best < target ||
        (check.best === target && !completeRow(target, check.rows))) {
      throw Error('setUserCloudStorage incomplete');
    }
    observedScore = Math.max(observedScore, check.best);
    return observedScore;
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
  if (state === 'ready' && rows.length) {
    podium(w, g);
    drawRows(w, g);
  } else {
    message(notice, g.margin + 4, Math.min(h / 2, Math.max(28, g.podiumHeight / 2)), w - 2 * g.margin - 8, g.footerTop - 4);
  }
  if (state === 'ready' && totalInvalid && !rows.length) {
    message('部分成绩格式异常，请稍后重新进入。', g.margin + 4, g.listTop + 12, w - 2 * g.margin - 8, g.footerTop - 4);
  }
  footer(w, g);
  ctx.restore();
}

function failure(error) {
  const detail = String(error && error.message || error);
  let reason;
  if (/缺少|not support/i.test(detail)) reason = '当前设备或基础库不支持排行榜。';
  else if (/permission|scope|denied|auth|权限/i.test(detail)) reason = '排行榜权限不足，请检查好友授权。';
  else if (/network|timeout|超时|disconnect|offline/i.test(detail)) reason = '网络连接异常，请稍后重试。';
  else if (/setUserCloudStorage|getUserCloudStorage/i.test(detail)) reason = '成绩同步失败，请稍后重试。';
  else reason = '好友成绩读取失败，请稍后重新进入。';
  return reason;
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

async function read(local) {
  clearPage();
  const ticket = page;
  const current = () => visible && page === ticket;
  localScore = local;
  visible = true;
  state = 'loading';
  notice = '正在同步成绩，读取好友排行榜…';
  paint();
  try {
    const best = await mergeScore(local, current);
    if (!current()) return;
    confirmedScore = best;
    const response = await call('getFriendCloudStorage', { keyList: keys.slice() });
    if (!current()) return;
    const result = ordered(response.data);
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
          identityError = '暂时无法识别本人的排名';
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

function sync(local) {
  const authorization = syncGeneration;
  const ticket = ++backgroundJob;
  // The main domain retains the latest pending local score and retries only on
  // the next authorized connectivity / foreground / ranking-entry signal.
  mergeScore(local, () => syncGeneration === authorization && backgroundJob === ticket).catch(() => {});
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
  desiredScore = -1;
  observedScore = -1;
  clearPage();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

wx.onMessage(msg => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.channel !== CHANNEL) return;
  switch (msg.type) {
    case 'show':
    case 'sync':
      if (msg.catalogTotal !== TOTAL || !validScore(msg.localCount) || !selectNamespace(msg.launchEnv)) return;
      if (msg.type === 'show') { resize(msg); void read(msg.localCount); }
      else sync(msg.localCount);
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
});
