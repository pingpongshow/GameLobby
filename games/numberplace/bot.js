// Number Place computer player. It sees what a person sees (the view: givens and its own digits), never the server's
// solution. It works the solution out itself from the givens, then fills cells in the order a person could find them:
// a single (naked or hidden) on its current grid, after locked-candidate / pair / triple eliminations if needed, or
// failing that the cell with the fewest candidates. One digit per action.
//
// Pace: one bot action runs every BOT_DELAY_MS (900 ms by default) for each seat in the bots' rotation, so the bot
// sometimes sends { type: 'think' } instead of a digit, aiming at about 5 / 7 / 9 s per digit (easy / medium / hard
// puzzle) for Normal and half as slow again for Easy. Easy also now and then writes a plausible wrong digit and
// rubs it out a few moves later.
import { solve, candidates, singlesNow, eliminate, ROW, COL } from './rules.js';

export const ASSUMED_DELAY_MS = 900;
const PACE_MS = { easy: 5000, medium: 7000, hard: 9000 };
const SLIP = 0.05; // Easy: chance per digit of a wrong one
const NOTICE = 0.25; // Easy: chance per action of spotting its wrong digit

const cache = new Map(); // givens -> solution (bots call this once per move)
function solutionFor(givens) {
  const key = givens.join('');
  if (!cache.has(key)) {
    if (cache.size > 50) cache.clear();
    cache.set(key, solve(givens));
  }
  return cache.get(key);
}

const pacers = (v) => Math.max(1, (v.progress ?? []).filter((p) => p.status === 'racing' && !p.free).length);
const at = (i) => ({ r: ROW(i), c: COL(i) });

// The next correct digit a solver would find on this grid: { i, d } or null when the grid is full.
export function nextDigit(v, rnd = Math.random) {
  const sol = solutionFor(v.givens);
  if (!sol) return null;
  // Work on givens plus the bot's own correct digits.
  const g = v.givens.map((x, i) => x || (v.grid[i] === sol[i] ? sol[i] : 0));
  const empty = g.flatMap((x, i) => (x ? [] : [i]));
  if (!empty.length) return null;
  const cand = candidates(g);
  let found = singlesNow(g, cand);
  for (let k = 0; !found.length && k < 6 && eliminate(cand); k++) found = singlesNow(g, cand);
  found = found.filter(({ i, d }) => sol[i] === d);
  if (found.length) {
    const pick = found[Math.floor(rnd() * found.length)];
    return { i: pick.i, d: sol[pick.i] };
  }
  let best = empty[0], n = 10;
  for (const i of empty) {
    let m = cand[i], k = 0;
    while (m) { m &= m - 1; k++; }
    if (k < n) { n = k; best = i; }
  }
  return { i: best, d: sol[best] };
}

// One correct step for this seat: rub out a wrong digit first, else the next digit. (Used for the turn timer too.)
export function helpMove(v) {
  if (!v?.grid || v.phase !== 'play') return null;
  const sol = solutionFor(v.givens);
  if (!sol) return null;
  const wrong = v.grid.findIndex((x, i) => x && x !== sol[i]);
  if (wrong >= 0) return { type: 'clear', ...at(wrong) };
  const nd = nextDigit(v, () => 0);
  return nd ? { type: 'place', ...at(nd.i), d: nd.d } : null;
}

export function chooseAction(v, seat, level = 'normal', rnd = Math.random) {
  try {
    if (!v?.grid || v.phase !== 'play' || v.progress?.[seat]?.status !== 'racing') return { type: 'think' };
    const easy = level === 'easy';
    const sol = solutionFor(v.givens);
    if (!sol) return { type: 'think' };
    const target = (PACE_MS[v.difficulty] ?? PACE_MS.easy) * (easy ? 1.5 : 1);
    const pThink = v.players > 1 ? Math.max(0, 1 - (ASSUMED_DELAY_MS * pacers(v)) / target) : 0;
    if (rnd() < pThink) return { type: 'think' };
    const wrong = v.grid.findIndex((x, i) => x && x !== sol[i]);
    if (wrong >= 0 && (!easy || rnd() < NOTICE)) return { type: 'clear', ...at(wrong) };
    const nd = nextDigit(v, rnd);
    if (!nd) return wrong >= 0 ? { type: 'clear', ...at(wrong) } : { type: 'think' };
    if (easy && wrong < 0 && rnd() < SLIP) {
      // A digit that does not clash with anything on the grid but is not the answer.
      const g = v.givens.map((x, i) => x || v.grid[i]);
      const cand = candidates(g);
      if (cand) {
        const opts = [];
        for (let d = 1; d <= 9; d++) if (cand[nd.i] & (1 << d) && d !== nd.d) opts.push(d);
        if (opts.length) return { type: 'place', ...at(nd.i), d: opts[Math.floor(rnd() * opts.length)] };
      }
    }
    return { type: 'place', ...at(nd.i), d: nd.d };
  } catch {
    return { type: 'think' };
  }
}
