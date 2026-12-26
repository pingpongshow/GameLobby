// Checkers computer player: negamax with alpha-beta over material and position.
import { legalMoves, owner, isKing, N } from './rules.js';

export const DEPTH = { easy: 2, normal: 6 };

function evaluate(board, seat) {
  let score = 0;
  for (let i = 0; i < 64; i++) {
    const v = board[i];
    if (!v) continue;
    const p = owner(v);
    const r = Math.floor(i / N), c = i % N;
    let x = isKing(v) ? 175 : 100;
    if (!isKing(v)) {
      x += (p === 0 ? 7 - r : r) * 4;                    // advancement
      if ((p === 0 && r === 7) || (p === 1 && r === 0)) x += 8; // back row guards
    }
    if (c >= 2 && c <= 5 && r >= 2 && r <= 5) x += 6;    // centre
    if (c === 0 || c === 7) x -= 3;                      // edge pieces are less flexible
    score += p === seat ? x : -x;
  }
  return score;
}

function apply(board, seat, m) {
  const b = board.slice();
  const [fr, fc] = m.path[0];
  const [tr, tc] = m.path[m.path.length - 1];
  const v = b[fr * N + fc];
  b[fr * N + fc] = 0;
  for (const [r, c] of m.captures) b[r * N + c] = 0;
  b[tr * N + tc] = m.crown ? (seat === 0 ? 2 : 4) : v;
  return b;
}

function negamax(board, seat, depth, alpha, beta, ply) {
  const moves = legalMoves(board, seat);
  if (!moves.length) return -100000 + ply; // no move: loss (prefer the slowest loss)
  // Keep searching while captures are pending so exchanges are not cut in half.
  if (depth <= 0 && !moves[0].captures.length) return evaluate(board, seat);
  if (depth <= -4) return evaluate(board, seat);
  let best = -Infinity;
  for (const m of moves) {
    const v = -negamax(apply(board, seat, m), 1 - seat, depth - 1, -beta, -alpha, ply + 1);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}

export function chooseAction(state, seat, level = 'normal', rand = Math.random) {
  const moves = legalMoves(state.board, seat);
  if (!moves.length || state.turn !== seat) return null;
  let pick;
  if (level === 'easy' && rand() < 0.25) pick = moves[Math.floor(rand() * moves.length)];
  else {
    const depth = DEPTH[level] ?? DEPTH.normal;
    let bestV = -Infinity;
    for (const m of moves) {
      const v = -negamax(apply(state.board, seat, m), 1 - seat, depth - 1, -Infinity, Infinity, 1) + rand() * 2;
      if (v > bestV) { bestV = v; pick = m; }
    }
  }
  return { type: 'move', path: pick.path };
}
