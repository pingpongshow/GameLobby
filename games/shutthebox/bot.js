// Shut the Box computer players. Normal plays perfectly for the lowest expected score: an exact table over every set
// of open tiles (4096 of them for 1-12), worked out once. Easy always rolls two dice and shuts the first matching set
// of tiles in counting order (smallest tiles first).
import { combos, sum } from './rules.js';

const N = 12, FULL = 1 << N;
const P2 = Array(13).fill(0);
for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) P2[a + b] += 1 / 36;
let V = null; // V[mask][0] = expected final score rolling two dice, [1] one die (NaN if not allowed)

function table() {
  if (V) return V;
  const sums = new Int32Array(FULL);
  for (let m = 1; m < FULL; m++) { const b = 31 - Math.clz32(m); sums[m] = sums[m ^ (1 << b)] + b + 1; }
  V = new Float64Array(FULL * 2);
  const best = new Float64Array(13);
  for (let m = 1; m < FULL; m++) {
    best.fill(Infinity);
    for (let sub = m; sub; sub = (sub - 1) & m) {
      const r = sums[sub];
      if (r <= 12) { const v = Math.min(V[(m ^ sub) * 2], V[(m ^ sub) * 2 + 1]); if (v < best[r]) best[r] = v; }
    }
    let two = 0, one = 0;
    for (let r = 2; r <= 12; r++) two += P2[r] * (best[r] === Infinity ? sums[m] : best[r]);
    for (let r = 1; r <= 6; r++) one += (best[r] === Infinity ? sums[m] : best[r]) / 6;
    V[m * 2] = two;
    V[m * 2 + 1] = m & ~0x3f ? Infinity : one;
  }
  return V;
}

const maskOf = (tiles) => tiles.reduce((m, t) => m | (1 << (t - 1)), 0);
// Expected final score from this set of open tiles, about to roll, playing perfectly.
export const expected = (open) => { const v = table(); const m = maskOf(open); return Math.min(v[m * 2], v[m * 2 + 1]); };

export function chooseAction(v, seat, level = 'normal') {
  if (!v || v.phase === 'over' || v.turn !== seat) return null;
  if (v.phase === 'roll') {
    if (level === 'easy') return { type: 'roll', dice: 2 };
    const t = table(), m = maskOf(v.open);
    return { type: 'roll', dice: t[m * 2 + 1] < t[m * 2] ? 1 : 2 };
  }
  const opts = combos(v.open, sum(v.dice));
  if (!opts.length) return null;
  if (level === 'easy') return { type: 'shut', tiles: opts[0] };
  let best = opts[0], bestV = Infinity;
  for (const c of opts) {
    const left = v.open.filter((x) => !c.includes(x));
    const e = left.length ? expected(left) : 0;
    if (e < bestV) { bestV = e; best = c; }
  }
  return { type: 'shut', tiles: best };
}
