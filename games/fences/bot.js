// Fences computer player.
//
// Normal: alpha-beta search (paranoid with 3-4 players: every opponent is assumed to play against the bot) over pawn
// moves plus a pruned set of walls: only walls that cut across an opponent's current shortest path and actually make
// it longer. The evaluation is the race: (closest opponent's steps - own steps), with a little credit for walls in hand
// and for having the move. Iterative deepening to 3 plies within a time cap (400 ms).
// Easy: walks its shortest path, now and then drops a wall across the leader's path or makes a random step.
import { wallGrid, canStep, distMap, distTo, wallFits, pawnTargets, atGoal, legalActions } from './rules.js';

const BUDGET_MS = 400;
// Deeper paranoid search over-rates the opponents' walls and makes the bot dither; three plies (move, reply, move)
// plays clearly better in practice.
const MAX_DEPTH = 3;
const WIN = 1e6;
class Stop extends Error {}

function makeCtx(s, root, budget) {
  return {
    n: s.n, players: s.players, root,
    g: wallGrid(s),
    pawns: s.pawns.map((p) => (p ? { r: p.r, c: p.c } : null)),
    goals: s.goals,
    wallsLeft: s.wallsLeft.slice(),
    deadline: Date.now() + budget, nodes: 0,
  };
}

const activeSeats = (ctx) => ctx.pawns.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
const nextSeat = (ctx, seat) => {
  for (let k = 1; k <= ctx.players; k++) { const i = (seat + k) % ctx.players; if (ctx.pawns[i]) return i; }
  return seat;
};
function dists(ctx) {
  return ctx.pawns.map((p, i) => (p ? distTo(ctx.g, p.r, p.c, ctx.goals[i]) : Infinity));
}

// Score from the root's point of view; `toMove` gets half a step of credit for having the move.
function evaluate(ctx, ds, toMove) {
  const me = ctx.root;
  let opp = Infinity, oppWalls = 0;
  for (let i = 0; i < ctx.players; i++) {
    if (i === me || !ctx.pawns[i]) continue;
    const d = ds[i] - (i === toMove ? 0.5 : 0);
    if (d < opp) opp = d;
    if (ctx.wallsLeft[i] > oppWalls) oppWalls = ctx.wallsLeft[i];
  }
  if (opp === Infinity) return WIN / 2;
  const mine = ds[me] - (me === toMove ? 0.5 : 0);
  return (opp - mine) * 10 + (ctx.wallsLeft[me] - oppWalls) * 1.5;
}

// One shortest path for `seat`, as a list of [r, c] (its own square first).
function shortestPath(ctx, seat) {
  const p = ctx.pawns[seat];
  const d = distMap(ctx.g, ctx.goals[seat]);
  const n = ctx.n;
  const path = [[p.r, p.c]];
  let r = p.r, c = p.c;
  while (d[r * n + c] > 0) {
    let moved = false;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      if (!canStep(ctx.g, r, c, dr, dc)) continue;
      if (d[(r + dr) * n + c + dc] === d[r * n + c] - 1) { r += dr; c += dc; path.push([r, c]); moved = true; break; }
    }
    if (!moved) break;
  }
  return path;
}

// Walls that cross a step of the path (two possible positions per step).
function wallsAcross(ctx, path, into) {
  const m = ctx.n - 1;
  for (let k = 1; k < path.length; k++) {
    const [r1, c1] = path[k - 1], [r2, c2] = path[k];
    if (r1 !== r2) {
      const r = Math.min(r1, r2);
      for (const c of [c1 - 1, c1]) if (c >= 0 && c < m) into.add(`h,${r},${c}`);
    } else {
      const c = Math.min(c1, c2);
      for (const r of [r1 - 1, r1]) if (r >= 0 && r < m) into.add(`v,${r},${c}`);
    }
  }
}

function placeWall(ctx, o, r, c) { ctx.g[o][r * (ctx.n - 1) + c] = 1; }
function removeWall(ctx, o, r, c) { ctx.g[o][r * (ctx.n - 1) + c] = 0; }

// Candidate moves for `seat`: every pawn move, then up to `width` useful walls, best first.
// Each move: { kind: 'move', r, c } or { kind: 'wall', o, r, c }, with a quick score `q` from the mover's side.
function genMoves(ctx, seat, width) {
  const sign = seat === ctx.root ? 1 : -1;
  const next = nextSeat(ctx, seat);
  const out = [];
  const myGoal = ctx.goals[seat];
  for (const t of pawnTargets(ctx.g, ctx.pawns, seat)) {
    const d = distTo(ctx.g, t.r, t.c, myGoal);
    out.push({ kind: 'move', r: t.r, c: t.c, q: -d * 10, d });
  }
  out.sort((a, b) => a.d - b.d);
  if (!ctx.wallsLeft[seat] || width <= 0) return out;

  const base = dists(ctx);
  // Targets: the root aims at its opponents (the closest ones first); an opponent (paranoid) aims at the root.
  let targets;
  if (seat === ctx.root) {
    const opp = activeSeats(ctx).filter((i) => i !== seat);
    const best = Math.min(...opp.map((i) => base[i]));
    targets = opp.filter((i) => base[i] <= best + 1);
  } else targets = [ctx.root];
  const keys = new Set();
  for (const t of targets) wallsAcross(ctx, shortestPath(ctx, t), keys);
  const baseEval = evaluate(ctx, base, next);
  const walls = [];
  for (const key of keys) {
    const [o, rs, cs] = key.split(',');
    const r = +rs, c = +cs;
    if (!wallFits(ctx.g, o, r, c)) continue;
    placeWall(ctx, o, r, c);
    const ds = dists(ctx);
    removeWall(ctx, o, r, c);
    if (ds.some((d, i) => ctx.pawns[i] && d === Infinity)) continue; // would seal someone in: illegal
    if (!targets.some((t) => ds[t] > base[t])) continue; // doesn't slow anyone down
    ctx.wallsLeft[seat]--;
    const q = sign * (evaluate(ctx, ds, next) - baseEval);
    ctx.wallsLeft[seat]++;
    walls.push({ kind: 'wall', o, r, c, q });
  }
  walls.sort((a, b) => b.q - a.q);
  out.push(...walls.slice(0, width));
  return out;
}

function apply(ctx, seat, m) {
  if (m.kind === 'move') {
    const from = ctx.pawns[seat];
    ctx.pawns[seat] = { r: m.r, c: m.c };
    return from;
  }
  placeWall(ctx, m.o, m.r, m.c);
  ctx.wallsLeft[seat]--;
  return null;
}
function undo(ctx, seat, m, from) {
  if (m.kind === 'move') ctx.pawns[seat] = from;
  else { removeWall(ctx, m.o, m.r, m.c); ctx.wallsLeft[seat]++; }
}

function search(ctx, seat, depth, alpha, beta, ply) {
  if ((++ctx.nodes & 63) === 0 && Date.now() > ctx.deadline) throw new Stop();
  if (depth <= 0) return evaluate(ctx, dists(ctx), seat);
  const moves = genMoves(ctx, seat, depth >= 2 ? 6 : 4);
  const next = nextSeat(ctx, seat);
  const maxing = seat === ctx.root;
  if (!moves.length) return search(ctx, next, depth - 1, alpha, beta, ply + 1);
  let best = maxing ? -Infinity : Infinity;
  for (const m of moves) {
    const from = apply(ctx, seat, m);
    let val;
    try {
      if (m.kind === 'move' && atGoal(ctx.goals[seat], ctx.n, m.r, m.c)) val = maxing ? WIN - ply : -(WIN - ply);
      else val = search(ctx, next, depth - 1, alpha, beta, ply + 1);
    } finally { undo(ctx, seat, m, from); }
    if (maxing) { if (val > best) best = val; if (val > alpha) alpha = val; }
    else { if (val < best) best = val; if (val < beta) beta = val; }
    if (alpha >= beta) break;
  }
  return best;
}

const toAction = (m) => (m.kind === 'move' ? { type: 'move', r: m.r, c: m.c } : { type: 'wall', o: m.o, r: m.r, c: m.c });

function easyMove(s, seat, rnd, wallRate = 0.2, randomRate = 0.1) {
  const g = wallGrid(s);
  const targets = pawnTargets(g, s.pawns, seat);
  if (s.wallsLeft[seat] && rnd() < wallRate) {
    const ctx = makeCtx(s, seat, 1000);
    const ws = genMoves(ctx, seat, 20).filter((m) => m.kind === 'wall');
    if (ws.length) return toAction(ws[Math.floor(rnd() * ws.length)]);
  }
  if (!targets.length) return null;
  if (rnd() < randomRate) { const t = targets[Math.floor(rnd() * targets.length)]; return { type: 'move', r: t.r, c: t.c }; }
  const d = distMap(g, s.goals[seat]);
  const val = (t) => { const x = d[t.r * s.n + t.c]; return x < 0 ? 999 : x; };
  const best = Math.min(...targets.map(val));
  const pool = targets.filter((t) => val(t) === best);
  const t = pool[Math.floor(rnd() * pool.length)];
  return { type: 'move', r: t.r, c: t.c };
}

function normalMove(s, seat, rnd, budget) {
  const ctx = makeCtx(s, seat, budget);
  const moves = genMoves(ctx, seat, 10);
  if (!moves.length) return null;
  // A winning step ends it at once.
  const win = moves.find((m) => m.kind === 'move' && atGoal(ctx.goals[seat], ctx.n, m.r, m.c));
  if (win) return toAction(win);
  // Order: pawn steps by remaining distance, then walls by quick score; equal ones in random order. Earlier wins ties,
  // so a step along the shortest path is preferred over an equally good wall.
  for (const m of moves) m.tb = rnd();
  moves.sort((a, b) => (a.kind === 'move' ? 0 : 1) - (b.kind === 'move' ? 0 : 1)
    || (a.kind === 'move' ? a.d - b.d : b.q - a.q) || a.tb - b.tb);
  moves.forEach((m, i) => { m.idx = i; });
  let order = moves;
  let best = moves[0];
  const next = nextSeat(ctx, seat);
  for (let depth = 1; depth <= MAX_DEPTH; depth++) {
    try {
      const scored = [];
      // Full window for every root move, so values compare exactly and ties really are ties.
      for (const m of order) {
        const from = apply(ctx, seat, m);
        let val;
        try { val = search(ctx, next, depth - 1, -Infinity, Infinity, 1); } finally { undo(ctx, seat, m, from); }
        scored.push({ m, val: Math.round(val * 1000) / 1000 });
      }
      scored.sort((a, b) => b.val - a.val || a.m.idx - b.m.idx);
      // Every move loses against best play: keep the previous depth's choice (likely the longest fight).
      if (scored[0].val < -WIN / 2) break;
      order = scored.map((x) => x.m);
      best = order[0];
      if (scored[0].val > WIN / 2) break;
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      break;
    }
  }
  return toAction(best);
}

// level: 'easy', 'normal', or 'auto' (turn timer: one step along the shortest path).
// Pick an action for `seat` from the view (everything is public). Always legal; null if it isn't this seat's turn.
export function chooseAction(state, seat, level = 'normal', rnd = Math.random, budget = BUDGET_MS) {
  if (!state || state.phase !== 'play' || state.turn !== seat) return null;
  try {
    const a = level === 'auto' ? easyMove(state, seat, rnd, 0, 0)
      : level === 'easy' ? easyMove(state, seat, rnd) : normalMove(state, seat, rnd, budget);
    if (a) return a;
  } catch { /* fall through to any legal action */ }
  const all = legalActions(state, seat);
  return all.length ? all[0] : null;
}
