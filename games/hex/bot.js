// Hex computer player.
//
// Normal: Monte Carlo tree search with RAVE (all-moves-as-first) statistics, run for about 400 ms. Each playout fills
// the board at random, except that a player whose bridge (two stones, or a stone and its edge, sharing two empty
// cells) is intruded on answers by taking the other cell. A full Hex board always has exactly one winner, which makes
// playouts cheap. Before searching it takes a winning cell or blocks the opponent's single winning cell. It swaps
// a first stone that is two or more rows from every edge, and opens near an edge when the swap rule is on.
// Easy: a one-ply look at shortest-path distances (how many more stones each side needs), with lots of randomness.
import { neighbours, winningPath } from './rules.js';

const BUDGET_MS = 400;
const RAVE_K = 600;

// Bridge patterns per size: for cell x, a list of [a, b, y]: if the opponent takes x while a and b are ours and y is
// empty, take y. b < 0 stands for an edge: -1 Red's (top/bottom), -2 Blue's (left/right).
const PATTERNS = new Map();
function patterns(n) {
  if (PATTERNS.has(n)) return PATTERNS.get(n);
  const nb = neighbours(n);
  const pats = Array.from({ length: n * n }, () => []);
  const sets = nb.map((l) => new Set(l));
  for (let a = 0; a < n * n; a++) {
    // Cell-to-cell bridges: two common neighbours, not adjacent.
    const seen = new Set();
    for (const x of nb[a]) for (const b of nb[x]) {
      if (b <= a || sets[a].has(b) || seen.has(b)) continue;
      seen.add(b);
      const common = nb[a].filter((q) => sets[b].has(q));
      if (common.length === 2) {
        const [x1, y1] = common;
        pats[x1].push([a, b, y1]);
        pats[y1].push([a, b, x1]);
      }
    }
    // Edge templates: a stone one row (column) away from its edge, with two empty cells on the edge.
    const r = Math.floor(a / n), c = a % n;
    for (const [edgeRow, step] of [[1, -1], [n - 2, 1]]) {
      if (r === edgeRow && c + (step < 0 ? 1 : -1) >= 0 && c + (step < 0 ? 1 : -1) < n) {
        const e1 = (r + step) * n + c, e2 = (r + step) * n + c + (step < 0 ? 1 : -1);
        pats[e1].push([a, -1, e2]);
        pats[e2].push([a, -1, e1]);
      }
      if (c === edgeRow && r + (step < 0 ? 1 : -1) >= 0 && r + (step < 0 ? 1 : -1) < n) {
        const e1 = r * n + c + step, e2 = (r + (step < 0 ? 1 : -1)) * n + c + step;
        pats[e1].push([a, -2, e2]);
        pats[e2].push([a, -2, e1]);
      }
    }
  }
  PATTERNS.set(n, pats);
  return pats;
}

// Does Red join top and bottom on this (full) board?
function redWins(b, n, nb, queue, seen) {
  seen.fill(0);
  let len = 0;
  for (let c = 0; c < n; c++) if (b[c] === 1) { seen[c] = 1; queue[len++] = c; }
  for (let q = 0; q < len; q++) {
    const i = queue[q];
    if (i >= n * (n - 1)) return true;
    for (const j of nb[i]) if (!seen[j] && b[j] === 1) { seen[j] = 1; queue[len++] = j; }
  }
  return false;
}

class Node {
  constructor(move, player) {
    this.move = move; this.player = player; // the player who made `move`
    this.n = 0; this.w = 0; this.an = 0; this.aw = 0; this.kids = null;
  }
}

function pick(node) {
  let best = null, bestV = -Infinity;
  for (const k of node.kids) {
    const q = k.n ? k.w / k.n : 0.5;
    const a = k.an ? k.aw / k.an : 0.5;
    const beta = Math.sqrt(RAVE_K / (3 * k.n + RAVE_K));
    const v = (1 - beta) * q + beta * a + (k.n ? 0 : 0.02);
    if (v > bestV) { bestV = v; best = k; }
  }
  return best;
}

function mcts(board, n, me, budgetMs, rnd, lastCell) {
  const nb = neighbours(n), pats = patterns(n);
  const N = n * n;
  const root = new Node(lastCell, 3 - me);
  const b = new Int8Array(N), final = new Int8Array(N);
  const perm = new Int32Array(N), queue = new Int32Array(N), seen = new Uint8Array(N);
  const path = [];
  const deadline = Date.now() + budgetMs;
  const expand = (node, bb) => {
    node.kids = [];
    for (let i = 0; i < N; i++) if (!bb[i]) node.kids.push(new Node(i, 3 - node.player));
  };
  expand(root, board);
  if (!root.kids.length) return -1;
  let iters = 0;
  while (iters < 200 || Date.now() < deadline) {
    if (iters > 400000) break;
    iters++;
    b.set(board);
    path.length = 0;
    path.push(root);
    let node = root;
    // Selection and expansion.
    while (node.kids && node.kids.length) {
      node = pick(node);
      b[node.move] = node.player;
      path.push(node);
      if (node.n === 0) break;
      if (!node.kids) expand(node, b);
    }
    // Playout.
    let len = 0;
    for (let i = 0; i < N; i++) if (!b[i]) perm[len++] = i;
    for (let i = len - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
    let tm = 3 - node.player, last = node.move, idx = 0, left = len;
    while (left > 0) {
      let mv = -1;
      if (last >= 0) {
        for (const [a, bb, y] of pats[last]) {
          if (b[a] === tm && (bb < 0 ? -bb === tm : b[bb] === tm) && !b[y]) { mv = y; break; }
        }
      }
      if (mv < 0) { while (b[perm[idx]]) idx++; mv = perm[idx]; }
      b[mv] = tm; left--; last = mv; tm = 3 - tm;
    }
    final.set(b);
    const winner = redWins(b, n, nb, queue, seen) ? 1 : 2;
    // Backpropagation with all-moves-as-first statistics.
    for (const p of path) {
      p.n++;
      if (p.player === winner) p.w++;
      if (p.kids) for (const k of p.kids) if (final[k.move] === k.player) { k.an++; if (k.player === winner) k.aw++; }
    }
  }
  let best = root.kids[0];
  for (const k of root.kids) if (k.n > best.n || (k.n === best.n && k.an > best.an)) best = k;
  return best.move;
}

// Stones still needed by colour v to join its edges (empty cells cost 1, own stones 0, the opponent's are walls).
export function distance(b, n, v) {
  const nb = neighbours(n), N = n * n;
  const d = new Array(N).fill(Infinity);
  const dq = [];
  for (let k = 0; k < n; k++) {
    const i = v === 1 ? k : k * n;
    if (b[i] === 3 - v) continue;
    d[i] = b[i] === v ? 0 : 1;
    dq.push(i);
  }
  // 0-1 BFS with a simple bucketed queue.
  const buckets = [[], []];
  for (const i of dq) buckets[d[i]].push(i);
  let best = Infinity;
  for (let cur = 0; cur <= N && cur < best; cur++) {
    const list = buckets[cur] || [];
    for (let q = 0; q < list.length; q++) {
      const i = list[q];
      if (d[i] !== cur) continue;
      if (v === 1 ? i >= N - n : i % n === n - 1) { best = Math.min(best, cur); continue; }
      for (const j of nb[i]) {
        if (b[j] === 3 - v) continue;
        const nd = cur + (b[j] === v ? 0 : 1);
        if (nd < d[j]) { d[j] = nd; (buckets[nd] || (buckets[nd] = [])).push(j); }
      }
    }
  }
  return best;
}

const toAction = (i, n) => ({ type: 'place', r: Math.floor(i / n), c: i % n });

function winningCell(b, n, v) {
  for (let i = 0; i < b.length; i++) {
    if (b[i]) continue;
    b[i] = v;
    const w = winningPath(b, n, v);
    b[i] = 0;
    if (w) return i;
  }
  return -1;
}

export function chooseAction(state, seat, level = 'normal', rnd = Math.random, budgetMs = BUDGET_MS) {
  try {
    if (!state || state.phase !== 'play' || state.turn !== seat) return null;
    const n = state.size, me = seat + 1;
    const b = Array.from(state.board);
    const empties = [];
    for (let i = 0; i < b.length; i++) if (!b[i]) empties.push(i);
    if (!empties.length) return state.canSwap ? { type: 'swap' } : null;

    if (state.canSwap) {
      const i = b.findIndex((v) => v === 1);
      const r = Math.floor(i / n), c = i % n, edge = Math.min(r, c, n - 1 - r, n - 1 - c);
      if (level === 'easy' ? rnd() < 0.4 : edge >= 2) return { type: 'swap' };
    }

    const win = winningCell(b, n, me);
    if (win >= 0 && (level !== 'easy' || rnd() < 0.9)) return toAction(win, n);

    if (level === 'easy') return easyMove(b, n, me, empties, rnd);

    if (empties.length === n * n) {
      // Opening. With the swap rule a central stone would just be swapped, so start one row in from an edge.
      if (!state.swapRule) return toAction(Math.floor(n / 2) * n + Math.floor(n / 2), n);
      const opts = [];
      for (let k = 2; k <= n - 3; k++) opts.push(1 * n + k, (n - 2) * n + k, k * n + 1, k * n + n - 2);
      return toAction(opts[Math.floor(rnd() * opts.length)], n);
    }
    const block = winningCell(b, n, 3 - me);
    if (block >= 0) {
      // Only one threat can be blocked; if there are two, the search below plays on regardless.
      let threats = 0;
      for (const i of empties) {
        b[i] = 3 - me;
        if (winningPath(b, n, 3 - me)) threats++;
        b[i] = 0;
        if (threats > 1) break;
      }
      if (threats === 1) return toAction(block, n);
    }
    const last = state.last && (state.last.type === 'place' || state.last.type === 'swap') ? state.last.r * n + state.last.c : -1;
    const mv = mcts(b, n, me, budgetMs, rnd, last);
    return toAction(mv >= 0 ? mv : empties[0], n);
  } catch {
    return fallback(state);
  }
}

function easyMove(b, n, me, empties, rnd) {
  // Candidates: cells next to a stone (or anywhere on an empty-ish board).
  const nb = neighbours(n);
  let cands = empties.filter((i) => nb[i].some((j) => b[j]));
  if (!cands.length || rnd() < 0.1) cands = empties;
  if (rnd() < 0.2) return toAction(cands[Math.floor(rnd() * cands.length)], n);
  const scored = cands.map((i) => {
    b[i] = me;
    const mine = distance(b, n, me), theirs = distance(b, n, 3 - me);
    b[i] = 0;
    return { i, s: theirs - mine + rnd() * 1.5 };
  }).sort((x, y) => y.s - x.s);
  const top = scored.slice(0, 5);
  return toAction(top[Math.floor(rnd() * rnd() * top.length)].i, n);
}

function fallback(state) {
  const i = state.board.findIndex((x) => !x);
  return i < 0 ? null : toAction(i, state.size);
}
