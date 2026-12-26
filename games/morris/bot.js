// Nine Men's Morris computer player: negamax alpha-beta over whole turns (a move plus the removal it earns),
// iterative deepening with a node and time budget. Evaluation: pieces, mills, open mills, blocked pieces, mobility.
import { ADJ, MILLS, removable, closesMill, canFly, stepMoves, onBoard } from './rules.js';

export const DEPTH = { easy: 1, normal: 4 };
const WIN = 100000;
const BUDGET = { nodes: 60000, ms: 300 };

// Whole-turn moves for `seat`: { from (-1 when placing), to, rm (-1 when no removal) }.
function turns(b, hand, seat, fly) {
  const out = [];
  const opp = 2 - seat;
  const oppOn = b.reduce((a, v) => a + (v === opp ? 1 : 0), 0);
  for (const m of stepMoves(b, hand, seat, fly)) {
    const from = m.from ?? -1;
    if (oppOn && closesMill(b, seat, m.from, m.to)) {
      for (const r of removable(b, 1 - seat)) out.push({ from, to: m.to, rm: r });
    } else out.push({ from, to: m.to, rm: -1 });
  }
  // Mills first.
  out.sort((x, y) => (y.rm >= 0) - (x.rm >= 0));
  return out;
}

function make(b, hand, seat, m) {
  if (m.from >= 0) b[m.from] = 0; else hand[seat]--;
  b[m.to] = seat + 1;
  if (m.rm >= 0) b[m.rm] = 0;
}
function unmake(b, hand, seat, m) {
  if (m.rm >= 0) b[m.rm] = 2 - seat;
  b[m.to] = 0;
  if (m.from >= 0) b[m.from] = seat + 1; else hand[seat]++;
}

function sideStats(b, hand, seat, fly) {
  const v = seat + 1;
  let count = 0, blocked = 0, mobility = 0;
  for (let p = 0; p < 24; p++) {
    if (b[p] !== v) continue;
    count++;
    let free = 0;
    for (const q of ADJ[p]) if (!b[q]) free++;
    if (!free) blocked++;
    mobility += free;
  }
  let mills = 0, open = 0;
  for (const m of MILLS) {
    let mine = 0, empty = 0;
    for (const q of m) { if (b[q] === v) mine++; else if (!b[q]) empty++; }
    if (mine === 3) mills++;
    else if (mine === 2 && empty === 1) open++;
  }
  const placing = hand[seat] > 0;
  const flying = canFly(b, hand, seat, fly);
  return { total: count + hand[seat], count, blocked: placing || flying ? 0 : blocked, mobility: placing || flying ? 0 : mobility, mills, open };
}

// Score from `seat`'s point of view (seat is to move).
function evaluate(b, hand, seat, fly) {
  const a = sideStats(b, hand, seat, fly), o = sideStats(b, hand, 1 - seat, fly);
  return (a.total - o.total) * 100 + (a.mills - o.mills) * 10 + (a.open - o.open) * 14
    - (a.blocked - o.blocked) * 8 + (a.mobility - o.mobility) * 2 + (a.open > 0 ? 6 : 0);
}

class Stop extends Error {}

function negamax(ctx, b, hand, seat, depth, alpha, beta, ply) {
  if (++ctx.nodes > ctx.maxNodes || (ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) throw new Stop();
  if (onBoard(b, seat) + hand[seat] < 3) return -WIN + ply;
  const moves = turns(b, hand, seat, ctx.fly);
  if (!moves.length) return -WIN + ply;
  if (depth === 0) return evaluate(b, hand, seat, ctx.fly);
  let best = -Infinity;
  for (const m of moves) {
    make(b, hand, seat, m);
    const v = -negamax(ctx, b, hand, 1 - seat, depth - 1, -beta, -alpha, ply + 1);
    unmake(b, hand, seat, m);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}

// Best whole turn for `seat` with iterative deepening; returns { move, value }.
function searchRoot(board, hd, seat, fly, maxDepth, rnd, noise, budget = BUDGET) {
  const b = board.slice(), hand = hd.slice(); // an aborted search leaves its copy half-made
  const ctx = { nodes: 0, maxNodes: budget.nodes, deadline: Date.now() + budget.ms, fly };
  let moves = turns(b, hand, seat, fly);
  let best = { move: moves[0], value: -Infinity };
  for (let depth = 1; depth <= maxDepth; depth++) {
    try {
      const scored = [];
      let alpha = -Infinity;
      for (const m of moves) {
        make(b, hand, seat, m);
        let v;
        try { v = -negamax(ctx, b, hand, 1 - seat, depth - 1, -Infinity, -alpha + noise, 1); }
        finally { unmake(b, hand, seat, m); }
        v += rnd() * noise;
        scored.push({ m, v });
        if (v > alpha) alpha = v;
      }
      scored.sort((x, y) => y.v - x.v);
      moves = scored.map((x) => x.m);
      best = { move: scored[0].m, value: scored[0].v };
      if (Math.abs(best.value) > WIN / 2) break; // forced win or loss found
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      break;
    }
  }
  return best;
}

export function chooseAction(state, seat, level = 'normal', rnd = Math.random, budget) {
  try {
    if (!state || state.phase !== 'play' || state.turn !== seat) return null;
    const fly = !!state.opts?.fly;
    const b = state.board.slice();
    const hand = state.hand.slice();
    const easy = level === 'easy';
    const depth = DEPTH[level] ?? DEPTH.normal;
    if (state.removing) {
      const opts = removable(b, 1 - seat);
      if (easy && rnd() < 0.4) return { type: 'remove', at: opts[Math.floor(rnd() * opts.length)] };
      // Pick the removal whose resulting position searches best for us.
      let best = opts[0], bestV = -Infinity;
      const per = budget ? budget : { nodes: Math.floor(BUDGET.nodes / opts.length), ms: Math.floor(BUDGET.ms / opts.length) };
      for (const at of opts) {
        b[at] = 0;
        const reply = searchRoot(b, hand, 1 - seat, fly, Math.max(1, depth - 1), () => 0, 0, per);
        b[at] = 2 - seat;
        const v = (reply.move ? -reply.value : WIN) + rnd() * (easy ? 30 : 1);
        if (v > bestV) { bestV = v; best = at; }
      }
      return { type: 'remove', at: best };
    }
    let move;
    if (easy && rnd() < 0.25) {
      const all = turns(b, hand, seat, fly);
      move = all[Math.floor(rnd() * all.length)];
    } else move = searchRoot(b, hand, seat, fly, depth, rnd, easy ? 40 : 1, budget).move;
    if (!move) return null;
    return move.from < 0 ? { type: 'place', to: move.to } : { type: 'move', from: move.from, to: move.to };
  } catch {
    return fallback(state, seat);
  }
}

function fallback(state, seat) {
  if (state.removing) return { type: 'remove', at: removable(state.board, 1 - seat)[0] };
  const m = stepMoves(state.board, state.hand, seat, !!state.opts?.fly)[0];
  if (!m) return null;
  return m.from === null ? { type: 'place', to: m.to } : { type: 'move', from: m.from, to: m.to };
}

