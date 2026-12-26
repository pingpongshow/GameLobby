// Hedgerow computer player. Greedy one-ply search: try every legal move + hedge,
// then judge the board by (a) territory already sealed off and (b) which squares
// each player could reach first (a flood fill from every piece through open sides).
import { legalActions, applyAction, regions, SIDES, hasWall } from './rules.js';

const DELTA = { N: [-1, 0], E: [0, 1], S: [1, 0], W: [0, -1] };

// Multi-source BFS: each square goes to the player whose piece is strictly closest.
function closestOwner(s) {
  const n = s.size;
  const dist = Array.from({ length: n }, () => Array(n).fill(Infinity));
  const owner = Array.from({ length: n }, () => Array(n).fill(-1)); // -1 none, -2 tie
  let frontier = [];
  for (let p = 0; p < s.players; p++) {
    if (s.resigned[p]) continue;
    for (const q of s.pieces[p]) {
      if (!q) continue;
      if (dist[q.r][q.c] === 0 && owner[q.r][q.c] !== p) owner[q.r][q.c] = -2;
      else { dist[q.r][q.c] = 0; owner[q.r][q.c] = p; }
      frontier.push([q.r, q.c]);
    }
  }
  let d = 0;
  while (frontier.length) {
    d++;
    const next = [];
    for (const [r, c] of frontier) {
      for (const side of SIDES) {
        if (hasWall(s, r, c, side)) continue;
        const nr = r + DELTA[side][0], nc = c + DELTA[side][1];
        if (dist[nr][nc] < d) continue;
        if (dist[nr][nc] === d) {
          if (owner[nr][nc] !== owner[r][c]) owner[nr][nc] = -2;
          continue;
        }
        dist[nr][nc] = d;
        owner[nr][nc] = owner[r][c];
        next.push([nr, nc]);
      }
    }
    frontier = next;
  }
  const counts = Array(s.players).fill(0);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (owner[r][c] >= 0) counts[owner[r][c]]++;
  return counts;
}

export function evaluate(s, seat) {
  if (s.phase === 'over') {
    const me = s.result.scores[seat];
    const best = Math.max(...s.result.scores.filter((_, p) => p !== seat));
    return (me - best) * 100 + (s.result.winners.includes(seat) ? 1000 : 0);
  }
  const sealed = Array(s.players).fill(0);
  for (const g of regions(s)) if (g.owners.length === 1) sealed[g.owners[0]] += g.cells.length;
  const near = closestOwner(s);
  const value = (p) => sealed[p] * 3 + near[p];
  const others = [...Array(s.players).keys()].filter((p) => p !== seat && !s.resigned[p]);
  const rival = others.length ? Math.max(...others.map(value)) : 0;
  return value(seat) - rival;
}

// level: 'easy' plays a random decent move; 'normal' plays the best one found.
export function chooseAction(state, seat, level = 'normal', rand = Math.random) {
  const actions = legalActions(state, seat);
  if (!actions.length) return null;
  const scored = actions.map((a) => ({ a, v: evaluate(applyAction(state, seat, a).state, seat) + rand() * 0.5 }));
  scored.sort((x, y) => y.v - x.v);
  if (level === 'easy') {
    // Mostly a random move from the better half, sometimes any legal move.
    const pool = rand() < 0.3 ? scored : scored.slice(0, Math.max(1, Math.ceil(scored.length / 2)));
    return pool[Math.floor(rand() * pool.length)].a;
  }
  return scored[0].a;
}
