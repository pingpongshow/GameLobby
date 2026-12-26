// Dominoes computer player. Works on the view a seat receives (rules.viewFor), never the full state.
// Normal plays heavy tiles and doubles early, keeps ends it can follow, and leaves ends that the next
// player has drawn or passed on (or that nobody else can hold). Easy plays a random legal move.
import { legalActions, ends, activeSeats } from './rules.js';
import { pips, total, isDouble, matches, otherEnd, makeSet } from '../_lib/dominoes.js';

const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length)];

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  try {
    const legal = legalActions(s, seat);
    if (!legal.length) return { type: 'pass' };
    const plays = legal.filter((a) => a.type === 'play');
    if (!plays.length) return legal[0];
    if (level === 'easy' || plays.length === 1) return pick(plays, rnd);
    return plays.map((a) => ({ a, v: score(s, seat, a) + rnd() * 0.01 })).sort((x, y) => y.v - x.v)[0].a;
  } catch {
    return { type: 'pass' };
  }
}

function score(s, seat, { tile, end }) {
  const hand = s.hands[seat];
  const rest = hand.filter((t) => t !== tile);
  const e = ends(s);
  let newEnds;
  if (!e) newEnds = pips(tile);
  else if (end === 'left') newEnds = [otherEnd(tile, e[0]), e[1]];
  else newEnds = [e[0], otherEnd(tile, e[1])];
  const others = activeSeats(s).filter((i) => i !== seat);
  const danger = others.some((i) => (typeof s.hands[i] === 'number' ? s.hands[i] : s.hands[i].length) <= 2);
  let v = total(tile) * (danger ? 3 : 2);
  if (isDouble(tile)) v += 4;
  // Keep options: tiles still playable after this one, and different numbers in hand.
  v += 2.5 * rest.filter((t) => newEnds.some((n) => matches(t, n))).length;
  v += 0.8 * new Set(rest.flatMap(pips)).size;
  // Block: ends the next player knocked on, or that no unseen tile can match.
  const seen = new Set([...s.line.map((x) => x.t), ...hand]);
  const unseen = makeSet(6).filter((t) => !seen.has(t));
  let next = seat;
  for (let k = 1; k <= s.players; k++) { const i = (seat + k) % s.players; if (!s.resigned[i]) { next = i; break; } }
  for (const n of new Set(newEnds)) {
    if (s.knocked?.[next]?.includes(n)) v += 5;
    if (!unseen.some((t) => matches(t, n))) v += rest.some((t) => matches(t, n)) ? 6 : 3;
  }
  return v;
}
