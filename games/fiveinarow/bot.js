// Five in a Row computer player.
//
// Each empty point near the stones gets a threat score for both colours (five, open four, four, open three, ...), and
// the combined attack + defence score orders the candidates. Normal plays a win, blocks a five, takes an open four,
// then runs a short negamax alpha-beta over the best few candidates, with a five-window evaluation at the leaves and a
// time limit. Easy plays the 1-ply heuristic with randomness and sometimes misses a block.
import { DIRS } from './rules.js';

const FIVE = 10_000_000, OPEN4 = 500_000, FOUR = 20_000, OPEN3 = 15_000, CLOSED3 = 1_500, OPEN2 = 1_000, CLOSED2 = 150, ONE = 20;
const WIN = 1e9;
const WINDOW = [0, 1, 8, 60, 600, 0];
const BUDGET_MS = 200;

// Shape of the line through empty point i if colour v were played there, along (dr, dc).
function lineShape(b, n, i, dr, dc, v, exact) {
  const r = Math.floor(i / n), c = i % n;
  let total = 1, open = 0, gap = 0;
  for (const s of [1, -1]) {
    let y = r + dr * s, x = c + dc * s;
    while (y >= 0 && x >= 0 && y < n && x < n && b[y * n + x] === v) { total++; y += dr * s; x += dc * s; }
    if (y >= 0 && x >= 0 && y < n && x < n && b[y * n + x] === 0) {
      open++;
      // Stones just beyond a one-point gap (X X _ X): a broken shape.
      let g = 0, yy = y + dr * s, xx = x + dc * s;
      while (yy >= 0 && xx >= 0 && yy < n && xx < n && b[yy * n + xx] === v && g < 4) { g++; yy += dr * s; xx += dc * s; }
      gap = Math.max(gap, g);
    }
  }
  if (total >= 5) return exact && total > 5 ? 0 : FIVE;
  if (total === 4) return open === 2 ? OPEN4 : open === 1 ? FOUR : 0;
  if (gap && total + gap >= 4) return FOUR; // broken four: one point from five
  if (total === 3) return open === 2 ? OPEN3 : open === 1 ? CLOSED3 : 0;
  if (gap && total + gap === 3) return open === 2 ? OPEN3 * 0.8 : CLOSED3;
  if (total === 2) return open === 2 ? OPEN2 : open === 1 ? CLOSED2 : 0;
  if (gap) return open === 2 ? OPEN2 * 0.6 : CLOSED2;
  return open === 2 ? ONE : open ? ONE / 4 : 0;
}

// Threat score at empty point i for colour v, with a bonus for double threats.
export function pointScore(b, n, i, v, exact) {
  let sum = 0, fours = 0, threes = 0;
  for (const [dr, dc] of DIRS) {
    const sh = lineShape(b, n, i, dr, dc, v, exact);
    sum += sh;
    if (sh === FOUR || sh === OPEN4) fours++;
    else if (sh >= OPEN3 * 0.8 && sh <= OPEN3) threes++;
  }
  if (fours >= 2 || (fours && threes)) sum += 400_000;
  else if (threes >= 2) sum += 100_000;
  return sum;
}

// Empty points within two of a stone (or the centre on an empty board).
function nearby(b, n) {
  const out = [];
  let any = false;
  for (let i = 0; i < b.length; i++) {
    if (b[i]) { any = true; continue; }
    const r = Math.floor(i / n), c = i % n;
    let near = false;
    for (let y = Math.max(0, r - 2); y <= Math.min(n - 1, r + 2) && !near; y++) {
      for (let x = Math.max(0, c - 2); x <= Math.min(n - 1, c + 2); x++) if (b[y * n + x]) { near = true; break; }
    }
    if (near) out.push(i);
  }
  if (!any) out.push(Math.floor(n / 2) * n + Math.floor(n / 2));
  return out;
}

// Candidates for `v` to play, best first: { i, att, def, score }.
function candidates(b, n, v, exact) {
  const o = 3 - v;
  const mid = (n - 1) / 2;
  return nearby(b, n).map((i) => {
    const att = pointScore(b, n, i, v, exact), def = pointScore(b, n, i, o, exact);
    const r = Math.floor(i / n), c = i % n;
    return { i, att, def, score: att + def * 0.9 - (Math.abs(r - mid) + Math.abs(c - mid)) };
  }).sort((a, b2) => b2.score - a.score);
}

// Five-cell windows, per board size; and which windows each point belongs to.
const WINDOWS = new Map();
function windowsFor(n) {
  if (WINDOWS.has(n)) return WINDOWS.get(n);
  const list = [], at = Array.from({ length: n * n }, () => []);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    for (const [dr, dc] of DIRS) {
      const er = r + dr * 4, ec = c + dc * 4;
      if (er < 0 || ec < 0 || er >= n || ec >= n) continue;
      const cells = [0, 1, 2, 3, 4].map((k) => (r + dr * k) * n + (c + dc * k));
      cells.forEach((p) => at[p].push(list.length));
      list.push(cells);
    }
  }
  const w = { list, at };
  WINDOWS.set(n, w);
  return w;
}

// Window value from Black's point of view.
function windowValue(b, cells) {
  let k1 = 0, k2 = 0;
  for (const p of cells) { if (b[p] === 1) k1++; else if (b[p] === 2) k2++; }
  return k2 === 0 ? WINDOW[k1] : k1 === 0 ? -WINDOW[k2] : 0;
}

class Stop extends Error {}

function makeCtx(b, n, exact, ms) {
  const w = windowsFor(n);
  let total = 0;
  for (const cells of w.list) total += windowValue(b, cells);
  return { b, n, exact, w, total, deadline: Date.now() + ms, nodes: 0 };
}
function play(ctx, i, v) {
  for (const k of ctx.w.at[i]) ctx.total -= windowValue(ctx.b, ctx.w.list[k]);
  ctx.b[i] = v;
  for (const k of ctx.w.at[i]) ctx.total += windowValue(ctx.b, ctx.w.list[k]);
}
function undo(ctx, i) {
  for (const k of ctx.w.at[i]) ctx.total -= windowValue(ctx.b, ctx.w.list[k]);
  const v = ctx.b[i];
  ctx.b[i] = 0;
  for (const k of ctx.w.at[i]) ctx.total += windowValue(ctx.b, ctx.w.list[k]);
  return v;
}

const WIDTH = 8;

// Negamax for colour v to move. Returns a score from v's point of view.
function negamax(ctx, v, depth, alpha, beta, ply) {
  if ((++ctx.nodes & 255) === 0 && Date.now() > ctx.deadline) throw new Stop();
  const cands = candidates(ctx.b, ctx.n, v, ctx.exact);
  if (!cands.length) return 0;
  if (cands[0].att >= FIVE || cands.some((x) => x.att >= FIVE)) return WIN - ply;
  const theirFives = cands.filter((x) => x.def >= FIVE);
  if (theirFives.length >= 2) return -WIN + ply + 1;
  if (depth <= 0) {
    // Side to move: an open four (or a double threat) of ours is decisive, otherwise the window balance.
    let maxAtt = 0, maxDef = 0;
    for (const x of cands) { if (x.att > maxAtt) maxAtt = x.att; if (x.def > maxDef) maxDef = x.def; }
    if (!theirFives.length) {
      if (maxAtt >= OPEN4) return WIN - ply - 2;
      if (maxAtt >= 400_000 && maxDef < FOUR) return WIN / 4; // four-three or double four, unanswered
    }
    const t = v === 1 ? ctx.total : -ctx.total;
    // The side to move gets to cash in part of its best threat; the opponent's best threat still hangs over it.
    return t + Math.min(maxAtt, 200_000) * 0.02 - Math.min(maxDef, 200_000) * 0.01;
  }
  const moves = theirFives.length ? theirFives : cands.slice(0, WIDTH);
  let best = -Infinity;
  for (const m of moves) {
    play(ctx, m.i, v);
    let val;
    try { val = -negamax(ctx, 3 - v, depth - 1, -beta, -alpha, ply + 1); } finally { undo(ctx, m.i); }
    if (val > best) best = val;
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
  }
  return best;
}

const toAction = (i, n) => ({ type: 'place', r: Math.floor(i / n), c: i % n });

export function chooseAction(state, seat, level = 'normal', rnd = Math.random, budgetMs = BUDGET_MS) {
  try {
    if (!state || state.phase !== 'play' || state.turn !== seat) return null;
    const n = state.size, exact = !!state.exact;
    const b = Int8Array.from(state.board);
    const v = seat + 1;
    const cands = candidates(b, n, v, exact);
    if (!cands.length) return fallback(state);
    const win = cands.find((x) => x.att >= FIVE);
    const blocks = cands.filter((x) => x.def >= FIVE);
    if (level === 'easy') {
      if (win && rnd() < 0.9) return toAction(win.i, n);
      if (blocks.length && rnd() < 0.7) return toAction(blocks[0].i, n);
      if (rnd() < 0.15) return toAction(cands[Math.floor(rnd() * Math.min(cands.length, 12))].i, n);
      // Mostly attack-minded: defence counts for less, and pick among the best few.
      const scored = cands.slice(0, 12).map((x) => ({ i: x.i, s: x.att + x.def * 0.5 }))
        .sort((a, b2) => b2.s - a.s).slice(0, 3);
      return toAction(scored[Math.floor(rnd() * rnd() * scored.length)].i, n);
    }
    if (win) return toAction(win.i, n);
    if (blocks.length) return toAction(blocks[0].i, n);
    const open4 = cands.find((x) => x.att >= OPEN4);
    if (open4) return toAction(open4.i, n);
    if (b.every((x) => !x)) return toAction(cands[0].i, n);

    // Iterative deepening negamax over the best candidates.
    const ctx = makeCtx(b, n, exact, budgetMs);
    let order = cands.slice(0, 10);
    let best = order[0].i;
    for (let depth = 1; depth <= 5; depth++) {
      try {
        const scored = [];
        let alpha = -Infinity;
        for (const m of order) {
          play(ctx, m.i, v);
          let val;
          try { val = -negamax(ctx, 3 - v, depth - 1, -Infinity, -alpha + 1, 1); } finally { undo(ctx, m.i); }
          val += rnd() * 0.5;
          scored.push({ ...m, val });
          if (val > alpha) alpha = val;
        }
        scored.sort((a, b2) => b2.val - a.val);
        order = scored;
        best = scored[0].i;
        if (scored[0].val > WIN / 2) break;
        // Every move loses: keep the heuristic's best block instead of a random one.
        if (scored[0].val < -WIN / 2) { best = cands[0].i; break; }
      } catch (e) {
        if (!(e instanceof Stop)) throw e;
        break;
      }
    }
    return toAction(best, n);
  } catch {
    return fallback(state);
  }
}

function fallback(state) {
  const i = state.board.findIndex((x) => !x);
  return i < 0 ? null : toAction(i, state.size);
}
