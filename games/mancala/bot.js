// Mancala computer player: alpha-beta minimax over store difference.
// An extra turn keeps the same player to move, so the search follows s.turn.
import { legalActions, sow, STORE, ownPits } from './rules.js';

export const DEPTH = { easy: 2, normal: 8 };

function evaluate(s, seat) {
  const p = s.pits;
  if (s.phase === 'over') {
    const d = p[STORE[seat]] - p[STORE[1 - seat]];
    return d > 0 ? 1000 + d : d < 0 ? -1000 + d : 0;
  }
  // Store difference, plus a little credit for seeds still on your side.
  const side = (k) => ownPits(k).reduce((a, i) => a + p[i], 0);
  return (p[STORE[seat]] - p[STORE[1 - seat]]) * 4 + (side(seat) - side(1 - seat));
}

function child(s, pit) {
  const c = { ...s, pits: s.pits.slice(), last: null };
  sow(c, s.turn, pit);
  return c;
}

function search(s, depth, alpha, beta, me) {
  if (depth === 0 || s.phase === 'over') return evaluate(s, me);
  const acts = legalActions(s, s.turn);
  const maxing = s.turn === me;
  let best = maxing ? -Infinity : Infinity;
  for (const a of acts) {
    const c = child(s, a.pit);
    // An extra turn does not use up depth, so chains are followed to the end.
    const v = search(c, c.turn === s.turn && c.phase !== 'over' ? depth : depth - 1, alpha, beta, me);
    if (maxing) { best = Math.max(best, v); alpha = Math.max(alpha, v); }
    else { best = Math.min(best, v); beta = Math.min(beta, v); }
    if (beta <= alpha) break;
  }
  return best;
}

export function chooseAction(state, seat, level = 'normal', rand = Math.random) {
  const acts = legalActions(state, seat);
  if (!acts.length) return null;
  if (level === 'easy' && rand() < 0.3) return acts[Math.floor(rand() * acts.length)];
  const depth = DEPTH[level] ?? DEPTH.normal;
  let best = null, bestV = -Infinity;
  for (const a of acts) {
    const c = child(state, a.pit);
    const v = search(c, c.turn === seat && c.phase !== 'over' ? depth : depth - 1, -Infinity, Infinity, seat) + rand() * 0.01;
    if (v > bestV) { bestV = v; best = a; }
  }
  return best;
}
