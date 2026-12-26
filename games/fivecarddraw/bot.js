// Five-Card Draw computer player. It picks its draw by a simple strategy (keep made hands, pairs and
// trips; draw to a four-flush or an open-ended straight some of the time; keep an ace kicker now and then),
// then estimates its chance of winning by dealing out its draw and random opponent hands many times
// (Monte Carlo), and weighs that against the price of calling. It only sees what its seat may see.
import { newDeck, rankValue } from '../_lib/cards.js';
import { eval5, categoryOf } from '../holdem/hands.js';
import { legalActions, potTotal } from './rules.js';

const byRankDesc = (a, b) => rankValue(b) - rankValue(a);

// Four cards of one suit, or null.
function fourFlush(hand) {
  for (const su of 'shdc') { const f = hand.filter((c) => c[1] === su); if (f.length === 4) return f; }
  return null;
}
// Four ranks in a row that can be filled at either end (not A-K-Q-J or A-2-3-4), or null.
function openEnded(hand) {
  const vals = [...new Set(hand.map(rankValue))].sort((a, b) => a - b);
  for (let i = 0; i + 3 < vals.length; i++) {
    if (vals[i + 3] - vals[i] === 3 && vals[i] >= 2 && vals[i + 3] <= 13) {
      const want = new Set([vals[i], vals[i] + 1, vals[i] + 2, vals[i] + 3]);
      const keep = [];
      for (const c of hand) if (want.delete(rankValue(c))) keep.push(c);
      return keep;
    }
  }
  return null;
}

// Which cards to throw away. level 'normal' or 'easy'; rnd in [0, 1).
export function chooseDiscards(hand, level = 'normal', rnd = Math.random) {
  const cat = categoryOf(eval5(hand));
  if (cat >= 4) return []; // straight or better: stand pat
  const counts = new Map();
  for (const c of hand) counts.set(c[0], (counts.get(c[0]) ?? 0) + 1);
  const grouped = (min) => hand.filter((c) => counts.get(c[0]) >= min);
  const rest = (keep) => hand.filter((c) => !keep.includes(c));
  if (cat === 3 || cat === 7 || cat === 2) return rest(grouped(2)); // trips, quads or two pair: draw to them
  if (cat === 1) {
    const pair = grouped(2);
    const kicker = rest(pair).sort(byRankDesc)[0];
    if (level !== 'easy' && pair[0][0] !== 'A' && kicker[0] === 'A' && rnd() < 0.35) return rest([...pair, kicker]);
    return rest(pair);
  }
  if (level !== 'easy') {
    const ff = fourFlush(hand);
    if (ff) return rest(ff);
    const oe = openEnded(hand);
    if (oe && rnd() < 0.6) return rest(oe);
  }
  const sorted = [...hand].sort(byRankDesc);
  if (level !== 'easy' && sorted[0][0] === 'A' && rankValue(sorted[1]) < 12) return sorted.slice(1); // keep the ace, draw 4
  return sorted.slice(2);
}

// Chance of winning: my hand after throwing away `discards` (empty after the draw) against `opponents`
// random hands that draw by the normal strategy too. `dead` are other cards known to be out of the deck.
export function equity(hand, discards, opponents, { sims = 200, dead = [], oppDrawn = false, rnd = Math.random } = {}) {
  const known = new Set([...hand, ...dead]);
  const rest = newDeck().filter((c) => !known.has(c));
  const keep = hand.filter((c) => !discards.includes(c));
  const fixedRnd = () => 0.5;
  let score = 0;
  for (let k = 0; k < sims; k++) {
    let p = 0;
    const take = (n) => {
      const out = [];
      for (let i = 0; i < n; i++, p++) {
        const j = p + Math.floor(rnd() * (rest.length - p));
        [rest[p], rest[j]] = [rest[j], rest[p]];
        out.push(rest[p]);
      }
      return out;
    };
    const mine = eval5(keep.concat(take(discards.length)));
    let ties = 0, beaten = false;
    for (let o = 0; o < opponents && !beaten; o++) {
      let h = take(5);
      // Before the draw, opponents improve their random hand by drawing; after it, a random five stands in for
      // a hand that has already drawn.
      if (!oppDrawn) {
        const d = chooseDiscards(h, 'normal', fixedRnd);
        if (d.length) h = h.filter((c) => !d.includes(c)).concat(take(d.length));
      }
      const sc = eval5(h);
      if (sc > mine) beaten = true;
      else if (sc === mine) ties++;
    }
    if (!beaten) score += 1 / (ties + 1);
  }
  return score / sims;
}

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  const acts = legalActions(s, seat);
  if (!acts.length) return null;
  const hand = s.cards[seat];
  if (s.street === 'draw') {
    let d = chooseDiscards(hand, level, rnd);
    if (level === 'easy' && d.length && rnd() < 0.1) d = d.slice(1); // a sloppy draw now and then
    return { type: 'draw', cards: d };
  }
  const toCall = s.currentBet - s.bet[seat];
  const raise = acts.find((a) => a.type === 'raise');
  const others = [...Array(s.players).keys()].filter((i) => i !== seat && s.inHand[i] && !s.folded[i]);
  const opp = Math.max(1, others.length);
  const before = s.street === 'first';
  // After the draw, a player who stood pat probably has something: count them twice.
  const pat = before ? 0 : others.filter((i) => s.drew[i] === 0).length;
  const dead = s.shownAce.filter((c, i) => c && i !== seat);
  const discards = before ? chooseDiscards(hand, 'normal', () => 0.5) : [];
  const eq = equity(hand, discards, opp + (level === 'easy' ? 0 : pat), { sims: level === 'easy' ? 80 : 200, dead, oppDrawn: !before, rnd });
  const pot = potTotal(s);
  const odds = toCall / (pot + toCall);
  const fair = 1 / (opp + 1);
  const sized = (frac) => {
    if (!raise) return null;
    const step = s.bb;
    const want = s.currentBet + Math.max(s.minRaise, Math.round((pot * frac) / step) * step);
    return { type: 'raise', to: Math.max(raise.min, Math.min(raise.max, want)) };
  };
  if (level === 'easy') {
    // Loose and passive: calls a lot, rarely raises.
    if (raise && eq > 0.85 && rnd() < 0.35) return sized(0.5);
    if (toCall === 0) return { type: 'check' };
    if (eq > odds - 0.12 || rnd() < 0.3) return { type: 'call' };
    return { type: 'fold' };
  }
  const strong = eq > Math.min(0.8, fair * 2);
  const good = eq > Math.min(0.6, fair * 1.45);
  if (toCall === 0) {
    if (strong) return sized(0.75) ?? { type: 'check' };
    if (good && rnd() < 0.6) return sized(0.5) ?? { type: 'check' };
    if (rnd() < (before ? 0.05 : 0.1)) return sized(0.5) ?? { type: 'check' }; // the odd bluff
    return { type: 'check' };
  }
  if (strong && rnd() < 0.8) return sized(0.9) ?? { type: 'call' };
  if (eq > odds + 0.03) return { type: 'call' };
  if (toCall <= s.bb && rnd() < 0.25) return { type: 'call' };
  return { type: 'fold' };
}
