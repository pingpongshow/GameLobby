// Train Dominoes computer player. Works on the view a seat receives (rules.viewFor).
// Normal works out the longest chain it can lay on its own train and keeps those tiles for it; it plays
// on its own train (especially to lift its marker), plays a double only when it can follow it up,
// gets rid of heavy tiles (and the 50-point double blank) on the public train or open trains, and
// dumps harder when someone is close to going out. Easy plays a random legal tile.
import { legalActions, endOf, activeSeats, tilePoints } from './rules.js';
import { isDouble, matches, otherEnd, pips } from '../_lib/dominoes.js';

const pick = (arr, rnd) => arr[Math.floor(rnd() * arr.length)];

// The longest run of tiles from hand that can be laid end to end starting from `end`.
export function longestChain(hand, end, budget = 20000) {
  let best = [], calls = 0;
  const used = new Set();
  const path = [];
  const weight = (p) => p.reduce((a, t) => a + tilePoints(t), 0);
  (function dfs(e) {
    if (++calls > budget) return;
    if (path.length > best.length || (path.length === best.length && weight(path) > weight(best))) best = path.slice();
    for (const t of hand) {
      if (used.has(t) || !matches(t, e)) continue;
      used.add(t); path.push(t);
      dfs(otherEnd(t, e));
      used.delete(t); path.pop();
    }
  })(end);
  return best;
}

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  try {
    const legal = legalActions(s, seat);
    if (!legal.length) return { type: 'pass' };
    const ps = legal.filter((a) => a.type === 'play');
    if (!ps.length) return legal[0];
    if (level === 'easy' || ps.length === 1) return pick(ps, rnd);
    const hand = s.hands[seat];
    const chain = longestChain(hand, endOf(s, seat));
    const inChain = new Set(chain);
    const counts = activeSeats(s).filter((i) => i !== seat).map((i) => (Array.isArray(s.hands[i]) ? s.hands[i].length : s.hands[i]));
    const danger = counts.some((c) => c <= 3);
    const score = ({ tile, train }) => {
      const pts = tilePoints(tile);
      let v = pts * (danger ? 2 : 1);
      if (tile === '0-0') v += 25;
      if (train === seat) {
        v += 3;
        if (s.trains[seat].open) v += 8;
        if (chain[0] === tile) v += 6;
      } else if (inChain.has(tile)) v -= 6;
      if (isDouble(tile)) {
        const n = pips(tile)[0];
        const follow = hand.filter((t) => t !== tile && matches(t, n)).length;
        v += follow ? 10 + follow : -12;
      }
      return v;
    };
    return ps.map((a) => ({ a, v: score(a) + rnd() * 0.01 })).sort((x, y) => y.v - x.v)[0].a;
  } catch {
    return { type: 'pass' };
  }
}
