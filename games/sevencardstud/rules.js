// Fixed-limit Seven-Card Stud for 2-7 players with play chips. Pure functions shared by the server and the browser.
//
// Each hand: everyone antes; two cards down and one up (third street); the lowest up card brings in. Then one more
// up card on fourth, fifth and sixth street and a last card down on seventh, with a betting round after each.
// Bets are fixed: the small bet on third and fourth street, the big bet (double) from fifth on, at most a bet and
// three raises per round. The best five of your seven cards wins; side pots are built from what each player put in.
// Actions: fold, check, call, raise (also completes the bring-in, or bets when nobody has). A dealer button moves
// each hand only to set the order cards are dealt in and who gets an odd chip.
import { newSeed, shuffle } from '../_lib/rng.js';
import { newDeck, rankValue } from '../_lib/cards.js';
import { bestHand } from '../holdem/hands.js';

export const STREETS = [3, 4, 5, 6, 7];
export const STREET_NAME = { 3: 'Third street', 4: 'Fourth street', 5: 'Fifth street', 6: 'Sixth street', 7: 'Seventh street' };
export const MAX_BETS = 4; // a bet (or completion) and three raises
const SUIT_RANK = { c: 0, d: 1, h: 2, s: 3 }; // bring-in ties: clubs lowest, then diamonds, hearts, spades

export function createGame(players = 2, { chips = 1000, smallBet = 20, stakesEvery = 10, hands = 0, seed = newSeed() } = {}) {
  if (players < 2 || players > 7) throw new Error('Seven-Card Stud takes 2-7 players');
  const s = {
    players, seed, startChips: chips, baseSmall: smallBet, stakesEvery, handsLimit: hands,
    chips: Array(players).fill(chips), out: Array(players).fill(false), resigned: Array(players).fill(false),
    bustedAt: Array(players).fill(0),
    phase: 'play', hand: 0, button: -1, ante: 0, bringIn: 0, small: 0, big: 0, bringInSeat: -1,
    street: 3, deck: [], down: Array(players).fill(null), up: Array(players).fill(null), community: null,
    inHand: [], folded: [], allIn: [], bet: [], committed: [], acted: [],
    toAct: null, currentBet: 0, bets: 0, moves: 0, last: null, log: [], lastHand: null, result: null,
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
export const betSize = (s) => (s.street <= 4 ? s.small : s.big);
// Every card a seat plays with: its own, plus the shared card if one had to be dealt.
export const allCards = (s, i) => [...s.down[i], ...s.up[i], ...(s.community ? [s.community] : [])];

// Strength of the up cards alone (pairs, trips, quads; no straights or flushes), for who acts first.
export function showingScore(cards) {
  const counts = new Map();
  for (const c of cards) counts.set(rankValue(c), (counts.get(rankValue(c)) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups.map((g) => g[1]).join('');
  const cat = shape.startsWith('4') ? 4 : shape.startsWith('3') ? 3 : shape.startsWith('22') ? 2 : shape.startsWith('2') ? 1 : 0;
  let score = cat;
  for (let k = 0; k < 4; k++) score = score * 15 + (groups[k]?.[0] ?? 0);
  return score;
}

// The seat with the lowest up card (suit breaks ties) brings in.
export function bringInSeat(s) {
  let best = -1, low = Infinity;
  for (let i = 0; i < s.players; i++) {
    if (!s.inHand[i]) continue;
    const c = s.up[i][0];
    const v = rankValue(c) * 4 + SUIT_RANK[c[1]];
    if (v < low) { low = v; best = i; }
  }
  return best;
}

function startHand(s) {
  const alive = [...Array(s.players).keys()].filter((i) => !s.out[i] && s.chips[i] > 0);
  if (alive.length < 2 || (s.handsLimit && s.hand >= s.handsLimit)) return finish(s);
  s.hand++;
  const level = s.stakesEvery ? Math.floor((s.hand - 1) / s.stakesEvery) : 0;
  s.small = s.baseSmall * 2 ** level;
  s.big = s.small * 2;
  s.ante = s.small / 4;
  s.bringIn = s.small / 2;
  const n = s.players;
  s.inHand = Array.from({ length: n }, (_, i) => alive.includes(i));
  s.folded = Array(n).fill(false);
  s.allIn = Array(n).fill(false);
  s.bet = Array(n).fill(0);
  s.committed = Array(n).fill(0);
  s.acted = Array(n).fill(false);
  s.community = null;
  s.street = 3;
  s.log = [];
  s.button = nextSeat(s, s.button < 0 ? n - 1 : s.button, (i) => s.inHand[i]);
  s.deck = shuffle(s, newDeck());
  s.down = Array(n).fill(null);
  s.up = Array(n).fill(null);
  for (const i of alive) { s.down[i] = []; s.up[i] = []; }
  const order = dealOrder(s);
  for (let r = 0; r < 2; r++) for (const i of order) s.down[i].push(s.deck.pop());
  for (const i of order) s.up[i].push(s.deck.pop());
  // Antes are dead money: they go in the pot but don't count toward anyone's bet.
  for (const i of alive) {
    const put = Math.min(s.ante, s.chips[i]);
    s.chips[i] -= put;
    s.committed[i] += put;
    if (s.chips[i] === 0) s.allIn[i] = true;
  }
  s.log.push({ type: 'ante', amount: s.ante });
  s.bets = 0;
  s.currentBet = 0;
  const bi = bringInSeat(s);
  s.bringInSeat = bi;
  if (!s.allIn[bi]) {
    post(s, bi, s.bringIn);
    s.acted[bi] = true; // the bring-in has acted: if everyone just calls it, the round is over
    s.log.push({ seat: bi, type: 'bringin', amount: s.bet[bi], allIn: s.allIn[bi] });
  }
  s.currentBet = Math.max(...s.bet);
  s.toAct = nextSeat(s, bi, (i) => canAct(s, i));
  if (s.toAct < 0 || !needsAction(s)) runOut(s);
}

// Live players starting left of the button.
function dealOrder(s) {
  const out = [];
  for (let k = 1; k <= s.players; k++) { const i = (s.button + k) % s.players; if (isLive(s, i)) out.push(i); }
  return out;
}

function post(s, i, amount) {
  const put = Math.min(amount, s.chips[i]);
  s.chips[i] -= put;
  s.bet[i] += put;
  s.committed[i] += put;
  if (s.chips[i] === 0) s.allIn[i] = true;
  return put;
}

function needsAction(s) {
  const can = [...Array(s.players).keys()].filter((i) => canAct(s, i));
  if (!can.length) return false;
  if (can.length === 1 && s.bet[can[0]] >= s.currentBet) return false;
  return can.some((i) => !s.acted[i] || s.bet[i] < s.currentBet);
}

// The total a raise (or bet, or completion) goes to this round.
export function raiseTarget(s) {
  const size = betSize(s);
  return s.currentBet < size ? size : s.currentBet + size;
}

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.toAct !== seat) return [];
  const toCall = s.currentBet - s.bet[seat];
  const out = [{ type: 'fold' }];
  out.push(toCall > 0 ? { type: 'call' } : { type: 'check' });
  const max = s.bet[seat] + s.chips[seat];
  if (max > s.currentBet && s.bets < MAX_BETS) out.push({ type: 'raise', to: Math.min(max, raiseTarget(s)) });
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
      s.log.push({ seat, type: 'fold' });
      afterAction(s, seat, s.toAct === seat);
    }
    return { ok: true, state: s };
  }
  if (seat !== s.toAct) return fail('It is not your turn');
  const toCall = s.currentBet - s.bet[seat];
  const type = action.type === 'bet' || action.type === 'complete' ? 'raise' : action.type;
  let shown = type;
  switch (type) {
    case 'fold':
      s.folded[seat] = true;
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
      if (max <= s.currentBet) return fail('You do not have enough chips to raise');
      if (s.bets >= MAX_BETS) return fail(`The betting is capped at ${MAX_BETS} bets this round`);
      const to = Math.min(max, raiseTarget(s));
      if (action.to !== undefined && action.to !== to) return fail(`Bets are fixed: you can raise to ${to}`);
      shown = s.currentBet === 0 ? 'bet' : s.currentBet < betSize(s) ? 'complete' : 'raise';
      s.bets++;
      s.currentBet = to;
      post(s, seat, to - s.bet[seat]);
      for (let i = 0; i < s.players; i++) if (i !== seat) s.acted[i] = false;
      break;
    }
    default: return fail('Unknown action');
  }
  s.acted[seat] = true;
  s.moves++;
  const entry = { seat, type: shown, amount: type === 'raise' || type === 'call' ? s.bet[seat] : undefined, allIn: s.allIn[seat] };
  s.log.push(entry);
  s.last = { ...entry, street: s.street };
  afterAction(s, seat, true);
  return { ok: true, state: s };
}

function afterAction(s, seat, wasTurn) {
  const remaining = live(s);
  if (remaining.length === 1) return awardUncontested(s, remaining[0]);
  if (!needsAction(s)) return nextStreet(s);
  if (wasTurn || !canAct(s, s.toAct)) {
    s.toAct = nextSeat(s, seat, (i) => canAct(s, i) && (!s.acted[i] || s.bet[i] < s.currentBet));
  }
}

// Deal the next street. Seventh street is dealt down; if the deck can't give everyone a card, one shared
// card is turned up in the middle instead and counts for everybody.
function dealStreet(s) {
  s.street++;
  const order = dealOrder(s);
  if (s.street === 7) {
    if (s.deck.length < order.length) { s.community = s.deck.pop(); s.log.push({ type: 'community', card: s.community }); }
    else for (const i of order) s.down[i].push(s.deck.pop());
  } else for (const i of order) s.up[i].push(s.deck.pop());
  s.log.push({ type: 'street', street: s.street });
}

// First to bet from fourth street on: the best hand showing (ties: first after the button).
export function firstToAct(s) {
  let best = -1, top = -1;
  for (const i of dealOrder(s)) {
    const sc = showingScore(s.up[i]);
    if (sc > top) { top = sc; best = i; }
  }
  return best;
}

function nextStreet(s) {
  if (s.street === 7) return showdown(s);
  dealStreet(s);
  s.bet = Array(s.players).fill(0);
  s.acted = Array(s.players).fill(false);
  s.currentBet = 0;
  s.bets = 0;
  if (!needsAction(s)) return nextStreet(s);
  const first = firstToAct(s);
  s.toAct = canAct(s, first) ? first : nextSeat(s, first, (i) => canAct(s, i));
}

function runOut(s) {
  while (s.street < 7) dealStreet(s);
  showdown(s);
}

function awardUncontested(s, winner) {
  const pot = potTotal(s);
  s.chips[winner] += pot;
  endHand(s, { hand: s.hand, showdown: false, pots: [{ amount: pot, winners: [winner] }], shown: {}, community: s.community, net: netOf(s, { [winner]: pot }) });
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
  for (const i of contenders) best[i] = bestHand(allCards(s, i));
  const committed = s.committed.map((c, i) => (s.inHand[i] ? c : 0));
  const { pots, won } = splitPots(committed, contenders, (i) => best[i].score, (i) => (i - s.button - 1 + s.players) % s.players);
  for (const [w, x] of Object.entries(won)) s.chips[w] += x;
  const shown = {};
  for (const i of contenders) shown[i] = { down: s.down[i], up: s.up[i], hand: best[i].name, best: best[i].cards };
  endHand(s, { hand: s.hand, showdown: true, community: s.community,
    pots: pots.map(({ amount, winners }) => ({ amount, winners, hand: best[winners[0]].name })), shown, net: netOf(s, won) });
}

function endHand(s, summary) {
  // Up cards stay on the table in the summary: everyone saw them.
  const up = {};
  for (let i = 0; i < s.players; i++) if (s.inHand[i]) up[i] = s.up[i];
  s.lastHand = { ...summary, up, log: s.log };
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

// What one seat may see: everyone's up cards, its own down cards, others' down cards as '??'. No deck or seed.
export function viewFor(s, seat) {
  return {
    ...s, seed: undefined, deck: undefined, deckCount: s.deck.length,
    down: s.down.map((h, i) => (h && i === seat ? h : h ? h.map(() => '??') : null)),
  };
}
