// samples/v1310/validation/offline.mjs
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import assert from "node:assert/strict";

// packages/level-format/index.js
var SCHEMA_VERSION = "1.0.0";
function validateLevel(value) {
  const errors = [], warnings = [];
  const fail = (condition, message) => {
    if (!condition) errors.push(message);
  };
  const obj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const integer = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
  if (!obj(value)) return { valid: false, errors: ["\u5173\u5361\u5FC5\u987B\u662F JSON \u5BF9\u8C61"], warnings };
  const d = value;
  fail(d.schemaVersion === SCHEMA_VERSION, "schemaVersion \u5FC5\u987B\u4E3A 1.0.0");
  fail(typeof d.id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(d.id), "id \u5FC5\u987B\u662F 1\u201380 \u4F4D\u5B57\u6BCD\u3001\u6570\u5B57\u3001\u77ED\u6A2A\u7EBF\u6216\u4E0B\u5212\u7EBF");
  fail(integer(d.order, 1, 1e4), "order \u5FC5\u987B\u4E3A 1\u201310000 \u7684\u6574\u6570");
  fail(typeof d.name === "string" && d.name.trim().length > 0 && d.name.length <= 80, "name \u5FC5\u987B\u4E3A 1\u201380 \u5B57\u7B26");
  fail(typeof d.emoji === "string" && d.emoji.length > 0 && d.emoji.length <= 20, "emoji \u5FC5\u987B\u4E3A 1\u201320 \u5B57\u7B26");
  fail(Array.isArray(d.palette) && d.palette.length === 6 && d.palette.every((c) => typeof c === "string" && /^#[\da-fA-F]{6}$/.test(c)), "palette \u5FC5\u987B\u5305\u542B 6 \u4E2A #RRGGBB \u989C\u8272");
  const board = d.board;
  const boardOK = obj(board) && integer(board.width, 1, 64) && board.height === board.width && Array.isArray(board.cells) && board.cells.length === board.width * board.height && board.cells.every((c) => integer(c, -1, 5));
  fail(boardOK, "board \u5FC5\u987B\u4E3A 1\u201364 \u7684\u6B63\u65B9\u5F62\uFF0Ccells \u6309\u884C\u5C55\u5F00\u4E14\u6BCF\u683C\u4E3A -1 \u6216\u989C\u8272\u7D22\u5F15 0\u20135");
  if (boardOK) fail(board.cells.some((c) => c >= 0), "\u753B\u5E03\u4E0D\u80FD\u5168\u90E8\u4E3A\u7A7A");
  const r = d.rules;
  fail(obj(r) && r.ruleset === "animal-catcher-v0229" && r.slotCapacity === 5 && r.queueColumns === 4 && r.visibleRows === 3 && integer(r.legacyLevelIndex, 0, 9999), "rules \u5FC5\u987B\u6307\u5B9A V0.22.9 \u89C4\u5219\u30015 \u69FD\u30014 \u5217\u30013 \u53EF\u89C1\u884C\u548C legacyLevelIndex");
  fail(obj(r) && Array.isArray(r.bondMilestones) && r.bondMilestones.length <= 3 && r.bondMilestones.every((v, i, a) => typeof v === "number" && v > 0 && v < 1 && (i === 0 || v > a[i - 1])), "bondMilestones \u5FC5\u987B\u662F\u6700\u591A 3 \u4E2A\u9012\u589E\u7684 (0,1) \u6570\u503C");
  if (obj(r) && r.legacyLevelIndex < 3 && r.bondMilestones?.length) fail(false, "legacyLevelIndex < 3 \u7684\u5173\u5361\u4E0D\u5F97\u914D\u7F6E\u52A8\u6001\u7ED1\u5B9A");
  const g = d.generation;
  fail(obj(g) && g.algorithm === "legacy-v0229" && integer(g.seed, 0, 4294967295) && g.difficulty === 2, "generation \u5FC5\u987B\u6307\u5B9A legacy-v0229\u3001uint32 seed \u548C difficulty: 2");
  const queueOK = Array.isArray(d.queue) && d.queue.length === 4 && d.queue.every((col) => Array.isArray(col) && col.length <= 1e3);
  fail(queueOK, "queue \u5FC5\u987B\u5305\u542B 4 \u5217\uFF0C\u6BCF\u5217\u6309\u9876\u90E8\u5230\u5C3E\u90E8\u6392\u5217\uFF0C\u6700\u591A 1000 \u7403");
  if (queueOK) {
    const ids = /* @__PURE__ */ new Map(), counts = Array(6).fill(0);
    for (let c = 0; c < 4; c++) for (const b of d.queue[c]) {
      const ok = obj(b) && integer(b.id, 1, 2147483647) && integer(b.c, 0, 5) && integer(b.n, 1, 12) && (b.bond === void 0 || integer(b.bond, 1, 2147483647));
      fail(ok, `\u7B2C ${c + 1} \u5217\u542B\u975E\u6CD5\u7403\uFF1Aid \u6B63\u6574\u6570\uFF0Cc \u4E3A 0\u20135\uFF0Cn \u4E3A 1\u201312\uFF0Cbond \u4E3A\u76EE\u6807 id`);
      if (!ok) continue;
      fail(!ids.has(b.id), `\u7403 id ${b.id} \u91CD\u590D`);
      ids.set(b.id, { b, col: c });
      counts[b.c] += b.n;
      if (r?.legacyLevelIndex === 0) fail(b.n <= 8, `\u9996\u5173\u89C4\u5219\u7684\u7403 ${b.id} \u5BB9\u91CF\u4E0D\u5F97\u5927\u4E8E 8`);
    }
    for (const { b, col } of ids.values()) if (b.bond !== void 0) {
      const mate = ids.get(b.bond);
      fail(mate && mate.b.bond === b.id && mate.col !== col, `\u7403 ${b.id} \u7684\u7ED1\u5B9A\u5FC5\u987B\u6307\u5411\u5176\u4ED6\u5217\u7684\u7403\uFF0C\u5E76\u53CC\u5411\u4E00\u81F4`);
    }
    if (boardOK) for (let c = 0; c < 6; c++) {
      const pixels = board.cells.filter((v) => v === c).length;
      fail(counts[c] === pixels, `\u989C\u8272 ${c}\uFF1A\u7403\u5BB9\u91CF\u5408\u8BA1 ${counts[c]} \u4E0E\u50CF\u7D20 ${pixels} \u4E0D\u4E00\u81F4`);
    }
  }
  if (d.referenceSolution !== void 0) fail(obj(d.referenceSolution) && d.referenceSolution.scope === "initial-queue-only" && Array.isArray(d.referenceSolution.path) && d.referenceSolution.path.length <= 4e3 && d.referenceSolution.path.every((v) => integer(v, 0, 3)), "referenceSolution \u4EC5\u53EF\u5B58\u521D\u59CB\u961F\u5217\u7684\u5217\u7D22\u5F15\u8DEF\u5F84");
  warnings.push("\u534F\u8BAE\u901A\u8FC7\u4E0D\u7B49\u4E8E\u5173\u5361\u53EF\u89E3\uFF1B\u8BF7\u53E6\u884C\u8FD0\u884C\u5305\u542B\u52A8\u6001\u7ED1\u5B9A\u7684\u5171\u4EAB\u89C4\u5219\u9A8C\u8BC1\u3002");
  return { valid: errors.length === 0, errors, warnings };
}

// packages/visible-bonds/policy.mjs
var VISIBLE_BOND_POLICY = "visible-distance-3-v1";
var DIAGONAL_BOND_POLICY = "visible-diagonal-v1";
var usesVisibleBonds = (policy) => policy === DIAGONAL_BOND_POLICY || policy === VISIBLE_BOND_POLICY;
function canActivatePositions(a, b) {
  return !!a && !!b && a.column !== b.column && a.row >= 0 && b.row >= 0 && a.row < 3 && b.row < 3 && Math.abs(a.row - b.row) + Math.abs(a.column - b.column) <= 3;
}
function isQueuePosition(p) {
  return Number.isInteger(p?.column) && p.column >= 0 && p.column < 4 && Number.isInteger(p.row) && p.row >= 0;
}
function isDynamicGeometry(a, b) {
  return isQueuePosition(a) && isQueuePosition(b) && Math.abs(a.column - b.column) === 1 && Math.min(a.row, b.row) === 0 && Math.max(a.row, b.row) === 1;
}
var canActivateDiagonal = isDynamicGeometry;
function isDiagonalPreset(a, b) {
  return isQueuePosition(a) && isQueuePosition(b) && Math.abs(a.column - b.column) === 1 && Math.abs(a.row - b.row) === 1;
}
function validateDiagonalPresets(queue) {
  const positions = /* @__PURE__ */ new Map(), errors = [];
  for (const [column, balls] of queue.entries()) for (const [row, ball] of balls.entries()) {
    positions.set(ball.id, { column, row, ball });
  }
  for (const [id, source] of positions) {
    const mateId = source.ball.bond;
    if (mateId === void 0 || id > mateId) continue;
    const mate = positions.get(mateId);
    if (mate && !isDiagonalPreset(source, mate))
      errors.push("\u7ED1\u5B9A " + id + " \u2194 " + mateId + " \u987B\u4E3A\u76F8\u90BB\u5217\u7684\u659C\u5BF9\u89D2\uFF0C\u6A2A\u5411\u3001\u7EB5\u5411\u8DDD\u79BB\u5404 1 \u683C");
  }
  return errors;
}
function validatePresetDistances(queue) {
  const errors = [], positions = /* @__PURE__ */ new Map();
  for (const [column, balls] of queue.entries()) {
    for (const [row, ball] of balls.entries()) positions.set(ball.id, { column, row, ball });
  }
  for (const [id, a] of positions) {
    if (!a.ball.bond || a.ball.bond < id) continue;
    const b = positions.get(a.ball.bond);
    if (!b) continue;
    const distance = Math.abs(a.row - b.row) + Math.abs(a.column - b.column);
    if (distance > 3) errors.push("\u7ED1\u5B9A " + id + " \u2194 " + b.ball.id + " \u66FC\u54C8\u987F\u8DDD\u79BB " + distance + " \u8D85\u8FC7 3 \u683C");
  }
  return errors;
}
function syncVisibleBonds(queue, slots = [], eligible = canActivatePositions) {
  for (const ball of slots) if (ball?.pendingBond !== void 0) delete ball.pendingBond;
  let pending;
  for (let column = 0; column < queue.length; column++) {
    const balls = queue[column];
    for (let row = 0; row < balls.length; row++) {
      const ball = balls[row];
      if (ball.pendingBond === void 0) continue;
      pending ??= /* @__PURE__ */ new Map();
      pending.set(ball.id, { column, row, ball });
    }
  }
  if (!pending) return;
  for (const pos of pending.values()) {
    const { ball } = pos;
    if (ball.pendingBond === void 0) continue;
    const mate = pending.get(ball.pendingBond);
    if (!mate) {
      if (queue.some((col) => col.some((member) => member.id === ball.pendingBond)))
        throw Error("Non-reciprocal pending bond " + ball.id + " / " + ball.pendingBond);
      delete ball.pendingBond;
      continue;
    }
    if (mate.ball.pendingBond !== ball.id || ball.bond || mate.ball.bond || pos.column === mate.column)
      throw Error("Invalid pending bond " + ball.id + " / " + mate.ball.id);
    if (eligible(pos, mate)) {
      ball.bond = mate.ball.id;
      mate.ball.bond = ball.id;
      delete ball.pendingBond;
      delete mate.ball.pendingBond;
    }
  }
}
function initialQueue(level) {
  const queue = level.queue.map((col) => col.map((ball) => ({ ...ball })));
  if (!usesVisibleBonds(level.rules.bondPolicy)) return queue;
  for (const col of queue) for (const ball of col) if (ball.bond !== void 0) {
    ball.pendingBond = ball.bond;
    delete ball.bond;
  }
  syncVisibleBonds(queue, [], level.rules.bondPolicy === DIAGONAL_BOND_POLICY ? canActivateDiagonal : canActivatePositions);
  return queue;
}

// packages/visible-bonds/protocol.mjs
function validateLevel2(value) {
  const board = value?.board;
  const rectangle = board && board.width !== board.height && [board.width, board.height].every((n) => Number.isInteger(n) && n >= 1 && n <= 64) && Array.isArray(board.cells) && board.cells.length === board.width * board.height;
  const side = rectangle ? Math.max(board.width, board.height) : 0;
  const normalized = rectangle ? { ...value, board: { width: side, height: side, cells: board.cells.concat(Array(side * side - board.cells.length).fill(-1)) } } : value;
  const result = validateLevel(normalized);
  if (!result.valid) return result;
  const policy = value.rules.bondPolicy;
  if (policy !== void 0 && !usesVisibleBonds(policy))
    result.errors.push("\u4E0D\u652F\u6301\u7684\u7ED1\u5B9A\u89C4\u5219\u7248\u672C " + policy);
  if (value.queue.some((col) => col.some((ball) => ball.pendingBond !== void 0)))
    result.errors.push("\u6B63\u5F0F\u5173\u5361\u53EA\u80FD\u4FDD\u5B58\u9884\u8BBE\u7ED1\u5B9A\uFF0C\u4E0D\u80FD\u4FDD\u5B58\u8FD0\u884C\u4E2D\u7684\u5F85\u6FC0\u6D3B\u72B6\u6001");
  if (policy === DIAGONAL_BOND_POLICY) result.errors.push(...validateDiagonalPresets(value.queue));
  if (policy === VISIBLE_BOND_POLICY) result.errors.push(...validatePresetDistances(value.queue));
  return { ...result, valid: !result.errors.length };
}
function assertLevel(value) {
  const result = validateLevel2(value);
  if (!result.valid) throw Error(result.errors.join("\n"));
  return value;
}

// packages/visible-bonds/rectangle.mjs
function rectangularRules(create, config, width, height) {
  const side = Math.max(width, height), square = create({ ...config, size: side });
  if (width === side) return Object.freeze({ ...square, height });
  const project = (grid) => {
    const result = Array(side * side).fill(-1);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) result[y * side + x] = grid[y * width + x];
    return result;
  };
  const toSquare = (i) => Math.floor(i / width) * side + i % width;
  const fromSquare = (i) => i < 0 ? -1 : Math.floor(i / side) * width + i % side;
  const restore = (grid) => Array.from({ length: width * height }, (_, i) => grid[toSquare(i)]);
  const input = (s) => ({ ...s, a: project(s.a) });
  const output = (s) => s && { ...s, a: restore(s.a) };
  const stride = create(config);
  const rules = {
    ...square,
    size: width,
    height,
    exposed: stride.exposed,
    exposedColorInColumn: (a, c, x) => fromSquare(square.exposedColorInColumn(project(a), c, x)),
    nextColumnCapture: (a, c, x) => fromSquare(square.nextColumnCapture(project(a), c, x)),
    consume(a, c, n) {
      const mapped = new Proxy(project(a), { set(target, key, value) {
        target[key] = value;
        a[fromSquare(Number(key))] = value;
        return true;
      } });
      return square.consume(mapped, c, n);
    },
    nextCaptureSlot: (a, slots) => stride.nextCaptureSlot(a, slots),
    settle: (s) => output(square.settle(input(s))),
    advance: (s, ...args) => output(square.advance(input(s), ...args)),
    advanceRuntime: (s, ...args) => output(square.advanceRuntime(input(s), ...args)),
    activateBonds: (s) => square.activateBonds({ ...s, grid: project(s.grid) }),
    netTrial(a, ...args) {
      const t = square.netTrial(project(a), ...args);
      return { ...t, a: restore(t.a), pixels: t.pixels.map(fromSquare) };
    },
    findBalancedNetPlan(a, ...args) {
      const t = square.findBalancedNetPlan(project(a), ...args);
      return t && { ...t, pixels: t.pixels.map(fromSquare) };
    }
  };
  if (square.solve) rules.solve = (s, ...args) => square.solve(input(s), ...args);
  if (square.generate) rules.generate = (a, ...args) => square.generate(project(a), ...args);
  if (square.solveLevel) rules.solveLevel = (s, ...args) => square.solveLevel(input(s), ...args);
  if (square.validateSolution) rules.validateSolution = (s, ...args) => {
    const result = square.validateSolution(input(s), ...args);
    return { ...result, state: output(result.state) };
  };
  return Object.freeze(rules);
}

// packages/core/legacy-kernel.js
function createLegacyKernel({ size: N, levelIndex: level }) {
  function exposed(a, i) {
    if (a[i] < 0) return false;
    for (let j = i + N; j < a.length; j += N) if (a[j] >= 0) return false;
    return true;
  }
  function exposedColorInColumn(a, c, x) {
    for (let y = N - 1; y >= 0; y--) {
      const i = y * N + x;
      if (a[i] >= 0) return a[i] === c ? i : -1;
    }
    return -1;
  }
  function nextColumnCapture(a, c, lockedColumn = -1) {
    if (lockedColumn >= 0) {
      const i = exposedColorInColumn(a, c, lockedColumn);
      if (i >= 0) return i;
    }
    let best = -1, bestY = -1;
    for (let x = 0; x < N; x++) {
      const i = exposedColorInColumn(a, c, x);
      if (i < 0) continue;
      const y = Math.floor(i / N);
      if (y > bestY) {
        best = i;
        bestY = y;
      }
    }
    return best;
  }
  function consume(a, c, n) {
    let count = 0, column = -1;
    while (count < n) {
      const i = nextColumnCapture(a, c, column);
      if (i < 0) break;
      a[i] = -1;
      column = i % N;
      count++;
    }
    return count;
  }
  function topPairColumns(s, i, capacity = 5) {
    const a = s.q[i]?.[0];
    if (!a) return null;
    if (!a.bond) return s.ss.length + 1 <= capacity ? [i] : null;
    let match = -1;
    for (let c = 0; c < s.q.length; c++) if (c !== i && s.q[c]?.[0]?.id === a.bond) match = c;
    return match >= 0 && s.ss.length + 2 <= capacity ? [i, match] : null;
  }
  function advance(state, i, capacity = 5) {
    const selected = topPairColumns(state, i, capacity);
    if (!selected) return null;
    let a = state.a.slice(), q = state.q.map((col) => col.slice()), ss = state.ss.map((t) => ({ ...t }));
    for (let c of selected) {
      let t = q[c].shift();
      ss.push({ ...t });
    }
    let moved;
    do {
      moved = false;
      for (let t of ss) {
        let n = consume(a, t.c, t.n);
        t.n -= n;
        if (n) moved = true;
      }
      ss = ss.filter((t) => t.n > 0);
    } while (moved);
    return { a, q, ss };
  }
  function outcome(s, capacity = 5) {
    if (s.a.every((v) => v < 0)) return "win";
    return s.q.some((_, i) => topPairColumns(s, i, capacity)) ? "play" : "lose";
  }
  function solve(initial, budget = 5e3, capacity = 5) {
    let seen = /* @__PURE__ */ new Set(), visits = 0, cut = false;
    function dfs(s) {
      let o = outcome(s, capacity);
      if (o === "win") return [];
      if (o === "lose") return null;
      if (++visits > budget) {
        cut = true;
        return null;
      }
      let key = s.a.join(",") + "|" + s.q.map((col) => col.map((t) => t.id + ":" + t.c + ":" + t.n + ":" + (t.bond || 0)).join(",")).join(";") + "|" + s.ss.map((t) => t.c + ":" + t.n).join(",");
      if (seen.has(key)) return null;
      seen.add(key);
      let opts = s.q.map((col, i) => topPairColumns(s, i, capacity) ? { i, s: advance(s, i, capacity) } : null).filter(Boolean);
      opts.sort((x, y) => x.s.ss.length - y.s.ss.length || x.i - y.i);
      for (let t of opts) {
        let path2 = dfs(t.s);
        if (path2) return [t.i, ...path2];
        if (cut) return null;
      }
      return null;
    }
    let path = dfs(initial);
    return { path, visits, status: path ? "solved" : cut ? "unknown" : "unsolvable" };
  }
  function rng(seed) {
    return () => {
      seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
      return seed / 4294967296;
    };
  }
  function generate(a, seed = 1, difficulty = 2) {
    let random = rng(seed), copy = a.slice(), q = [], maxBall = level === 0 ? 8 : 12;
    let guard = 0;
    while (copy.some((v) => v >= 0) && guard++ < 1e3) {
      let counts = Array(6).fill(0), remain = Array(6).fill(0);
      copy.forEach((v, i) => {
        if (v >= 0) {
          remain[v]++;
          if (exposed(copy, i)) counts[v]++;
        }
      });
      let options = counts.map((n2, c2) => ({ c: c2, n: n2, remain: remain[c2] })).filter((x) => x.n);
      options.sort((a2, b) => b.n - a2.n || a2.remain - b.remain);
      let picked = options[Math.floor(random() * Math.min(3, options.length))];
      let c = picked.c, n = consume(copy, c, maxBall);
      if (n <= 0) throw Error("capture path stalled");
      q.push({ c, n });
    }
    if (copy.some((v) => v >= 0)) throw Error("capture path failed");
    const lanes = (seq) => Array.from({ length: 4 }, (_, i) => seq.filter((_2, j) => j % 4 === i));
    const validate = (candidate, path) => {
      let s = { a: a.slice(), q: candidate.map((x) => x.slice()), ss: [] };
      for (const i of path) {
        if (!s.q[i]?.length || s.ss.length >= 5) return null;
        s = advance(s, i);
      }
      return outcome(s) === "win" ? s : null;
    };
    let base = q.slice(), best = lanes(base);
    base.forEach((ball, i) => ball.id = i + 1);
    let basePath = base.map((_, i) => i % 4);
    if (!validate(best, basePath)) throw Error("base path invalid");
    let proof = { path: basePath, status: "solved", visits: 0 };
    function assess(candidate, path) {
      let s = { a: a.slice(), q: candidate.map((x) => x.slice()), ss: [] }, peak = 0, pressure = 0;
      for (let i of path) {
        s = advance(s, i);
        peak = Math.max(peak, s.ss.length);
        pressure += s.ss.length;
      }
      return { peak, pressure };
    }
    let metrics = assess(best, proof.path), score = (m) => m.peak * 120 + m.pressure * 2;
    for (let j = 0; j < (level >= 14 ? 3 : level >= 9 ? 8 : 48); j++) {
      let candidate = base.slice();
      for (let k = 0; k < candidate.length - 1; k++) if (random() < 0.48) {
        let other = Math.min(candidate.length - 1, k + 1 + Math.floor(random() * 4));
        [candidate[k], candidate[other]] = [candidate[other], candidate[k]];
      }
      candidate = lanes(candidate);
      let r = solve({ a: a.slice(), q: candidate, ss: [] }, 12e3);
      if (!r.path) continue;
      let m = assess(candidate, r.path);
      if (score(m) > score(metrics)) {
        best = candidate;
        proof = r;
        metrics = m;
      }
    }
    return { q: best, proof, bondCount: 0, metrics, ballCount: q.length, smallBalls: q.filter((x) => x.n <= 4).length };
  }
  function rebalanceNetColor(queue, slots, color, count, mode = 0) {
    const q = queue.map((col) => col.map((b) => ({ ...b }))), ss = slots.map((b) => b ? { ...b } : null);
    const queued = [];
    for (let col = 0; col < q.length; col++) for (let row = 0; row < q[col].length; row++) {
      const b = q[col][row];
      if (b.c === color && b.n > 0) queued.push({ ball: b, col, row });
    }
    queued.sort((a, b) => (mode % 2 ? a.row - b.row : b.row - a.row) || (mode % 2 ? a.col - b.col : b.col - a.col));
    const occupied = ss.map((ball, i) => ({ ball, i })).filter((x) => x.ball?.c === color && x.ball.n > 0);
    const targets = mode >= 2 ? [...occupied, ...queued] : [...queued, ...occupied];
    let remaining2 = count;
    for (const t of targets) {
      if (!remaining2) break;
      const used = Math.min(t.ball.n, remaining2);
      t.ball.n -= used;
      remaining2 -= used;
      if (t.i !== void 0) t.ball.display = t.ball.n;
    }
    if (remaining2) return null;
    const nextQ = q.map((col) => col.filter((ball) => ball.n > 0));
    const nextSlots = ss.map((ball) => ball && ball.n > 0 ? ball : null);
    const ids = new Set(nextQ.flat().map((b) => b.id));
    for (const b of nextQ.flat()) if (b.bond && !ids.has(b.bond)) delete b.bond;
    return { q: nextQ, ss: nextSlots };
  }
  function netTrial(grid, color, target, random = Math.random) {
    const a = grid.slice(), pixels = [];
    for (let n = 0; n < target; n++) {
      const candidates = [];
      for (let i = 0; i < a.length; i++) if (a[i] === color && exposed(a, i)) candidates.push(i);
      if (!candidates.length) break;
      const k = candidates[Math.floor(random() * candidates.length)];
      a[k] = -1;
      pixels.push(k);
    }
    return { a, pixels };
  }
  function findBalancedNetPlan(grid, queue, slots, available, random = Math.random) {
    const colors = available.slice();
    for (let i = colors.length - 1; i > 0; i--) {
      const k = Math.floor(random() * (i + 1));
      [colors[i], colors[k]] = [colors[k], colors[i]];
    }
    const target = 10 + Math.floor(random() * 6);
    let fallback = null;
    for (const color of colors) {
      const trial = netTrial(grid, color, target, random);
      if (!trial.pixels.length) continue;
      for (let mode = 0; mode < 4; mode++) {
        const revised = rebalanceNetColor(queue, slots, color, trial.pixels.length, mode);
        if (!revised) continue;
        const attempt = { color, pixels: trial.pixels, queue: revised.q, slots: revised.ss };
        if (!fallback) fallback = attempt;
        const proof = solve({ a: trial.a, q: revised.q, ss: revised.ss.filter(Boolean).sort((a, b) => (a.serial ?? 0) - (b.serial ?? 0)) }, 8500, revised.ss.length);
        if (proof.path) return attempt;
      }
    }
    return fallback;
  }
  return { exposed, exposedColorInColumn, nextColumnCapture, consume, topPairColumns, advance, outcome, solve, rng, generate, rebalanceNetColor, netTrial, findBalancedNetPlan };
}

// packages/core/index.js
function cloneState(state) {
  return {
    ...state,
    a: state.a.slice(),
    q: state.q.map((column) => column.map((ball) => ({ ...ball }))),
    ss: state.ss.map((ball) => ({ ...ball }))
  };
}
function createRules({ size, levelIndex, seed = 20261124, bondMilestones }) {
  if (!Number.isInteger(size) || size < 1 || size > 128) throw new RangeError("Invalid board size");
  if (!Number.isInteger(levelIndex) || levelIndex < 0) throw new RangeError("Invalid legacy level index");
  const legacy = createLegacyKernel({ size, levelIndex });
  const milestones = bondMilestones ?? (levelIndex < 3 ? [] : levelIndex === 3 ? [0.25, 0.5] : [0.25, 0.5, 0.7]);
  function activateBonds(context2) {
    const { grid, queue, slots, total, done = false, active = 0, arrivals = 0, netBusy = false } = context2;
    let { bondsActivated = 0, bondTrySignature = "" } = context2;
    let probeVisits = 0;
    const result = (activated = false, freshBondIds = [], proof = null) => ({ activated, bondsActivated, bondTrySignature, freshBondIds, proof, probeVisits });
    if (!milestones.length || done || active || arrivals || netBusy || !total) return result();
    const remaining2 = grid.filter((v) => v >= 0).length;
    const achieved = (total - remaining2) / total;
    if (bondsActivated >= milestones.length || achieved < milestones[bondsActivated]) return result();
    const signature = remaining2 + "|" + queue.map((col) => col.map((b) => b.id + ":" + (b.bond || "")).join(",")).join(";") + "|" + slots.map((b) => b ? b.c + ":" + b.n : "_").join(",");
    if (signature === bondTrySignature) return result();
    bondTrySignature = signature;
    const candidates = [];
    for (let c = 0; c < 4; c++) for (const n of [c - 1, c + 1]) {
      if (n < 0 || n >= 4) continue;
      const a = queue[c]?.[0], b = queue[n]?.[1];
      if (a && !a.bond && b && !b.bond) candidates.push([a, b]);
    }
    const random = legacy.rng(seed + levelIndex * 17011 + bondsActivated * 947 >>> 0);
    for (let k = candidates.length - 1; k > 0; k--) {
      const j = Math.floor(random() * (k + 1));
      [candidates[k], candidates[j]] = [candidates[j], candidates[k]];
    }
    for (const [a, b] of candidates) {
      a.bond = b.id;
      b.bond = a.id;
      const proof = legacy.solve({ a: grid.slice(), q: queue, ss: slots.filter(Boolean).sort((x, y) => (x.serial ?? 0) - (y.serial ?? 0)) }, 2e4, slots.length);
      probeVisits += proof.visits;
      if (proof.path) {
        bondsActivated++;
        bondTrySignature = "";
        return result(true, [a.id, b.id], proof);
      }
      delete a.bond;
      delete b.bond;
    }
    return result();
  }
  function selection(queue, slots, column, row = 0, grabMode = false) {
    if (!Number.isInteger(column) || !Number.isInteger(row) || row < 0 || row > 2 || !queue[column]?.[row]) return null;
    if (row === 0) return legacy.topPairColumns({ q: queue, ss: slots.filter(Boolean).sort((a, b) => (a.serial ?? 0) - (b.serial ?? 0)) }, column, slots.length)?.map((c) => ({ c, row: 0 })) ?? null;
    return grabMode && !queue[column][row].bond && slots.some((x) => !x) ? [{ c: column, row }] : null;
  }
  function nextCaptureSlot(grid, slots) {
    if (slots.some((ball) => ball?.running)) return { kind: "running" };
    const order = slots.map((ball, index) => ({ ball, index })).filter((x) => x.ball).sort((a, b) => (a.ball.serial ?? 0) - (b.ball.serial ?? 0));
    for (const { ball, index } of order) {
      if (!ball.ready) return { kind: "waiting", index };
      if (grid.some((value, pixel) => value === ball.c && legacy.exposed(grid, pixel))) return { kind: "capture", index };
    }
    return { kind: "idle" };
  }
  function settle(initial) {
    const state = cloneState(initial);
    state.ss = state.ss.map((ball) => ({ ...ball, ready: true, running: false })).sort((a, b) => (a.serial ?? 0) - (b.serial ?? 0));
    for (; ; ) {
      const next = nextCaptureSlot(state.a, state.ss);
      if (next.kind !== "capture") break;
      const ball = state.ss[next.index];
      ball.n -= legacy.consume(state.a, ball.c, ball.n);
      if (!ball.n) state.ss.splice(next.index, 1);
    }
    return state;
  }
  function advanceRuntime(initial, column, capacity = 5) {
    const selected = legacy.topPairColumns(initial, column, capacity);
    if (!selected) return null;
    const state = cloneState(initial);
    let serial = Math.max(0, ...state.ss.map((ball) => ball.serial ?? 0));
    for (const c of selected) state.ss.push({ ...state.q[c].shift(), serial: ++serial, ready: true, running: false });
    return settle(state);
  }
  function activateState(state, total, capacity) {
    const slots = [...state.ss, ...Array(Math.max(0, capacity - state.ss.length)).fill(null)];
    const result = activateBonds({ grid: state.a, queue: state.q, slots, total, bondsActivated: state.bondsActivated ?? 0, bondTrySignature: state.bondTrySignature ?? "" });
    state.bondsActivated = result.bondsActivated;
    state.bondTrySignature = result.bondTrySignature;
    return result;
  }
  function validateSolution(initial, path, options = {}) {
    const { capacity = 5, total = initial.a.filter((v) => v >= 0).length, bondsActivated = initial.bondsActivated ?? 0 } = options;
    let state = cloneState({ ...initial, bondsActivated });
    const events = [];
    let probeVisits = 0;
    for (let step = 0; step < path.length; step++) {
      if (legacy.outcome(state, capacity) === "win") return { valid: false, reason: "trailing-actions", step, state, events, probeVisits };
      const next = advanceRuntime(state, path[step], capacity);
      if (!next) return { valid: false, reason: "illegal-selection", step, state, events, probeVisits };
      state = next;
      const binding = activateState(state, total, capacity);
      probeVisits += binding.probeVisits;
      if (binding.activated) events.push({ step, ids: binding.freshBondIds });
    }
    const valid = legacy.outcome(state, capacity) === "win";
    return { valid, reason: valid ? "win" : "incomplete", step: path.length, state, events, probeVisits };
  }
  function solveLevel(initial, options = {}) {
    const { budget = 5e3, capacity = 5, total = initial.a.filter((v) => v >= 0).length, bondsActivated = initial.bondsActivated ?? 0 } = options;
    if (!Number.isInteger(budget) || budget < 1) throw new RangeError("budget must be a positive integer");
    const seen = /* @__PURE__ */ new Set();
    let visits = 0, probeVisits = 0, cut = false;
    const starting = cloneState({ ...initial, bondsActivated });
    function key(state) {
      return state.a.join(",") + "|" + state.q.map((col) => col.map((b) => [b.id, b.c, b.n, b.bond || 0].join(":")).join(",")).join(";") + "|" + state.ss.map((b) => [b.c, b.n].join(":")).join(",") + "|" + state.bondsActivated;
    }
    function dfs(state) {
      const result = legacy.outcome(state, capacity);
      if (result === "win") return [];
      if (result === "lose") return null;
      if (++visits > budget) {
        cut = true;
        return null;
      }
      const signature = key(state);
      if (seen.has(signature)) return null;
      seen.add(signature);
      const moves = state.q.map((_, column) => {
        const next = advanceRuntime(state, column, capacity);
        return next ? { column, next } : null;
      }).filter(Boolean).sort((a, b) => a.next.ss.length - b.next.ss.length || a.column - b.column);
      for (const move of moves) {
        const activation = activateState(move.next, total, capacity);
        probeVisits += activation.probeVisits;
        const rest = dfs(move.next);
        if (rest) return [move.column, ...rest];
        if (cut) return null;
      }
      return null;
    }
    const path = dfs(starting);
    if (!path) return { path: null, visits, probeVisits, status: cut ? "budget" : "unsolved", verified: false };
    const replay = validateSolution(starting, path, { total, capacity, bondsActivated });
    if (!replay.valid) throw new Error("Internal error: solver path failed shared-rule replay");
    return { path, visits, probeVisits: probeVisits + replay.probeVisits, status: "solved", verified: true, bondEvents: replay.events };
  }
  return Object.freeze({ ...legacy, size, levelIndex, seed, milestones: [...milestones], activateBonds, selection, nextCaptureSlot, settle, advanceRuntime, validateSolution, solveLevel });
}

// packages/visible-bonds/core/legacy-kernel.js
function withVisibleQueue(base, syncBonds) {
  const { topPairColumns, consume, outcome, netTrial } = base;
  function advance(state, i, capacity = 5) {
    const selected = topPairColumns(state, i, capacity);
    if (!selected) return null;
    let a = state.a.slice(), q = state.q.map((col) => col.map((ball) => ball.pendingBond === void 0 ? ball : { ...ball })), ss = state.ss.map((t) => ({ ...t }));
    for (let c of selected) {
      let t = q[c].shift();
      ss.push({ ...t });
    }
    syncBonds(q, ss);
    let moved;
    do {
      moved = false;
      for (let t of ss) {
        let n = consume(a, t.c, t.n);
        t.n -= n;
        if (n) moved = true;
      }
      ss = ss.filter((t) => t.n > 0);
    } while (moved);
    return { a, q, ss };
  }
  function solve(initial, budget = 5e3, capacity = 5) {
    let seen = /* @__PURE__ */ new Set(), visits = 0, cut = false;
    function dfs(s) {
      let o = outcome(s, capacity);
      if (o === "win") return [];
      if (o === "lose") return null;
      if (++visits > budget) {
        cut = true;
        return null;
      }
      let key = s.a.join(",") + "|" + s.q.map((col) => col.map((t) => t.id + ":" + t.c + ":" + t.n + ":" + (t.bond || (t.pendingBond ? -t.pendingBond : 0))).join(",")).join(";") + "|" + s.ss.map((t) => t.c + ":" + t.n).join(",");
      if (seen.has(key)) return null;
      seen.add(key);
      let opts = s.q.map((col, i) => topPairColumns(s, i, capacity) ? { i, s: advance(s, i, capacity) } : null).filter(Boolean);
      opts.sort((x, y) => x.s.ss.length - y.s.ss.length || x.i - y.i);
      for (let t of opts) {
        let path2 = dfs(t.s);
        if (path2) return [t.i, ...path2];
        if (cut) return null;
      }
      return null;
    }
    let path = dfs(initial);
    return { path, visits, status: path ? "solved" : cut ? "unknown" : "unsolvable" };
  }
  function rebalanceNetColor(queue, slots, color, count, mode = 0) {
    const result = base.rebalanceNetColor(queue, slots, color, count, mode);
    if (result) syncBonds(result.q, result.ss);
    return result;
  }
  function findBalancedNetPlan(grid, queue, slots, available, random = Math.random) {
    const colors = available.slice();
    for (let i = colors.length - 1; i > 0; i--) {
      const k = Math.floor(random() * (i + 1));
      [colors[i], colors[k]] = [colors[k], colors[i]];
    }
    const target = 10 + Math.floor(random() * 6);
    let fallback = null;
    for (const color of colors) {
      const trial = netTrial(grid, color, target, random);
      if (!trial.pixels.length) continue;
      for (let mode = 0; mode < 4; mode++) {
        const revised = rebalanceNetColor(queue, slots, color, trial.pixels.length, mode);
        if (!revised) continue;
        const attempt = { color, pixels: trial.pixels, queue: revised.q, slots: revised.ss };
        if (!fallback) fallback = attempt;
        const proof = solve({ a: trial.a, q: revised.q, ss: revised.ss.filter(Boolean).sort((a, b) => (a.serial ?? 0) - (b.serial ?? 0)) }, 8500, revised.ss.length);
        if (proof.path) return attempt;
      }
    }
    return fallback;
  }
  return { ...base, advance, solve, rebalanceNetColor, findBalancedNetPlan };
}

// packages/visible-bonds/core/index.js
function createRules2(config) {
  const { size, levelIndex, seed = 20261124, bondPolicy } = config;
  const base = createRules(config);
  const { selection, nextCaptureSlot, settle, milestones } = base;
  const geometry = bondPolicy === DIAGONAL_BOND_POLICY ? canActivateDiagonal : canActivatePositions;
  const syncBonds = (queue, slots) => syncVisibleBonds(queue, slots, geometry);
  const legacy = withVisibleQueue(base, syncBonds);
  function activateBonds(context2) {
    const { grid, queue, slots, total, done = false, active = 0, arrivals = 0, netBusy = false } = context2;
    let { bondsActivated = 0, bondTrySignature = "" } = context2;
    let probeVisits = 0;
    const result = (activated = false, freshBondIds = [], proof = null) => ({ activated, bondsActivated, bondTrySignature, freshBondIds, proof, probeVisits });
    if (!milestones.length || done || active || arrivals || netBusy || !total) return result();
    const remaining2 = grid.filter((v) => v >= 0).length;
    const achieved = (total - remaining2) / total;
    if (bondsActivated >= milestones.length || achieved < milestones[bondsActivated]) return result();
    const signature = remaining2 + "|" + queue.map((col) => col.map((b) => b.id + ":" + (b.bond || (b.pendingBond ? -b.pendingBond : ""))).join(",")).join(";") + "|" + slots.map((b) => b ? b.c + ":" + b.n : "_").join(",");
    if (signature === bondTrySignature) return result();
    bondTrySignature = signature;
    const candidates = [];
    for (let c = 0; c < 4; c++) for (const n of [c - 1, c + 1]) {
      if (n < 0 || n >= 4) continue;
      const a = queue[c]?.[0], b = queue[n]?.[1];
      if (a && b && a.id !== b.id && !a.bond && !a.pendingBond && !b.bond && !b.pendingBond && isDynamicGeometry({ column: c, row: 0 }, { column: n, row: 1 })) candidates.push([a, b, c, n]);
    }
    const random = legacy.rng(seed + levelIndex * 17011 + bondsActivated * 947 >>> 0);
    for (let k = candidates.length - 1; k > 0; k--) {
      const j = Math.floor(random() * (k + 1));
      [candidates[k], candidates[j]] = [candidates[j], candidates[k]];
    }
    for (const [a, b, column, neighbor] of candidates) {
      a.bond = b.id;
      b.bond = a.id;
      const proof = legacy.solve({ a: grid.slice(), q: queue, ss: slots.filter(Boolean).sort((x, y) => (x.serial ?? 0) - (y.serial ?? 0)) }, 2e4, slots.length);
      probeVisits += proof.visits;
      if (proof.path) {
        if (queue[column][0] !== a || queue[neighbor][1] !== b || a.bond !== b.id || b.bond !== a.id)
          throw Error("Dynamic proposal changed position or mate during feasibility check");
        bondsActivated++;
        bondTrySignature = "";
        return result(true, [a.id, b.id], proof);
      }
      delete a.bond;
      delete b.bond;
    }
    return result();
  }
  function advanceRuntime(initial, column, capacity = 5) {
    const selected = legacy.topPairColumns(initial, column, capacity);
    if (!selected) return null;
    const q = initial.q.map((col) => col.slice()), ss = initial.ss.slice();
    let serial = Math.max(0, ...ss.map((ball) => ball.serial ?? 0));
    for (const c of selected) ss.push({ ...q[c].shift(), serial: ++serial, ready: true, running: false });
    const next = settle({ ...initial, q, ss });
    syncBonds(next.q, next.ss);
    return next;
  }
  function activateState(state, total, capacity) {
    const slots = [...state.ss, ...Array(Math.max(0, capacity - state.ss.length)).fill(null)];
    const result = activateBonds({ grid: state.a, queue: state.q, slots, total, bondsActivated: state.bondsActivated ?? 0, bondTrySignature: state.bondTrySignature ?? "" });
    state.bondsActivated = result.bondsActivated;
    state.bondTrySignature = result.bondTrySignature;
    return result;
  }
  function validateSolution(initial, path, options = {}) {
    const { capacity = 5, total = initial.a.filter((v) => v >= 0).length, bondsActivated = initial.bondsActivated ?? 0 } = options;
    let state = cloneState({ ...initial, bondsActivated });
    const events = [];
    let probeVisits = 0;
    for (let step = 0; step < path.length; step++) {
      if (legacy.outcome(state, capacity) === "win") return { valid: false, reason: "trailing-actions", step, state, events, probeVisits };
      const next = advanceRuntime(state, path[step], capacity);
      if (!next) return { valid: false, reason: "illegal-selection", step, state, events, probeVisits };
      state = next;
      const binding = activateState(state, total, capacity);
      probeVisits += binding.probeVisits;
      if (binding.activated) events.push({ step, ids: binding.freshBondIds });
    }
    const valid = legacy.outcome(state, capacity) === "win";
    return { valid, reason: valid ? "win" : "incomplete", step: path.length, state, events, probeVisits };
  }
  function solveLevel(initial, options = {}) {
    const { budget = 5e3, capacity = 5, total = initial.a.filter((v) => v >= 0).length, bondsActivated = initial.bondsActivated ?? 0 } = options;
    if (!Number.isInteger(budget) || budget < 1) throw new RangeError("budget must be a positive integer");
    const seen = /* @__PURE__ */ new Set();
    let visits = 0, probeVisits = 0, cut = false;
    const starting = cloneState({ ...initial, bondsActivated });
    function key(state) {
      return state.a.join(",") + "|" + state.q.map((col) => col.map((b) => [b.id, b.c, b.n, b.bond || (b.pendingBond ? -b.pendingBond : 0)].join(":")).join(",")).join(";") + "|" + state.ss.map((b) => [b.c, b.n].join(":")).join(",") + "|" + state.bondsActivated;
    }
    function dfs(state) {
      const result = legacy.outcome(state, capacity);
      if (result === "win") return [];
      if (result === "lose") return null;
      if (++visits > budget) {
        cut = true;
        return null;
      }
      const signature = key(state);
      if (seen.has(signature)) return null;
      seen.add(signature);
      const moves = state.q.map((_, column) => {
        const next = advanceRuntime(state, column, capacity);
        return next ? { column, next } : null;
      }).filter(Boolean).sort((a, b) => a.next.ss.length - b.next.ss.length || a.column - b.column);
      for (const move of moves) {
        const activation = activateState(move.next, total, capacity);
        probeVisits += activation.probeVisits;
        const rest = dfs(move.next);
        if (rest) return [move.column, ...rest];
        if (cut) return null;
      }
      return null;
    }
    const path = dfs(starting);
    if (!path) return { path: null, visits, probeVisits, status: cut ? "budget" : "unsolved", verified: false };
    const replay = validateSolution(starting, path, { total, capacity, bondsActivated });
    if (!replay.valid) throw new Error("Internal error: solver path failed shared-rule replay");
    return { path, visits, probeVisits: probeVisits + replay.probeVisits, status: "solved", verified: true, bondEvents: replay.events };
  }
  return Object.freeze({ ...legacy, size, levelIndex, seed, bondPolicy, syncBonds, milestones: [...milestones], activateBonds, selection, nextCaptureSlot, settle, advanceRuntime, validateSolution, solveLevel });
}

// packages/visible-bonds/index.mjs
function rulesForLevel(level) {
  const createRules3 = usesVisibleBonds(level.rules.bondPolicy) ? createRules2 : createRules;
  const config = {
    size: level.board.width,
    levelIndex: level.rules.legacyLevelIndex,
    seed: level.generation.seed,
    bondMilestones: level.rules.bondMilestones,
    bondPolicy: level.rules.bondPolicy
  };
  return level.board.width === level.board.height ? createRules3(config) : rectangularRules(createRules3, config, level.board.width, level.board.height);
}

// packages/analysis/scoring.mjs
var DEFAULT_WEIGHTS = Object.freeze({ pressure: 30, risk: 30, decisions: 20, binding: 10, length: 10 });

// packages/analysis/index.mjs
var PRESETS = Object.freeze({ quick: { branchBudget: 200, totalBudget: 2e4, runs: 10, seed: 20261126 }, deep: { branchBudget: 5e3, totalBudget: 3e5, runs: 50, seed: 20261126 } });
var STATUS_LABELS = Object.freeze({ solvable: "\u5DF2\u8BC1\u660E\u540E\u7EED\u53EF\u89E3", unsolvable: "\u5DF2\u8BC1\u660E\u540E\u7EED\u65E0\u89E3", failure: "\u7ACB\u5373\u5931\u8D25", unknown: "\u9884\u7B97\u8017\u5C3D / \u672A\u77E5" });
var remaining = (s) => s.a.filter((c) => c >= 0).length;
function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.keys(value).sort().filter((k) => value[k] !== void 0).map((k) => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
  return JSON.stringify(value);
}
function levelContent(level) {
  const { referenceSolution, ...rest } = level;
  return rest;
}
async function fingerprint(level) {
  const bytes2 = new TextEncoder().encode(canonical(levelContent(level)));
  const digest = await crypto.subtle.digest("SHA-256", bytes2);
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function context(level) {
  assertLevel(level);
  return { rules: rulesForLevel(level), total: level.board.cells.filter((c) => c >= 0).length, initial: cloneState({ a: level.board.cells, q: initialQueue(level), ss: [], bondsActivated: 0, bondTrySignature: "" }) };
}
function legalOperations(rules, state) {
  if (rules.outcome(state, 5) !== "play") return [];
  const groups = /* @__PURE__ */ new Map();
  for (let column = 0; column < 4; column++) {
    const cols = rules.topPairColumns(state, column, 5);
    if (!cols) continue;
    const key = cols.map((c) => state.q[c][0].id).sort((a, b) => a - b).join("+");
    if (!groups.has(key)) groups.set(key, { key, columns: cols.slice().sort((a, b) => a - b), ids: cols.map((c) => state.q[c][0].id).sort((a, b) => a - b), initiators: [], requiredSlots: cols.length, bound: cols.length === 2 });
    groups.get(key).initiators.push(column);
  }
  return [...groups.values()];
}
function transition(ctx, state, column) {
  const cols = ctx.rules.topPairColumns(state, column, 5);
  if (!cols || ctx.rules.outcome(state, 5) !== "play") throw Error("\u975E\u6CD5\u56DE\u653E\u9009\u53D6");
  const selected = cols.map((c) => ({ ...state.q[c][0], column: c, color: state.q[c][0].c, capacity: state.q[c][0].n }));
  const replay = ctx.rules.validateSolution(cloneState(state), [column], { total: ctx.total, capacity: 5 });
  if (!["win", "incomplete"].includes(replay.reason)) throw Error("\u5171\u4EAB\u5F15\u64CE\u62D2\u7EDD\u56DE\u653E: " + replay.reason);
  return { state: replay.state, selected, events: replay.events.map((e) => ({ ids: e.ids })), probeVisits: replay.probeVisits, removed: remaining(state) - remaining(replay.state), status: ctx.rules.outcome(replay.state, 5) };
}
function replayPath(level, path) {
  const ctx = context(level);
  if (!Array.isArray(path) || !path.every((c) => Number.isInteger(c) && c >= 0 && c < 4)) throw Error("\u901A\u5173\u8DEF\u5F84\u5FC5\u987B\u662F0\u52303\u7684\u5217\u5E8F\u5217");
  const proof = ctx.rules.validateSolution(ctx.initial, path, { total: ctx.total, capacity: 5 });
  if (!proof.valid) throw Error("\u901A\u5173\u8BC1\u660E\u65E0\u6548: " + proof.reason);
  let state = ctx.initial;
  const frame = (step, extra = {}) => ({ step, state: cloneState(state), remainingPixels: remaining(state), visibleQueue: state.q.map((q) => q.slice(0, 3).map((b) => ({ ...b }))), status: ctx.rules.outcome(state, 5), ...extra });
  const frames = [frame(0, { selected: [], removed: 0, events: [], pressure: { before: 0, after: 0, required: 0, freeBefore: 5, freeAfter: 5, legalChoices: legalOperations(ctx.rules, state).length, allocationOccupancy: 0, instantaneousPeak: null } })];
  let probeVisits = 0;
  for (let i = 0; i < path.length; i++) {
    const before = state, choices = legalOperations(ctx.rules, before), next = transition(ctx, before, path[i]);
    state = next.state;
    probeVisits += next.probeVisits;
    frames.push(frame(i + 1, { column: path[i], selected: next.selected, removed: next.removed, events: next.events, pressure: { before: before.ss.length, after: state.ss.length, required: next.selected.length, freeBefore: 5 - before.ss.length, freeAfter: 5 - state.ss.length, legalChoices: choices.length, allocationOccupancy: before.ss.length + next.selected.length, instantaneousPeak: null } }));
  }
  if (canonical(state) !== canonical(proof.state)) throw Error("\u9010\u6B65\u56DE\u653E\u4E0E\u6574\u6761\u8BC1\u660E\u4E0D\u4E00\u81F4");
  return { path: path.slice(), frames, probeVisits: probeVisits + proof.probeVisits };
}

// samples/v1310/validation/offline.mjs
var root = dirname(fileURLToPath(import.meta.url));
var bytes = (f) => {
  const p = resolve(root, f), s = relative(root, p);
  assert(!s.startsWith("..") && !isAbsolute(s));
  return readFileSync(p);
};
var json = (f) => JSON.parse(bytes(f));
var sha = (b) => createHash("sha256").update(b).digest("hex");
if (existsSync(resolve(root, "SHA256SUMS.txt"))) {
  const rows = String(bytes("SHA256SUMS.txt")).trim().split(/\r?\n/);
  for (const line of rows) assert.equal(sha(bytes(line.slice(66))), line.slice(0, 64), line);
  console.log("Archive file digests verified", rows.length);
}
var report = json("validation/comparison.json");
var signals = json("paths/signals.json");
assert.deepEqual(report.levels.map((x) => x.order).sort(), [132, 135, 144, 145, 159, 163, 164]);
var frozen = existsSync(resolve(root, "candidate-175/reports/candidate-175.json")) ? json("candidate-175/reports/candidate-175.json").levels : null;
var steps = 0;
var paired = 0;
var decisions = 0;
for (const row of report.levels) {
  const id = row.id;
  const a = json("original/data/" + id + ".json"), b = json("proposal/data/" + id + ".json"), swaps = structuredClone(a);
  if (frozen) {
    const original = frozen[row.order - 1];
    assert.equal(original.fingerprint, row.original.fingerprint);
    assert.equal(original.data.sha256, row.original.fileSha256);
    assert.equal(original.V2, row.original.V2);
  }
  for (const [col, one, two] of row.changes) {
    const lane = swaps.queue[col - 1], x = lane[one - 1], y = lane[two - 1];
    assert(!x.bond && !x.pendingBond && !y.bond && !y.pendingBond);
    lane[one - 1] = y;
    lane[two - 1] = x;
  }
  assert.deepEqual(swaps, b);
  assert.equal(row.original.label, row.proposal.label);
  const logs = [];
  for (const [side, l] of [["original", a], ["proposal", b]]) {
    const score = row[side], proof = json(side + "/data/" + id + ".proof.json");
    assert.equal(score.fileSha256, sha(bytes(side + "/data/" + id + ".json")));
    assert.equal(await fingerprint(l), score.fingerprint);
    assert.equal(proof.fingerprint, score.fingerprint);
    assert(proof.capacity === 5 && !proof.usesTools && !proof.ad && !proof.rescue);
    const { frames } = replayPath(l, proof.path);
    assert.equal(frames.at(-1).status, "win");
    assert.equal(frames.at(-1).remainingPixels, 0);
    assert(frames.every((f) => f.pressure.allocationOccupancy <= 5));
    assert.equal(proof.path.length, score.steps);
    steps += score.steps;
    const z = json("paths/" + side + "/" + id + ".json"), s = signals.find((x) => x.id === id)[side];
    assert.deepEqual(s.summary, z.summary);
    assert.equal(z.summary.unknown + z.summary.twoUnknown, 0);
    assert.equal(z.turns.length, proof.path.length);
    for (const t of z.turns) {
      assert.equal(t.column, proof.path[t.step - 1] + 1);
      assert.equal(t.unknown, 0);
      decisions++;
    }
    if (id === "N34") {
      const c = context(l), two = transition(c, transition(c, c.initial, 3).state, 3);
      assert.equal(two.status, "play");
      if (side === "original") assert.equal(c.rules.solveLevel(two.state, { capacity: 5, total: c.total, budget: 5e4 }).status, "unsolved");
      else {
        assert.deepEqual(s.rightTwice.cols.slice(0, 2), [4, 4]);
        assert.equal(replayPath(l, s.rightTwice.cols.map((k) => k - 1)).frames.at(-1).status, "win");
      }
    }
    assert.equal(score.groups.length, 2);
    assert.notEqual(score.groups[0].seed, score.groups[1].seed);
    logs.push(score.groups.map((g) => {
      const buf = bytes(side + "/analysis/new/" + id + "-" + g.group + ".json.gz");
      assert.equal(sha(buf), g.traceSha256);
      const raw = JSON.parse(gunzipSync(buf));
      assert.equal(raw.fingerprint, score.fingerprint);
      assert.equal(raw.seed, g.seed);
      assert.deepEqual(raw.strategies, row.byStrategy.map((x) => x.strategy));
      return raw.traces;
    }));
  }
  const seen = /* @__PURE__ */ new Set();
  for (let k = 0; k < 4; k++) {
    let left = 0, right = 0;
    for (let g = 0; g < 2; g++) {
      const first = logs[0][g][k], second = logs[1][g][k];
      assert.equal(first.length, 1e3);
      assert.equal(second.length, 1e3);
      for (const [j, t] of first.entries()) {
        assert.equal(t.seed, second[j].seed);
        assert(!seen.has(t.seed));
        seen.add(t.seed);
        left += Number(t.failure === "none");
        right += Number(second[j].failure === "none");
        paired++;
      }
    }
    assert.equal(left, row.original.wins[k]);
    assert.equal(right, row.proposal.wins[k]);
  }
  console.log(row.order, id, "OK", row.original.V2, "->", row.proposal.V2);
}
assert.equal(steps, 896);
assert.equal(decisions, steps);
assert.equal(paired, 56e3);
console.log({ fiveSlotProofs: 14, steps, decisions, paired, simulatedRunsInLogs: paired * 2, opening44: "unsolved -> win" });
