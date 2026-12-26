// How the computer plays the cards.
//
// Normal: the opening lead follows the textbook (partner's suit, top of a sequence, ace from A-K, a
// singleton against a suit contract, fourth best from a long suit at notrumps; no leading away from an
// ace against a suit contract). After that it samples a few dozen layouts of the unseen cards that fit
// what it knows (voids shown and the points and lengths shown in the auction), plays every sensible card
// out against each layout with a quick rule-of-thumb play-out (draw trumps, cash sure winners, second
// hand low, third hand high, win as cheaply as possible, keep trumps), and picks the card that took the
// most tricks on average. Easy: leads aces or low from its longest suit, wins a trick when it can and
// otherwise plays low.
import { rankValue, newDeck } from '../_lib/cards.js';
import { shuffle } from '../_lib/rng.js';
import { team, partner, trumpOf, legalCards, winnerOf, hcp, isBid, bidStrain } from './core.js';
import { readAuction } from './bidding.js';

const rv = rankValue;
const byRankDesc = (a, b) => rv(b) - rv(a);
const RANKS = '23456789TJQKA';

// Does card a beat the card currently winning (w), with trumps `trump`?
const beats = (a, w, trump) => (a[1] === w[1] ? rv(a) > rv(w) : a[1] === trump);

// ---------- Easy ----------

function easyCard(hand, trick, trump, seat) {
  const legal = legalCards(hand, trick);
  if (legal.length === 1) return legal[0];
  const low = lowest(legal, trump);
  if (!trick.length) {
    const ace = legal.find((c) => c[0] === 'A' && c[1] !== trump);
    if (ace) return ace;
    const L = {};
    for (const c of legal) L[c[1]] = (L[c[1]] ?? 0) + 1;
    const suit = Object.keys(L).sort((a, b) => L[b] - L[a])[0];
    return legal.filter((c) => c[1] === suit).sort(byRankDesc).at(-1);
  }
  const w = trick.find((p) => p.seat === winnerOf(trick, trump ? trump.toUpperCase() : 'N'));
  if (team(w.seat) === team(seat)) return low;
  const win = legal.filter((c) => beats(c, w.card, trump)).sort((a, b) => cost(a, trump) - cost(b, trump));
  if (!win.length) return low;
  return trick.length === 3 ? win[0] : win.at(-1);
}

// Cheapest card to give up: not a trump if possible, the lowest rank.
function lowest(cards, trump) {
  return [...cards].sort((a, b) => ((a[1] === trump) - (b[1] === trump)) || rv(a) - rv(b))[0];
}
// Cost of winning with a card: same-suit cards before trumps, then by rank.
const cost = (c, trump) => (c[1] === trump ? 100 : 0) + rv(c);

// ---------- Opening lead ----------

export function openingLead(hand, contract, auction, seat) {
  const trump = trumpOf(contract.strain);
  const suitsBy = (pred) => new Set(auction.filter((a) => isBid(a.call) && pred(a.seat) && bidStrain(a.call) !== 'N').map((a) => bidStrain(a.call).toLowerCase()));
  const pSuits = suitsBy((s) => s === partner(seat));
  const oSuits = suitsBy((s) => team(s) !== team(seat));
  const trumps = trump ? hand.filter((c) => c[1] === trump).length : 0;
  let best = null, bestScore = -Infinity;
  for (const s of 'shdc') {
    const cs = hand.filter((c) => c[1] === s).sort(byRankDesc);
    if (!cs.length) continue;
    const r = cs.map((c) => c[0]).join('');
    const has = (x) => r.includes(x);
    const seq = cs.length >= 2 && 'AKQJT'.includes(cs[0][0]) && rv(cs[0]) - rv(cs[1]) === 1;
    let score = 0;
    if (pSuits.has(s)) score += 100;
    if (oSuits.has(s)) score -= trump ? 25 : 40;
    if (trump) {
      if (s === trump) score -= 30;
      if (has('A') && has('K')) score += 60;
      else if (seq) score += 40;
      if (s !== trump && cs.length === 1 && trumps >= 1 && trumps <= 3) score += 35;
      if (s !== trump && cs.length === 2 && !has('A') && !has('K') && !has('Q')) score += 8;
      if (has('A') && !has('K')) score -= 40;
      if (has('K') && !has('A') && !has('Q')) score -= 15;
      if (has('Q') && !has('K') && !has('J')) score -= 10;
      if (!/[AKQJ]/.test(r)) score += 12;
    } else {
      score += cs.length * 10 + hcp(cs) * 2 + (seq && cs.length >= 3 && rv(cs[1]) - rv(cs[2]) <= 2 ? 20 : 0);
      if (cs.length <= 2) score -= 20;
    }
    if (score > bestScore) { bestScore = score; best = cs; }
  }
  return leadFrom(best, !!trump, pSuits.has(best[0][1]));
}

function leadFrom(cs, suitContract, partnersSuit) {
  if (cs.length === 1) return cs[0];
  const r = cs.map((c) => c[0]).join('');
  if (r.startsWith('AK')) return cs[0];
  if ('KQJT'.includes(cs[0][0]) && rv(cs[0]) - rv(cs[1]) === 1) return cs[0]; // top of a sequence
  if (suitContract && r.startsWith('A')) return cs[0]; // don't underlead an ace
  if (cs.length === 2) return cs[0];
  const honour = /[AKQJ]/.test(r);
  if (!honour) return cs.length >= 4 && !suitContract ? cs[3] : cs[0];
  if (partnersSuit && cs.length === 3) return cs.at(-1);
  return cs.length >= 4 ? cs[3] : cs.at(-1);
}

// ---------- Monte Carlo play ----------

// A sure winner for the side of `p`: no opponent holds a higher card of the suit or can ruff it.
function sureWinner(c, h, p, trump) {
  for (const q of [(p + 1) % 4, (p + 3) % 4]) {
    let hasSuit = false, hasTrump = false;
    for (const x of h[q]) {
      if (x[1] === c[1]) { hasSuit = true; if (rv(x) > rv(c)) return false; }
      if (x[1] === trump) hasTrump = true;
    }
    if (!hasSuit && hasTrump && c[1] !== trump) return false;
  }
  return true;
}

// Can seat q, following the trick led with `led`, beat card w?
function canBeat(h, q, led, w, trump) {
  const hand = h[q];
  let follows = false;
  for (const x of hand) if (x[1] === led) { follows = true; break; }
  for (const x of hand) {
    if (follows && x[1] !== led) continue;
    if (beats(x, w, trump)) return true;
  }
  return false;
}

// A quick, fully informed rule-of-thumb choice used in the play-outs.
function greedy(h, trick, p, trump, declTeam) {
  const hand = h[p];
  const legal = legalCards(hand, trick);
  if (legal.length === 1) return legal[0];
  if (!trick.length) {
    const opp = [(p + 1) % 4, (p + 3) % 4];
    if (trump && team(p) === declTeam && opp.some((q) => h[q].some((x) => x[1] === trump))) {
      const tr = hand.filter((x) => x[1] === trump).sort(byRankDesc);
      if (tr.length && sureWinner(tr[0], h, p, trump)) return tr[0];
      const pt = h[(p + 2) % 4].filter((x) => x[1] === trump).sort(byRankDesc);
      if (tr.length && pt.length && sureWinner(pt[0], h, (p + 2) % 4, trump)) return tr.at(-1);
    }
    let win = null, winLen = -Infinity;
    for (const c of hand) {
      if (!sureWinner(c, h, p, trump)) continue;
      const len = hand.filter((x) => x[1] === c[1]).length + (c[1] === trump ? -5 : 0);
      if (len > winLen || (len === winLen && rv(c) > rv(win))) { win = c; winLen = len; }
    }
    if (win) return win;
    const pa = (p + 2) % 4;
    for (const c of h[pa]) {
      if (sureWinner(c, h, pa, trump)) {
        const mine = hand.filter((x) => x[1] === c[1]);
        if (mine.length) return lowest(mine, trump);
      }
    }
    const L = {};
    for (const c of hand) if (c[1] !== trump) L[c[1]] = (L[c[1]] ?? 0) + 1;
    const suits = Object.keys(L);
    if (!suits.length) return lowest(hand, null);
    const s = suits.sort((a, b) => L[b] - L[a])[0];
    return lowest(hand.filter((x) => x[1] === s), trump);
  }
  const led = trick[0].card[1];
  let w = trick[0];
  for (const t of trick.slice(1)) if (beats(t.card, w.card, trump)) w = t;
  const later = [];
  for (let k = 1; k < 4 - trick.length; k++) later.push((p + k) % 4);
  const laterOpps = later.filter((q) => team(q) !== team(p));
  const holds = (card) => !laterOpps.some((q) => canBeat(h, q, led, card, trump));
  if (team(w.seat) === team(p)) {
    if (holds(w.card)) return lowest(legal, trump);
    let best = null;
    for (const c of legal) if (beats(c, w.card, trump) && holds(c) && (!best || cost(c, trump) < cost(best, trump))) best = c;
    return best ?? lowest(legal, trump);
  }
  let best = null;
  for (const c of legal) if (beats(c, w.card, trump) && holds(c) && (!best || cost(c, trump) < cost(best, trump))) best = c;
  return best ?? lowest(legal, trump);
}

// Play out the rest of the deal from this position after `card`; returns tricks won by `side`.
function rollout(hands, trick, toPlay, card, trump, declTeam, side) {
  const h = hands.map((x) => x.slice());
  let tr = trick.slice();
  let p = toPlay, won = 0, c = card;
  for (;;) {
    const hand = h[p];
    hand.splice(hand.indexOf(c), 1);
    tr.push({ seat: p, card: c });
    if (tr.length === 4) {
      let w = tr[0];
      for (const t of tr.slice(1)) if (beats(t.card, w.card, trump)) w = t;
      if (team(w.seat) === side) won++;
      tr = [];
      p = w.seat;
      if (!h[p].length) return won;
    } else p = (p + 1) % 4;
    c = greedy(h, tr, p, trump, declTeam);
  }
}

// Representatives of the legal cards: touching cards (no unplayed card of the suit between them held
// elsewhere) are worth the same, so only one of each run is tried.
function candidates(hand, legal, gone, leading) {
  const out = [];
  for (const s of 'shdc') {
    const cs = legal.filter((c) => c[1] === s).sort(byRankDesc);
    let run = [];
    for (const c of cs) {
      if (run.length) {
        const hi = rv(run.at(-1));
        let touching = true;
        for (let r = rv(c) + 1; r < hi; r++) {
          const x = RANKS[r - 2] + s;
          if (!hand.includes(x) && !gone.has(x)) { touching = false; break; }
        }
        if (!touching) { out.push(leading ? run[0] : run.at(-1)); run = []; }
      }
      run.push(c);
    }
    if (run.length) out.push(leading ? run[0] : run.at(-1));
  }
  return out;
}

// Deal the unseen cards to the two hidden seats, respecting known voids.
function dealHidden(unseen, hidden, counts, voids, rs) {
  const [a, b] = hidden;
  const fa = [], fb = [], free = [];
  for (const c of unseen) {
    const va = voids[a].has(c[1]), vb = voids[b].has(c[1]);
    if (va && !vb) fb.push(c); else if (vb && !va) fa.push(c); else free.push(c);
  }
  if (fa.length > counts[a] || fb.length > counts[b]) { // inconsistent: ignore voids
    const all = shuffle(rs, unseen.slice());
    return { [a]: all.slice(0, counts[a]), [b]: all.slice(counts[a]) };
  }
  shuffle(rs, free);
  const na = counts[a] - fa.length;
  return { [a]: fa.concat(free.slice(0, na)), [b]: fb.concat(free.slice(na)) };
}

export function mcCard(view, seat, { samples = 40, timeMs = 250 } = {}) {
  const c = view.contract;
  const trump = trumpOf(c.strain);
  const decl = c.declarer, dummy = partner(decl), declTeam = team(decl);
  const toPlay = view.toPlay;
  const playHand = toPlay === seat ? view.hands[seat] : view.dummyCards;
  const legal = legalCards(playHand, view.trick);
  if (legal.length === 1) return legal[0];
  const tricks = [...(view.played ?? []), { cards: view.trick }];
  const gone = new Set();
  const voids = [0, 1, 2, 3].map(() => new Set());
  const playedBy = [[], [], [], []];
  for (const t of tricks) {
    if (!t.cards.length) continue;
    const led = t.cards[0].card[1];
    for (const p of t.cards) {
      gone.add(p.card);
      playedBy[p.seat].push(p.card);
      if (p.card[1] !== led) voids[p.seat].add(led);
    }
  }
  const leading = view.trick.length === 0;
  const cands = candidates(playHand, legal, gone, leading);
  if (cands.length === 1) return cands[0];
  const known = { [seat]: view.hands[seat], [dummy]: view.dummyCards ?? [] };
  const hidden = [0, 1, 2, 3].filter((i) => i !== seat && i !== dummy);
  const counts = {};
  for (const i of hidden) counts[i] = typeof view.hands[i] === 'number' ? view.hands[i] : view.hands[i].length;
  const seen = new Set([...known[seat], ...known[dummy], ...gone]);
  const unseen = newDeck().filter((x) => !seen.has(x));
  const info = readAuction(view.auction ?? []);
  const rs = { seed: ((view.moves ?? 0) * 7919 + seat * 104729 + (view.dealNo ?? 0) * 15485863 + 12345) >>> 0 };
  const fits = (i, cards) => {
    const all = cards.concat(playedBy[i]);
    const p = hcp(all);
    if (p < info[i].min - 1 || p > info[i].max + 1) return false;
    for (const x of 'SHDC') if (info[i].len[x] && all.filter((k) => k[1] === x.toLowerCase()).length < info[i].len[x]) return false;
    return true;
  };
  const totals = new Map(cands.map((k) => [k, 0]));
  const start = Date.now();
  let n = 0;
  for (; n < samples; n++) {
    if (n >= 6 && Date.now() - start > timeMs) break;
    let d = null;
    for (let tries = 0; tries < 20; tries++) {
      d = dealHidden(unseen, hidden, counts, voids, rs);
      if (hidden.every((i) => fits(i, d[i]))) break;
    }
    const hands = [0, 1, 2, 3].map((i) => (known[i] ?? d[i]).slice());
    for (const k of cands) totals.set(k, totals.get(k) + rollout(hands, view.trick, toPlay, k, trump, declTeam, team(seat)));
  }
  // Best average; among near-equal cards prefer the cheapest (or, leading, the textbook choice).
  let best = null, bestV = -Infinity;
  const pref = (k) => (leading ? -rv(k) * 0.001 : cost(k, trump) * 0.001);
  for (const k of cands) {
    const v = totals.get(k) / Math.max(1, n) - pref(k) * 0.01;
    if (v > bestV) { bestV = v; best = k; }
  }

  return best;
}

export function chooseCard(view, seat, level = 'normal', opts = {}) {
  const c = view.contract;
  const trump = trumpOf(c.strain);
  const hand = view.toPlay === seat ? view.hands[seat] : view.dummyCards;
  const legal = legalCards(hand, view.trick);
  if (legal.length === 1) return legal[0];
  if (level === 'easy') return easyCard(hand, view.trick, trump, view.toPlay);
  if (!view.played?.length && !view.trick.length) return openingLead(hand, c, view.auction ?? [], seat);
  return mcCard(view, seat, opts);
}
