// Reversi computer player: alpha-beta over corner-weighted squares, mobility and,
// near the end, the disc count.
import { legalMoves, flipsFor, place, N, idx } from './rules.js';

export const DEPTH = { easy: 1, normal: 4 };

const W = [
  120, -20, 20, 5, 5, 20, -20, 120,
  -20, -40, -5, -5, -5, -5, -40, -20,
  20, -5, 15, 3, 3, 15, -5, 20,
  5, -5, 3, 3, 3, 3, -5, 5,
  5, -5, 3, 3, 3, 3, -5, 5,
  20, -5, 15, 3, 3, 15, -5, 20,
  -20, -40, -5, -5, -5, -5, -40, -20,
  120, -20, 20, 5, 5, 20, -20, 120,
];
const CORNERS = [[0, 0, 1, 1], [0, 7, 1, 6], [7, 0, 6, 1], [7, 7, 6, 6]];

function evaluate(s, me) {
  const b = s.board;
  const mine = me + 1, theirs = 2 - me;
  let discs = 0, empties = 0;
  for (const v of b) { if (v === mine) discs++; else if (v === theirs) discs--; else empties++; }
  if (s.phase === 'over') return discs > 0 ? 10000 + discs : discs < 0 ? -10000 + discs : 0;
  if (empties <= 10) return discs * 10;
  const w = W.slice();
  // Squares next to a taken corner are no longer dangerous.
  for (const [r, c, dr, dc] of CORNERS) if (b[idx(r, c)]) { w[idx(r, dc)] = 10; w[idx(dr, c)] = 10; w[idx(dr, dc)] = 10; }
  let pos = 0;
  for (let i = 0; i < N * N; i++) pos += b[i] === mine ? w[i] : b[i] === theirs ? -w[i] : 0;
  const mob = legalMoves(b, me).length - legalMoves(b, 1 - me).length;
  return pos + mob * 8;
}

function child(s, seat, [r, c]) {
  const n = { board: s.board.slice(), turn: seat, phase: 'play', moves: s.moves, resigned: [false, false] };
  place(n, seat, r, c);
  return n;
}

function search(s, depth, alpha, beta, me) {
  if (depth === 0 || s.phase === 'over') return evaluate(s, me);
  const moves = legalMoves(s.board, s.turn);
  const maxing = s.turn === me;
  let best = maxing ? -Infinity : Infinity;
  for (const m of moves) {
    const v = search(child(s, s.turn, m), depth - 1, alpha, beta, me);
    if (maxing) { best = Math.max(best, v); alpha = Math.max(alpha, v); }
    else { best = Math.min(best, v); beta = Math.min(beta, v); }
    if (beta <= alpha) break;
  }
  return best;
}

export function chooseAction(state, seat, level = 'normal', rnd = Math.random) {
  if (state.phase !== 'play' || state.turn !== seat) return null;
  const moves = legalMoves(state.board, seat);
  if (!moves.length) return null;
  if (level === 'easy' && rnd() < 0.3) { const [r, c] = moves[Math.floor(rnd() * moves.length)]; return { type: 'place', r, c }; }
  const empties = state.board.filter((v) => !v).length;
  const depth = level === 'normal' && empties <= 10 ? 8 : DEPTH[level] ?? DEPTH.normal;
  let best = null, bestV = -Infinity;
  for (const m of moves) {
    const v = search(child(state, seat, m), depth - 1, -Infinity, Infinity, seat) + rnd() * 0.5;
    if (v > bestV) { bestV = v; best = m; }
  }
  return { type: 'place', r: best[0], c: best[1] };
}

export { flipsFor };
