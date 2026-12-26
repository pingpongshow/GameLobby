// Chinese Chess computer player.
//
// Normal: negamax alpha-beta with iterative deepening under a time cap (about 400 ms), captures ordered by
// most-valuable-victim / least-valuable-attacker, two killer moves per ply, a check extension, and a quiescence search
// over captures. The evaluation is material plus piece-square tables (soldiers gain value once across the river,
// horses and cannons like the centre). A root move that would repeat a position for the third time is scored as a draw.
// Easy: a 1-ply search with quiescence, plenty of noise, and an occasional random move.
import { N, K, A, E, H, R, C, P, pseudoMoves, inCheck, sideOf, legalMoves, posKey } from './rules.js';

const VAL = [0, 0, 120, 120, 270, 600, 285, 30];
const MATE = 100000;
const BUDGET_MS = 400;

// Piece-square tables from Red's side (row 9 is Red's back rank); Black reads them mirrored top to bottom.
const PST = Array.from({ length: 8 }, () => new Int16Array(N));
for (let sq = 0; sq < N; sq++) {
  const r = (sq / 9) | 0, c = sq % 9, centre = 4 - Math.abs(c - 4);
  // Soldier: worth little at home, much more once across the river, most near the palace (but not on the last row).
  PST[P][sq] = r >= 5 ? (r === 5 ? 6 : 0) : r === 0 ? 12 : 30 + centre * 4 + (r <= 2 ? 16 : 0);
  // Horse: central and advanced is good; the edge is poor; the starting square is a little passive.
  PST[H][sq] = centre * 3 + (r <= 6 ? (9 - r) * 2 : 0) - (c === 0 || c === 8 ? 12 : 0) - (r === 9 ? 8 : 0);
  // Chariot: open lines and the opponent's half.
  PST[R][sq] = (r <= 4 ? 10 : 0) + (r === 9 && (c === 0 || c === 8) ? -6 : 0) + (c === 3 || c === 5 ? 4 : 0);
  // Cannon: the central file, and staying behind its own lines early on.
  PST[C][sq] = (c === 4 ? 10 : 0) + (r >= 7 ? 2 : 0) + (r === 0 ? -8 : 0);
  // General: stay at home in the middle of the palace.
  PST[K][sq] = (r === 9 ? 0 : -8) - (c === 4 ? 0 : 6);
  PST[A][sq] = r === 8 && c === 4 ? 6 : 0;
  PST[E][sq] = r === 7 && c === 4 ? 6 : 0;
}
const mirror = (sq) => (9 - ((sq / 9) | 0)) * 9 + (sq % 9);
// Score of piece v (signed) at sq, from Red's point of view.
function pieceScore(v, sq) {
  if (v > 0) return VAL[v] + PST[v][sq];
  return -(VAL[-v] + PST[-v][mirror(sq)]);
}

class Stop extends Error {}

function evaluate(b) {
  let s = 0;
  for (let sq = 0; sq < N; sq++) if (b[sq]) s += pieceScore(b[sq], sq);
  return s;
}

function makeCtx(board, ms, maxNodes = Infinity) {
  const b = Int8Array.from(board);
  return { b, score: evaluate(b), deadline: Date.now() + ms, nodes: 0, maxNodes, killers: [], noise: 0, rnd: Math.random };
}

function make(ctx, m) {
  const from = (m / 90) | 0, to = m % 90, b = ctx.b;
  const p = b[from], cap = b[to];
  ctx.score += pieceScore(p, to) - pieceScore(p, from);
  if (cap) ctx.score -= pieceScore(cap, to);
  b[to] = p; b[from] = 0;
  return cap;
}
function unmake(ctx, m, cap) {
  const from = (m / 90) | 0, to = m % 90, b = ctx.b;
  const p = b[to];
  ctx.score -= pieceScore(p, to) - pieceScore(p, from);
  if (cap) ctx.score += pieceScore(cap, to);
  b[from] = p; b[to] = cap;
}

function tick(ctx) {
  if ((++ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) throw new Stop();
  if (ctx.nodes > ctx.maxNodes) throw new Stop();
}

// Order: captures by MVV-LVA, then killers, then the rest.
function order(ctx, moves, ply) {
  const b = ctx.b, k = ctx.killers[ply] || [];
  const keyed = moves.map((m) => {
    const cap = b[m % 90];
    let key = 0;
    if (cap) key = 100000 + VAL[Math.abs(cap)] * 16 - VAL[Math.abs(b[(m / 90) | 0])] / 8;
    else if (m === k[0]) key = 50000;
    else if (m === k[1]) key = 40000;
    return [key, m];
  });
  keyed.sort((x, y) => y[0] - x[0]);
  return keyed.map((x) => x[1]);
}

function quiesce(ctx, side, alpha, beta, ply) {
  tick(ctx);
  const stand = side * ctx.score;
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  if (ply > 40) return stand;
  const moves = order(ctx, pseudoMoves(ctx.b, side, [], true), ply);
  for (const m of moves) {
    const cap = make(ctx, m);
    if (inCheck(ctx.b, side)) { unmake(ctx, m, cap); continue; }
    let v;
    try { v = -quiesce(ctx, -side, -beta, -alpha, ply + 1); } finally { unmake(ctx, m, cap); }
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

function negamax(ctx, side, depth, alpha, beta, ply) {
  tick(ctx);
  const checked = inCheck(ctx.b, side);
  if (checked && ply < 24) depth++; // check extension
  if (depth <= 0) return quiesce(ctx, side, alpha, beta, ply);
  const moves = order(ctx, pseudoMoves(ctx.b, side), ply);
  let best = -Infinity, legal = 0;
  for (const m of moves) {
    const cap = make(ctx, m);
    if (inCheck(ctx.b, side)) { unmake(ctx, m, cap); continue; }
    legal++;
    let v;
    try { v = -negamax(ctx, -side, depth - 1, -beta, -alpha, ply + 1); } finally { unmake(ctx, m, cap); }
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) {
      if (!cap) {
        const k = ctx.killers[ply] || (ctx.killers[ply] = [0, 0]);
        if (k[0] !== m) { k[1] = k[0]; k[0] = m; }
      }
      break;
    }
  }
  if (!legal) return -MATE + ply; // checkmate or stalemate: both lose
  return best;
}

// Search every root move to `depth`; returns the moves re-ordered best first with their values.
function searchRoot(ctx, side, rootMoves, depth, repeatSet, turnAfter) {
  let alpha = -Infinity;
  const scored = [];
  for (const m of rootMoves) {
    const cap = make(ctx, m);
    let v;
    try {
      if (!cap && repeatSet.size && repeatSet.has(posKey(ctx.b, turnAfter))) v = 0; // a third repetition draws
      else v = -negamax(ctx, -side, depth - 1, -Infinity, -alpha + 1, 1);
    } finally { unmake(ctx, m, cap); }
    if (ctx.noise) v += (ctx.rnd() - 0.5) * ctx.noise;
    scored.push({ m, v });
    if (v > alpha) alpha = v;
  }
  return scored.sort((x, y) => y.v - x.v);
}

const toAction = (m) => ({ type: 'move', from: (m / 90) | 0, to: m % 90 });

export function chooseAction(state, seat, level = 'normal', rnd = Math.random, budgetMs = BUDGET_MS) {
  try {
    if (!state || state.phase !== 'play' || state.turn !== seat) return null;
    const side = sideOf(seat);
    const legal = legalMoves(state.board, side).map(([f, t]) => f * 90 + t);
    if (!legal.length) return null;
    if (legal.length === 1) return toAction(legal[0]);
    const repeatSet = new Set(state.repeats || []);
    const turnAfter = 1 - seat;

    if (level === 'easy') {
      if (rnd() < 0.1) return toAction(legal[Math.floor(rnd() * legal.length)]);
      const ctx = makeCtx(state.board, Math.min(budgetMs, 150));
      ctx.noise = 80;
      ctx.rnd = rnd;
      try {
        return toAction(searchRoot(ctx, side, legal, 1, repeatSet, turnAfter)[0].m);
      } catch (e) {
        if (!(e instanceof Stop)) throw e;
        return toAction(legal[Math.floor(rnd() * legal.length)]);
      }
    }

    const ctx = makeCtx(state.board, budgetMs);
    ctx.rnd = rnd;
    let rootMoves = order(ctx, legal, 0);
    let best = rootMoves[0];
    for (let depth = 1; depth <= 20; depth++) {
      try {
        const scored = searchRoot(ctx, side, rootMoves, depth, repeatSet, turnAfter);
        // Tiny jitter among equal moves keeps games varied.
        const top = scored[0].v;
        const ties = scored.filter((x) => x.v === top);
        best = ties[Math.floor(rnd() * ties.length)].m;
        rootMoves = [best, ...scored.map((x) => x.m).filter((m) => m !== best)];
        if (Math.abs(top) > MATE / 2) break; // a forced mate (for or against) is found
      } catch (e) {
        if (!(e instanceof Stop)) throw e;
        break;
      }
    }
    return toAction(best);
  } catch {
    return fallback(state, seat);
  }
}

function fallback(state, seat) {
  try {
    const m = legalMoves(state.board, sideOf(seat));
    return m.length ? { type: 'move', from: m[0][0], to: m[0][1] } : null;
  } catch {
    return null;
  }
}
