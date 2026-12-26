// Gin Rummy for 2 players. Pure functions shared by the server and the browser.
//
// 10 cards each; the next card is turned up to start the discard pile. On the first turn the non-dealer
// may take the upcard, then the dealer; if both pass, the non-dealer draws from the stock. Each turn: draw
// (stock or discard pile), then discard (not the card just taken from the discard pile). Melds are sets
// (3-4 of a rank) and runs (3+ in a suit, ace low). Unmelded cards are deadwood (ace 1, pictures 10).
// With 10 or less deadwood you may knock (discard face down). Gin (no deadwood) scores 25 plus the
// opponent's deadwood. After a knock the opponent lays off cards on the knocker's melds (done for them,
// as well as possible); the knocker scores the difference, or an undercut gives the opponent 25 plus the
// difference. If only 2 stock cards are left and nobody knocks, the hand is a draw. Game to 100 (or 50):
// the winner adds 100, and each player adds 25 per hand won.
import { newSeed, shuffle } from '../_lib/rng.js';
import { newDeck } from '../_lib/cards.js';
import { removeCard } from '../_lib/tricks.js';

export const RANKS = 'A23456789TJQK';
export const rankIdx = (c) => RANKS.indexOf(c[0]);
export const cardValue = (c) => Math.min(rankIdx(c) + 1, 10);
export const deadValue = (cards) => cards.reduce((a, c) => a + cardValue(c), 0);
export const GIN_BONUS = 25, UNDERCUT_BONUS = 25, GAME_BONUS = 100, BOX_BONUS = 25;

// ---------- melds ----------

// Every meld in `pool` that contains card c (pool includes c).
function meldsWith(c, pool) {
  const out = [];
  const same = pool.filter((x) => x[0] === c[0] && x !== c);
  for (let i = 0; i < same.length; i++) for (let j = i + 1; j < same.length; j++) out.push([c, same[i], same[j]]);
  if (same.length === 3) out.push([c, ...same]);
  const has = new Map(pool.filter((x) => x[1] === c[1]).map((x) => [rankIdx(x), x]));
  const r = rankIdx(c);
  let lo = r, hi = r;
  while (has.has(lo - 1)) lo--;
  while (has.has(hi + 1)) hi++;
  for (let a = lo; a <= r; a++) for (let b = Math.max(r, a + 2); b <= hi; b++) {
    const run = [];
    for (let k = a; k <= b; k++) run.push(has.get(k));
    out.push(run);
  }
  return out;
}

// Calls fn(melds, dead) for every way of splitting cards into melds and deadwood.
// bound(deadSoFar) may return true to prune.
function arrangements(cards, fn, bound = () => false) {
  const rec = (rest, melds, dead) => {
    if (bound(dead)) return;
    if (!rest.length) return fn(melds, dead);
    const c = rest[0];
    for (const m of meldsWith(c, rest)) rec(rest.filter((x) => !m.includes(x)), [...melds, m], dead);
    rec(rest.slice(1), melds, [...dead, c]);
  };
  rec(cards, [], []);
}

const sortRun = (m) => [...m].sort((a, b) => rankIdx(a) - rankIdx(b));
export const isRun = (m) => m.length >= 3 && m.every((x) => x[1] === m[0][1]) && m[0][0] !== m[1][0];

// The arrangement with the least deadwood: { melds, dead, deadwood }.
export function bestMelds(cards) {
  let best = { melds: [], dead: cards.slice(), deadwood: deadValue(cards) };
  arrangements(cards, (melds, dead) => {
    const d = deadValue(dead);
    if (d < best.deadwood || (d === best.deadwood && melds.length < best.melds.length)) best = { melds: melds.map(sortRun), dead, deadwood: d };
  }, (dead) => deadValue(dead) > best.deadwood);
  return best;
}
export const deadwoodOf = (cards) => bestMelds(cards).deadwood;

// Lay off as much of `dead` as possible on the knocker's melds. Runs first (an extended run may take more
// cards; a card added to a set never helps anything else), so this greedy order is optimal.
export function layOff(knockerMelds, dead) {
  const melds = knockerMelds.map((m) => m.slice());
  let rest = dead.slice();
  const laid = [];
  for (;;) {
    let moved = false;
    for (const c of rest) {
      const i = melds.findIndex((m) => isRun(m) && m[0][1] === c[1] && (rankIdx(c) === rankIdx(m[0]) - 1 || rankIdx(c) === rankIdx(m.at(-1)) + 1));
      if (i >= 0) { melds[i] = sortRun([...melds[i], c]); laid.push({ card: c, meld: i }); rest = rest.filter((x) => x !== c); moved = true; break; }
    }
    if (moved) continue;
    for (const c of rest) {
      const i = melds.findIndex((m) => !isRun(m) && m[0][0] === c[0] && m.length < 4);
      if (i >= 0) { melds[i] = [...melds[i], c]; laid.push({ card: c, meld: i }); rest = rest.filter((x) => x !== c); moved = true; break; }
    }
    if (!moved) break;
  }
  return { laid, dead: rest, melds };
}

// The defender's best arrangement once layoffs are counted: { melds, dead, deadwood, laid }.
export function defend(cards, knockerMelds) {
  let best = null;
  arrangements(cards, (melds, dead) => {
    const lo = layOff(knockerMelds, dead);
    const d = deadValue(lo.dead);
    if (!best || d < best.deadwood) best = { melds: melds.map(sortRun), dead: lo.dead, deadwood: d, laid: lo.laid };
  });
  return best;
}

// ---------- game ----------

export function createGame(players = 2, { target = 100, seed = newSeed() } = {}) {
  if (players !== 2) throw new Error('Gin Rummy is a 2-player game');
  const s = { players, target, seed, hand: 0, dealer: 1, phase: 'offer', hands: [[], []], stock: [], discard: [], turn: 0,
    passes: 0, stockOnly: false, taken: null, picked: [[], []], scores: [0, 0], handsWon: [0, 0], history: [],
    moves: 0, last: null, lastHand: null, resigned: [false, false], result: null };
  startHand(s);
  return s;
}

function startHand(s) {
  s.hand++;
  s.dealer = 1 - s.dealer;
  const deck = shuffle(s, newDeck());
  s.hands = [deck.splice(-10), deck.splice(-10)];
  s.discard = [deck.pop()];
  s.stock = deck;
  s.phase = 'offer';
  s.turn = 1 - s.dealer;
  s.passes = 0;
  s.stockOnly = false;
  s.taken = null;
  s.picked = [[], []];
}

export function legalActions(s, seat) {
  if (s.phase === 'over' || s.turn !== seat) return [];
  if (s.phase === 'offer') return [{ type: 'draw', from: 'discard' }, { type: 'pass' }];
  if (s.phase === 'draw') return s.stockOnly ? [{ type: 'draw', from: 'stock' }] : [{ type: 'draw', from: 'stock' }, { type: 'draw', from: 'discard' }];
  const out = [];
  for (const card of s.hands[seat]) {
    if (card === s.taken) continue;
    out.push({ type: 'discard', card });
    if (deadwoodOf(s.hands[seat].filter((x) => x !== card)) <= 10) out.push({ type: 'knock', card });
  }
  return out;
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (seat !== 0 && seat !== 1) return fail('Not a player');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    s.resigned[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    finish(s, 1 - seat);
    return { ok: true, state: s };
  }
  if (seat !== s.turn) return fail('It is not your turn');
  const other = 1 - seat;
  switch (action.type) {
    case 'pass': {
      if (s.phase !== 'offer') return fail('You can only pass on the first upcard');
      s.moves++;
      s.last = { seat, type: 'pass' };
      s.passes++;
      if (s.passes === 1) { s.turn = other; return { ok: true, state: s }; }
      s.phase = 'draw'; s.stockOnly = true; s.turn = 1 - s.dealer;
      return { ok: true, state: s };
    }
    case 'draw': {
      if (s.phase !== 'offer' && s.phase !== 'draw') return fail('You have already drawn: discard a card');
      const from = action.from;
      if (from === 'discard') {
        if (s.stockOnly) return fail('Both players passed the upcard: draw from the stock');
        if (!s.discard.length) return fail('The discard pile is empty');
        const c = s.discard.pop();
        s.hands[seat].push(c);
        s.taken = c;
        s.picked[seat].push(c);
        s.last = { seat, type: 'draw', from, card: c };
      } else if (from === 'stock') {
        if (s.phase === 'offer') return fail('Take the upcard or pass');
        if (!s.stock.length) return fail('The stock is empty');
        s.hands[seat].push(s.stock.pop());
        s.taken = null;
        s.last = { seat, type: 'draw', from };
      } else return fail('Draw from the stock or the discard pile');
      s.phase = 'discard';
      s.stockOnly = false;
      s.moves++;
      return { ok: true, state: s };
    }
    case 'discard':
    case 'knock': {
      if (s.phase !== 'discard') return fail('Draw a card first');
      const c = action.card;
      if (!s.hands[seat].includes(c)) return fail('That card is not in your hand');
      if (c === s.taken) return fail("You can't discard the card you just took from the discard pile");
      const rest = s.hands[seat].filter((x) => x !== c);
      if (action.type === 'knock') {
        const dw = deadwoodOf(rest);
        if (dw > 10) return fail(`You need 10 or less deadwood to knock (you would have ${dw})`);
        s.hands[seat] = rest;
        s.moves++;
        s.last = { seat, type: 'knock', gin: dw === 0 };
        endHand(s, seat, c);
        return { ok: true, state: s };
      }
      removeCard(s.hands[seat], c);
      s.discard.push(c);
      s.taken = null;
      s.moves++;
      s.last = { seat, type: 'discard', card: c };
      if (s.stock.length <= 2) { endHand(s, null, null); return { ok: true, state: s }; }
      s.phase = 'draw';
      s.turn = other;
      return { ok: true, state: s };
    }
    default: return fail('Unknown action');
  }
}

// Score a knock. Exported for tests: { how, winner, points, knocker: {...}, defender: {...} }.
export function scoreKnock(knockerCards, defenderCards) {
  const k = bestMelds(knockerCards);
  if (k.deadwood === 0) {
    const d = bestMelds(defenderCards);
    return { how: 'gin', winner: 'knocker', points: GIN_BONUS + d.deadwood, knocker: k, defender: { ...d, laid: [] } };
  }
  const d = defend(defenderCards, k.melds);
  if (d.deadwood <= k.deadwood) return { how: 'undercut', winner: 'defender', points: UNDERCUT_BONUS + k.deadwood - d.deadwood, knocker: k, defender: d };
  return { how: 'knock', winner: 'knocker', points: d.deadwood - k.deadwood, knocker: k, defender: d };
}

function endHand(s, knocker, knockCard) {
  const entry = { hand: s.hand, dealer: s.dealer, knocker, knockCard, hands: s.hands.map((h) => h.slice()) };
  if (knocker === null) {
    Object.assign(entry, { how: 'draw', winner: null, points: 0 });
  } else {
    const d = 1 - knocker;
    const r = scoreKnock(s.hands[knocker], s.hands[d]);
    const winner = r.winner === 'knocker' ? knocker : d;
    s.scores[winner] += r.points;
    s.handsWon[winner]++;
    Object.assign(entry, { how: r.how, winner, points: r.points,
      melds: { [knocker]: r.knocker.melds, [d]: r.defender.melds },
      dead: { [knocker]: r.knocker.dead, [d]: r.defender.dead },
      deadwood: { [knocker]: r.knocker.deadwood, [d]: r.defender.deadwood },
      laid: r.defender.laid });
  }
  s.lastHand = entry;
  s.history.push({ hand: s.hand, how: entry.how, winner: entry.winner, points: entry.points });
  if (s.scores.some((x) => x >= s.target)) return finish(s, s.scores[0] >= s.target ? 0 : 1);
  if (s.hand >= 60) return finish(s, s.scores[0] === s.scores[1] ? null : s.scores[0] > s.scores[1] ? 0 : 1); // safety stop
  startHand(s);
}

// Final totals: points + game bonus to the winner + a box bonus per hand won.
export function totals(s, winner) {
  return [0, 1].map((i) => s.scores[i] + (i === winner ? GAME_BONUS : 0) + BOX_BONUS * s.handsWon[i]);
}

function finish(s, winner) {
  s.phase = 'over';
  s.turn = null;
  const tot = totals(s, winner);
  const place = (i) => (winner === null ? 1 : i === winner ? 1 : 2);
  const order = [0, 1].sort((a, b) => place(a) - place(b) || a - b);
  const ranking = order.map((seat) => ({ seat, place: place(seat), score: tot[seat], resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'left' : `${s.scores[seat]} points${seat === winner ? ` + ${GAME_BONUS} game` : ''} + ${s.handsWon[seat]}×${BOX_BONUS} boxes = ${tot[seat]}` }));
  s.totals = tot;
  s.result = { winners: winner === null ? [0, 1] : [winner], ranking, draw: winner === null };
}

// A safe move for a timed-out turn: pass the upcard, draw from the stock, discard the highest deadwood card.
export function defaultAction(s, seat) {
  if (s.phase === 'offer') return { type: 'pass' };
  if (s.phase === 'draw') return { type: 'draw', from: 'stock' };
  const opts = s.hands[seat].filter((c) => c !== s.taken);
  let best = opts[0], bestD = Infinity;
  for (const c of opts) {
    const d = deadwoodOf(s.hands[seat].filter((x) => x !== c)) * 100 - cardValue(c);
    if (d < bestD) { bestD = d; best = c; }
  }
  return { type: 'discard', card: best };
}

export function viewFor(s, seat) {
  return { ...s, seed: undefined, stock: undefined, stockLeft: s.stock.length,
    hands: s.hands.map((h, i) => (i === seat || s.phase === 'over' ? h : h.length)) };
}
