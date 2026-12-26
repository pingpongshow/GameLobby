// Backgammon computer player. Tries every way to play the whole roll, scores each
// final position, and returns the first checker move of the best one.
import { legalSteps, applyStep, pipCount, CHECKERS } from './rules.js';

const mine = (seat, v) => (seat === 0 ? v > 0 : v < 0);
// Distance from a checker on point i to the bear-off edge, from seat's view (1..24).
const dist = (seat, i) => (seat === 0 ? i + 1 : 24 - i);

function evaluate(p, me) {
  const op = 1 - me;
  if (p.off[me] === CHECKERS) return 1e6;
  let v = (pipCount(p, op) - pipCount(p, me)) * 1.0;
  v += (p.off[me] - p.off[op]) * 4 + (p.bar[op] - p.bar[me]) * 12;
  // Furthest opposing checker (from my side): blots beyond it are safe.
  let oppBack = 0;
  for (let i = 0; i < 24; i++) if (mine(op, p.pts[i])) oppBack = Math.max(oppBack, 25 - dist(me, i));
  if (p.bar[op]) oppBack = 25;
  let run = 0;
  for (let i = 0; i < 24; i++) {
    const n = Math.abs(p.pts[i]);
    const d = dist(me, i);
    if (mine(me, p.pts[i])) {
      if (n >= 2) {
        v += d <= 6 ? 6 : d <= 9 ? 4 : 2.5;      // made points, best at home
        run++;
        if (run >= 3) v += run * 2;               // primes
      } else {
        run = 0;
        if (d < oppBack) v -= 4 + (25 - d) * 0.35; // a blot the opponent can still reach
      }
    } else run = 0;
  }
  return v;
}

// Every distinct final position reachable with the whole roll, with its first step.
function finals(p, seat, dice) {
  const out = new Map();
  const walk = (pos, left, first) => {
    const steps = legalSteps(pos, seat, left);
    if (!steps.length) {
      const k = pos.pts.join(',') + '|' + pos.bar + '|' + pos.off;
      if (!out.has(k)) out.set(k, { pos, first });
      return;
    }
    const seen = new Set();
    for (const st of steps) {
      const k = `${st.from}>${st.to}:${st.die}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const i = left.indexOf(st.die);
      walk(applyStep(pos, seat, st).pos, left.slice(0, i).concat(left.slice(i + 1)), first ?? st);
    }
  };
  walk(p, dice, null);
  return [...out.values()];
}

export function chooseAction(state, seat, level = 'normal', rnd = Math.random) {
  if (state.phase !== 'play' || state.turn !== seat) return null;
  const p = { pts: state.pts, bar: state.bar, off: state.off };
  const options = finals(p, seat, state.dice).filter((o) => o.first);
  if (!options.length) return null;
  let best = null, bestV = -Infinity;
  for (const o of options) {
    const v = level === 'easy'
      ? pipCount(o.pos, 1 - seat) - pipCount(o.pos, seat) + rnd() * 25
      : evaluate(o.pos, seat) + rnd() * 0.01;
    if (v > bestV) { bestV = v; best = o; }
  }
  return { type: 'move', from: best.first.from, to: best.first.to };
}
