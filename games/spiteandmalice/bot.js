// Spite and Malice computer player. Works only from its seat's view.
// Normal: plays its pay-off card whenever it can, searching for the cheapest chain of plays (from hand, discard
// piles and kings) that reaches it; otherwise plays natural cards that don't leave a building pile one below the
// opponent's pay-off card, saves kings for the pay-off pile, and discards onto descending runs or matching ranks,
// keeping cards close to what the building piles need. Easy: plays its pay-off card when it fits directly, plays
// other cards at random, and discards a random card on a random pile.
import { legalPlays, fits, rankNum, isKing, PILE_DONE, defaultAction } from './rules.js';

// Cheapest sequence of plays that ends with the pay-off card (kings cost extra). Returns the first play or null.
function pathToPayoff(s, seat) {
  const pay = s.payoffTop[seat];
  if (!pay) return null;
  const start = {
    build: s.build.map((p) => p.length),
    hand: s.hands[seat].slice(),
    disc: s.discards[seat].map((p) => p.slice()),
    first: null,
  };
  const key = (n) => `${[...n.build].sort((a, b) => a - b).join(',')}|${n.hand.map((c) => c[0]).sort().join('')}|${n.disc.map((p) => p.length).join(',')}`;
  const buckets = [[start]];
  const seen = new Set([key(start)]);
  let expanded = 0;
  for (let cost = 0; cost < buckets.length && cost < 40; cost++) {
    for (const n of buckets[cost] ?? []) {
      if (++expanded > 4000) return null;
      // Can the pay-off card go now?
      for (let t = 0; t < 4; t++) if (fits(pay, n.build[t])) return n.first ?? { type: 'play', from: 'payoff', to: t };
      const moves = [];
      const seenHand = new Set();
      for (const c of n.hand) { if (seenHand.has(c[0])) continue; seenHand.add(c[0]); moves.push(['hand', c]); }
      n.disc.forEach((p, i) => { if (p.length) moves.push(['discard', p.at(-1), i]); });
      for (const [from, c, i] of moves) {
        let emptyDone = false;
        for (let t = 0; t < 4; t++) {
          const len = n.build[t];
          if (!fits(c, len)) continue;
          if (len === 0) { if (emptyDone) continue; emptyDone = true; }
          const m = { build: n.build.slice(), hand: n.hand, disc: n.disc, first: n.first };
          m.build[t] = len + 1 === PILE_DONE ? 0 : len + 1;
          if (from === 'hand') { m.hand = n.hand.slice(); m.hand.splice(m.hand.indexOf(c), 1); }
          else { m.disc = n.disc.map((p) => p.slice()); m.disc[i].pop(); }
          if (!m.first) m.first = from === 'hand' ? { type: 'play', from, card: c, to: t } : { type: 'play', from, index: i, to: t };
          const k = key(m);
          if (seen.has(k)) continue;
          seen.add(k);
          const c2 = cost + 1 + (isKing(c) ? 3 : 0) + (from === 'hand' ? 0 : 0);
          (buckets[c2] ??= []).push(m);
        }
      }
    }
  }
  return null;
}

// Would a pile with this many cards let the opponent play their pay-off card straight away?
function feedsOpponent(s, seat, newLen) {
  const opp = s.payoffTop[1 - seat];
  if (!opp || isKing(opp)) return false;
  return newLen < PILE_DONE && rankNum(opp) === newLen + 1;
}

function chooseDiscard(s, seat) {
  const hand = s.hands[seat];
  const naturals = hand.filter((c) => !isKing(c));
  const pool = naturals.length ? naturals : hand;
  const needs = s.build.map((p) => p.length + 1);
  let best = null;
  for (const c of pool) {
    const r = rankNum(c);
    // Cards just above what the piles need will be wanted soon: keep them in hand.
    const soon = needs.some((n) => r >= n && r <= n + 2) ? -4 : 0;
    for (let p = 0; p < 4; p++) {
      const pile = s.discards[seat][p];
      const t = pile.at(-1);
      let v = soon + r * 0.3; // shed high cards first
      if (!t) v += 3 - pile.length;
      else if (rankNum(t) === r + 1) v += 10;
      else if (rankNum(t) === r) v += 7;
      else if (rankNum(t) < r) v -= 6; // buries a lower card
      else v -= 2 + Math.min(4, rankNum(t) - r);
      if (t && isKing(t)) v -= 8;
      if (!best || v > best.v) best = { v, card: c, pile: p };
    }
  }
  return { type: 'discard', card: best.card, pile: best.pile };
}

function decide(s, seat, level, rnd) {
  const plays = legalPlays(s, seat);
  const hand = s.hands[seat];
  const direct = plays.filter((p) => p.from === 'payoff');
  if (direct.length) {
    if (level === 'easy') return direct[0];
    return direct.find((p) => !feedsOpponent(s, seat, s.build[p.to].length + 1)) ?? direct[0];
  }
  if (level === 'easy') {
    const nat = plays.filter((p) => {
      const c = p.from === 'hand' ? p.card : s.discards[seat][p.index].at(-1);
      return !isKing(c);
    });
    if (nat.length && rnd() < 0.6) return nat[Math.floor(rnd() * nat.length)];
    if (!hand.length) return plays[0] ?? { type: 'end' };
    const pool = hand.filter((c) => !isKing(c));
    const from = pool.length ? pool : hand;
    return { type: 'discard', card: from[Math.floor(rnd() * from.length)], pile: Math.floor(rnd() * 4) };
  }
  const path = pathToPayoff(s, seat);
  if (path) return path;
  // Safe natural plays: discard piles first, then the hand.
  const cardOf = (p) => (p.from === 'hand' ? p.card : s.discards[seat][p.index].at(-1));
  const safe = plays.filter((p) => !isKing(cardOf(p)) && !feedsOpponent(s, seat, s.build[p.to].length + 1));
  const fromDisc = safe.find((p) => p.from === 'discard');
  if (fromDisc) return fromDisc;
  const fromHand = safe.filter((p) => p.from === 'hand').sort((a, b) => rankNum(a.card) - rankNum(b.card));
  if (fromHand.length) return fromHand[0];
  if (!hand.length) {
    // Nothing in hand to discard: a king that doesn't feed the opponent, or end the turn.
    return plays.find((p) => !feedsOpponent(s, seat, s.build[p.to].length + 1) && p.from !== 'hand') ?? { type: 'end' };
  }
  return chooseDiscard(s, seat);
}

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  if (!s || s.phase === 'over' || s.turn !== seat || !Array.isArray(s.hands?.[seat])) return null;
  try {
    return decide(s, seat, level, rnd);
  } catch {
    return defaultAction(s, seat);
  }
}
