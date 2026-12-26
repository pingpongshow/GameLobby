// Gin Rummy computer player. Works from what its seat can see (its own hand, the discard pile and the
// cards the opponent has picked up from it).
// Normal: takes the discard when it completes a meld or cuts its deadwood by 4 or more; discards the
// highest deadwood card that doesn't feed the opponent (a card of a rank or suit-neighbour they picked up)
// and keeps pairs and near-runs; goes gin when it can and knocks early with low deadwood, later only with
// very little. Easy: takes the discard only for a meld, discards its highest deadwood card, knocks at once.
import { bestMelds, deadwoodOf, cardValue, rankIdx } from './rules.js';

const without = (hand, c) => hand.filter((x) => x !== c);

// Best discard from an 11-card hand for each candidate: { card, deadwood }.
function discardOptions(hand, taken) {
  return hand.filter((c) => c !== taken).map((card) => ({ card, deadwood: deadwoodOf(without(hand, card)) }));
}

// Is card c part of a meld in the best arrangement of hand (which includes c)?
const inMeld = (hand, c) => bestMelds(hand).melds.some((m) => m.includes(c));

// Partial melds a card belongs to among the unmelded cards: a pair, or a suit neighbour within 2.
function potential(dead, c) {
  let p = 0;
  for (const x of dead) {
    if (x === c) continue;
    if (x[0] === c[0]) p += 1;
    else if (x[1] === c[1] && Math.abs(rankIdx(x) - rankIdx(c)) <= 2) p += Math.abs(rankIdx(x) - rankIdx(c)) === 1 ? 1 : 0.6;
  }
  return p;
}

// Could the opponent use this card? (They picked up a card of its rank, or a suit neighbour.)
function danger(s, seat, c) {
  const theirs = s.picked?.[1 - seat] ?? [];
  let d = 0;
  for (const x of theirs) {
    if (!s.hands[seat].includes(x) && !s.discard.includes(x)) {
      if (x[0] === c[0]) d += 1;
      if (x[1] === c[1] && Math.abs(rankIdx(x) - rankIdx(c)) <= 2) d += 1;
    }
  }
  return d;
}

function wantsUpcard(s, seat, level) {
  const hand = s.hands[seat];
  const up = s.discard.at(-1);
  if (!up) return false;
  const with11 = [...hand, up];
  if (inMeld(with11, up)) return true;
  if (level === 'easy') return false;
  const now = deadwoodOf(hand);
  const after = Math.min(...discardOptions(with11, up).map((o) => o.deadwood));
  return after <= now - 4;
}

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  if (s.phase === 'over' || s.turn !== seat || !Array.isArray(s.hands[seat])) return null;
  const hand = s.hands[seat];
  if (s.phase === 'offer') return wantsUpcard(s, seat, level) ? { type: 'draw', from: 'discard' } : { type: 'pass' };
  if (s.phase === 'draw') {
    if (!s.stockOnly && s.discard.length && wantsUpcard(s, seat, level)) return { type: 'draw', from: 'discard' };
    return { type: 'draw', from: 'stock' };
  }
  // Discard (and maybe knock).
  const opts = discardOptions(hand, s.taken);
  const min = Math.min(...opts.map((o) => o.deadwood));
  if (min === 0) return { type: 'knock', card: opts.find((o) => o.deadwood === 0).card };
  if (level === 'easy') {
    const pick = opts.filter((o) => o.deadwood === min).sort((a, b) => cardValue(b.card) - cardValue(a.card))[0];
    if (pick.deadwood <= 10) return { type: 'knock', card: pick.card };
    if (rnd() < 0.35) { const dead = bestMelds(hand).dead.filter((c) => c !== s.taken); if (dead.length) return { type: 'discard', card: dead[Math.floor(rnd() * dead.length)] }; }
    return { type: 'discard', card: pick.card };
  }
  const dead = bestMelds(hand).dead;
  let best = null, bestV = Infinity;
  for (const o of opts) {
    const v = o.deadwood + 3 * danger(s, seat, o.card) + 2.5 * potential(dead, o.card) - cardValue(o.card) * 0.05;
    if (v < bestV) { bestV = v; best = o; }
  }
  // Knock: any time with a very low count, early with up to 10, later only when it's safe-ish.
  const knockAt = s.stockLeft > 20 ? 10 : s.stockLeft > 12 ? 7 : 4;
  const low = opts.filter((o) => o.deadwood === min).sort((a, b) => danger(s, seat, a.card) - danger(s, seat, b.card))[0];
  if (min <= knockAt) return { type: 'knock', card: low.card };
  return { type: 'discard', card: best.card };
}
