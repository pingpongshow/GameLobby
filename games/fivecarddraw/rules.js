// No-limit Five-Card Draw for 2-6 players with play chips. Pure functions shared by the server and the browser.
//
// Each hand: small and big blind (rising like Hold'em's), five private cards each, a betting round, one draw
// (each player still in throws away 0-3 cards, or 4 if the card they keep is an ace, which is shown), a second
// betting round, then showdown. Actions: fold, check, call, raise { to: total bet this round }, allin, and
// draw { cards: [cards to throw away] }. Side pots are built from what each player put in. The game ends
// when one player has every chip, or after the chosen number of hands (most chips wins).
import { newSeed, shuffle } from '../_lib/rng.js';
import { newDeck } from '../_lib/cards.js';
import { bestHand } from '../holdem/hands.js';

export const ROUNDS = ['first', 'draw', 'second'];
export const MAX_DRAW = 3; // or 4 when the one card kept is an ace

export function createGame(players = 2, { chips = 1000, bigBlind = 20, blindsEvery = 10, hands = 0, seed = newSeed() } = {}) {
  if (players < 2 || players > 6) throw new Error('Five-Card Draw takes 2-6 players');
  const s = {
    players, seed, startChips: chips, baseBlind: bigBlind, blindsEvery, handsLimit: hands,
    chips: Array(players).fill(chips), out: Array(players).fill(false), resigned: Array(players).fill(false),
    bustedAt: Array(players).fill(0),
    phase: 'play', hand: 0, button: -1, sb: 0, bb: 0, street: 'first', deck: [], muck: [],
    cards: Array(players).fill(null), drew: Array(players).fill(null), shownAce: Array(players).fill(null),
    inHand: [], folded: [], allIn: [], bet: [], committed: [], acted: [],
    toAct: null, currentBet: 0, minRaise: 0, moves: 0, last: null, log: [], lastHand: null, result: null,
  };
  startHand(s);
  return s;
}

const nextSeat = (s, from, ok) => {
  for (let k = 1; k <= s.players; k++) { const i = (from + k) % s.players; if (ok(i)) return i; }
  return -1;
};
export const canAct = (s, i) => s.inHand[i] && !s.folded[i] && !s.allIn[i];
const isLive = (s, i) => s.inHand[i] && !s.folded[i];
const live = (s) => [...Array(s.players).keys()].filter((i) => isLive(s, i));
export const potTotal = (s) => s.committed.reduce((a, b) => a + b, 0);

function startHand(s) {
  const alive = [...Array(s.players).keys()].filter((i) => !s.out[i] && s.chips[i] > 0);
  if (alive.length < 2 || (s.handsLimit && s.hand >= s.handsLimit)) return finish(s);
  s.hand++;
  const level = s.blindsEvery ? Math.floor((s.hand - 1) / s.blindsEvery) : 0;
  s.bb = s.baseBlind * 2 ** level;
  s.sb = s.bb / 2;
  const n = s.players;
  s.inHand = Array.from({ length: n }, (_, i) => alive.includes(i));
  s.folded = Array(n).fill(false);
  s.allIn = Array(n).fill(false);
  s.bet = Array(n).fill(0);
  s.committed = Array(n).fill(0);
  s.acted = Array(n).fill(false);
  s.drew = Array(n).fill(null);
  s.shownAce = Array(n).fill(null);
  s.street = 'first';
  s.log = [];
  s.muck = [];
  s.button = nextSeat(s, s.button < 0 ? n - 1 : s.button, (i) => s.inHand[i]);
  s.deck = shuffle(s, newDeck());
  s.cards = Array(n).fill(null);
  for (const i of alive) s.cards[i] = [];
  for (let r = 0; r < 5; r++) for (let k = 1; k <= n; k++) { const i = (s.button + k) % n; if (s.inHand[i]) s.cards[i].push(s.deck.pop()); }
  // Heads-up: the button posts the small blind and acts first before the draw.
  const headsUp = alive.length === 2;
  const sbSeat = headsUp ? s.button : nextSeat(s, s.button, (i) => s.inHand[i]);
  const bbSeat = nextSeat(s, sbSeat, (i) => s.inHand[i]);
  post(s, sbSeat, s.sb);
  post(s, bbSeat, s.bb);
  s.blindSeats = [sbSeat, bbSeat];
  s.log.push({ seat: sbSeat, type: 'sb', amount: s.bet[sbSeat] }, { seat: bbSeat, type: 'bb', amount: s.bet[bbSeat] });
  s.currentBet = Math.max(...s.bet);
  s.minRaise = s.bb;
  s.toAct = nextSeat(s, bbSeat, (i) => canAct(s, i));
  if (s.toAct < 0 || !needsAction(s)) startDraw(s);
}

function post(s, i, amount) {
  const put = Math.min(amount, s.chips[i]);
  s.chips[i] -= put;
  s.bet[i] += put;
  s.committed[i] += put;
  if (s.chips[i] === 0) s.allIn[i] = true;
  return put;
}

// Someone still has to act this betting round.
function needsAction(s) {
  const can = [...Array(s.players).keys()].filter((i) => canAct(s, i));
  if (!can.length) return false;
  if (can.length === 1 && s.bet[can[0]] >= s.currentBet) return false; // nobody left to bet against
  return can.some((i) => !s.acted[i] || s.bet[i] < s.currentBet);
}

// The most cards this hand may throw away: 3, or 4 if it holds an ace to keep.
export const maxDiscard = (hand) => (hand.some((c) => c[0] === 'A') ? 4 : MAX_DRAW);

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.toAct !== seat) return [];
  if (s.street === 'draw') return [{ type: 'draw', max: maxDiscard(s.cards[seat]) }];
  const toCall = s.currentBet - s.bet[seat];
  const out = [{ type: 'fold' }];
  out.push(toCall > 0 ? { type: 'call' } : { type: 'check' });
  const max = s.bet[seat] + s.chips[seat];
  const minTo = Math.min(max, s.currentBet + s.minRaise);
  if (max > s.currentBet) out.push({ type: 'raise', to: minTo, min: minTo, max });
  return out;
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail('Bad seat');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    if (s.resigned[seat]) return fail('You have already left');
    s.resigned[seat] = true;
    s.out[seat] = true;
    s.bustedAt[seat] = 0;
    s.moves++;
    s.last = { seat, type: 'resign' };
    if (isLive(s, seat)) {
      s.folded[seat] = true;
      s.muck.push(...s.cards[seat]);
      s.log.push({ seat, type: 'fold' });
      if (s.street === 'draw') afterDraw(s, seat, s.toAct === seat);
      else afterAction(s, seat, s.toAct === seat);
    }
    return { ok: true, state: s };
  }
  if (seat !== s.toAct) return fail('It is not your turn');
  if (s.street === 'draw') {
    if (action.type !== 'draw') return fail('Choose the cards to throw away, then draw');
    const throwAway = action.cards ?? [];
    if (!Array.isArray(throwAway) || throwAway.some((c) => typeof c !== 'string')) return fail('Bad cards');
    if (new Set(throwAway).size !== throwAway.length) return fail('Each card only once');
    const hand = s.cards[seat];
    if (throwAway.some((c) => !hand.includes(c))) return fail('That card is not in your hand');
    const keep = hand.filter((c) => !throwAway.includes(c));
    if (throwAway.length > 4) return fail('You can throw away at most 3 cards (4 if you keep an ace)');
    if (throwAway.length === 4 && keep[0][0] !== 'A') return fail('You can only throw away 4 if the card you keep is an ace');
    for (let k = 0; k < throwAway.length; k++) {
      if (!s.deck.length) { s.deck = shuffle(s, s.muck); s.muck = []; s.log.push({ type: 'reshuffle' }); }
      keep.push(s.deck.pop());
    }
    s.muck.push(...throwAway);
    s.cards[seat] = keep;
    s.drew[seat] = throwAway.length;
    if (throwAway.length === 4) s.shownAce[seat] = hand.find((c) => !throwAway.includes(c));
    s.moves++;
    const entry = { seat, type: 'draw', count: throwAway.length, ace: s.shownAce[seat] ?? undefined };
    s.log.push(entry);
    s.last = { ...entry, street: 'draw' };
    afterDraw(s, seat, true);
    return { ok: true, state: s };
  }
  const toCall = s.currentBet - s.bet[seat];
  let type = action.type;
  let to = action.to;
  if (type === 'allin') { to = s.bet[seat] + s.chips[seat]; type = to > s.currentBet ? 'raise' : 'call'; }
  switch (type) {
    case 'fold':
      s.folded[seat] = true;
      s.muck.push(...s.cards[seat]);
      break;
    case 'check':
      if (toCall > 0) return fail(`You need to call ${toCall} or fold`);
      break;
    case 'call':
      if (toCall <= 0) return fail('There is nothing to call: check instead');
      post(s, seat, toCall);
      break;
    case 'raise': {
      const max = s.bet[seat] + s.chips[seat];
      if (!Number.isInteger(to) || to <= s.currentBet) return fail('A raise must be above the current bet');
      if (to > max) return fail('You do not have that many chips');
      const allIn = to === max;
      if (to - s.currentBet < s.minRaise && !allIn) return fail(`The smallest raise is to ${s.currentBet + s.minRaise}`);
      if (to - s.currentBet >= s.minRaise) s.minRaise = to - s.currentBet;
      s.currentBet = to;
      post(s, seat, to - s.bet[seat]);
      for (let i = 0; i < s.players; i++) if (i !== seat) s.acted[i] = false;
      break;
    }
    default: return fail(action.type === 'draw' ? 'It is not time to draw' : 'Unknown action');
  }
  s.acted[seat] = true;
  s.moves++;
  const entry = { seat, type, amount: type === 'raise' || type === 'call' ? s.bet[seat] : undefined, allIn: s.allIn[seat] };
  s.log.push(entry);
  s.last = { ...entry, street: s.street };
  afterAction(s, seat, true);
  return { ok: true, state: s };
}

// After someone bets (or folds out of turn): end the hand, the round, or pass the turn on.
function afterAction(s, seat, wasTurn) {
  const remaining = live(s);
  if (remaining.length === 1) return awardUncontested(s, remaining[0]);
  if (!needsAction(s)) return s.street === 'first' ? startDraw(s) : showdown(s);
  if (wasTurn || !canAct(s, s.toAct)) {
    s.toAct = nextSeat(s, seat, (i) => canAct(s, i) && (!s.acted[i] || s.bet[i] < s.currentBet));
  }
}

// The draw: every player still in (all-in players too) draws once, starting left of the button.
function startDraw(s) {
  s.street = 'draw';
  s.bet = Array(s.players).fill(0);
  s.acted = Array(s.players).fill(false);
  s.currentBet = 0;
  s.log.push({ type: 'street', street: 'draw' });
  s.toAct = nextSeat(s, s.button, (i) => isLive(s, i));
}

function afterDraw(s, seat, wasTurn) {
  const remaining = live(s);
  if (remaining.length === 1) return awardUncontested(s, remaining[0]);
  if (!wasTurn) return;
  // Draws go round in order from the button, so anyone still to draw comes later.
  const next = nextSeat(s, seat, (i) => isLive(s, i) && s.drew[i] === null);
  if (next >= 0) { s.toAct = next; return; }
  s.street = 'second';
  s.minRaise = s.bb;
  s.log.push({ type: 'street', street: 'second' });
  if (!needsAction(s)) return showdown(s);
  s.toAct = nextSeat(s, s.button, (i) => canAct(s, i));
}

function awardUncontested(s, winner) {
  const pot = potTotal(s);
  s.chips[winner] += pot;
  endHand(s, { hand: s.hand, showdown: false, pots: [{ amount: pot, winners: [winner] }], shown: {}, net: netOf(s, { [winner]: pot }) });
}

function netOf(s, won) {
  const net = {};
  for (let i = 0; i < s.players; i++) if (s.inHand[i]) net[i] = (won[i] ?? 0) - s.committed[i];
  return net;
}

// Main and side pots from what each player put in; each goes to the best hand among those who covered it.
export function splitPots(committed, contenders, scoreOf, oddOrder) {
  const levels = [...new Set(committed.filter((c) => c > 0))].sort((a, b) => a - b);
  const pots = [];
  let prev = 0, carry = 0;
  for (const lv of levels) {
    let amount = carry;
    for (const c of committed) amount += Math.max(0, Math.min(c, lv) - prev);
    const eligible = contenders.filter((i) => committed[i] >= lv);
    prev = lv;
    if (!eligible.length) { carry = amount; continue; }
    carry = 0;
    const below = pots.at(-1);
    if (below && below.eligible.join() === eligible.join()) { below.amount += amount; continue; }
    const top = Math.max(...eligible.map(scoreOf));
    pots.push({ amount, winners: eligible.filter((i) => scoreOf(i) === top), eligible });
  }
  if (carry && pots.length) pots[pots.length - 1].amount += carry;
  const won = {};
  for (const p of pots) {
    const share = Math.floor(p.amount / p.winners.length);
    let odd = p.amount - share * p.winners.length;
    for (const w of [...p.winners].sort((a, b) => oddOrder(a) - oddOrder(b))) {
      const x = share + (odd > 0 ? 1 : 0);
      if (odd > 0) odd--;
      won[w] = (won[w] ?? 0) + x;
    }
  }
  return { pots, won };
}

function showdown(s) {
  const contenders = live(s);
  const best = {};
  for (const i of contenders) best[i] = bestHand(s.cards[i]);
  const committed = s.committed.map((c, i) => (s.inHand[i] ? c : 0));
  // Odd chips go to the first winner after the button.
  const { pots, won } = splitPots(committed, contenders, (i) => best[i].score, (i) => (i - s.button - 1 + s.players) % s.players);
  for (const [w, x] of Object.entries(won)) s.chips[w] += x;
  const shown = {};
  for (const i of contenders) shown[i] = { cards: s.cards[i], hand: best[i].name, drew: s.drew[i] };
  endHand(s, { hand: s.hand, showdown: true, pots: pots.map(({ amount, winners }) => ({ amount, winners, hand: best[winners[0]].name })), shown, net: netOf(s, won) });
}

function endHand(s, summary) {
  s.lastHand = { ...summary, log: s.log };
  s.toAct = null;
  s.bet = Array(s.players).fill(0);
  s.committed = Array(s.players).fill(0);
  for (let i = 0; i < s.players; i++) {
    if (!s.out[i] && s.chips[i] === 0) { s.out[i] = true; s.bustedAt[i] = s.hand; }
  }
  startHand(s);
}

function finish(s) {
  s.phase = 'over';
  s.toAct = null;
  const seats = [...Array(s.players).keys()];
  // Still in: by chips. Knocked out: later is better. Left the table: last.
  const key = (i) => (s.resigned[i] ? [0, 0] : s.out[i] ? [1, s.bustedAt[i]] : [2, s.chips[i]]);
  const cmp = (a, b) => { const x = key(a), y = key(b); return y[0] - x[0] || y[1] - x[1]; };
  const order = seats.sort((a, b) => cmp(a, b) || a - b);
  const ranking = order.map((seat) => ({
    seat, place: 1 + order.filter((o) => cmp(o, seat) < 0).length, score: s.chips[seat], resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'left the table' : s.out[seat] ? `knocked out in hand ${s.bustedAt[seat]}` : `${s.chips[seat]} chips`,
  }));
  const winners = ranking.filter((r) => r.place === 1).map((r) => r.seat);
  s.result = { winners, ranking, draw: false, reason: s.handsLimit && s.hand >= s.handsLimit ? 'hands' : 'last-player' };
}

// What one seat may see: their own cards only (others as '??', so you can count them). No deck, discards or seed.
export function viewFor(s, seat) {
  return {
    ...s, seed: undefined, deck: undefined, muck: undefined, deckCount: s.deck.length,
    cards: s.cards.map((h, i) => (h && i === seat ? h : h ? h.map(() => '??') : null)),
  };
}
