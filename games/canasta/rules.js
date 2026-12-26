// Canasta. Pure functions shared by the server and the browser.
//
// 108 cards: two 52-card decks plus 4 jokers. Card ids carry a copy number so each is unique: '7h1', '7h2',
// and the jokers 'Xj1'..'Xj4'. Four players play in partnerships (seats 0 & 2 against 1 & 3); with two or
// three players everyone plays alone. Deal 11 (four players), 13 (three) or 15 (two). Jokers and 2s are wild.
// Red threes are laid down at once and replaced; black threes block the pile for the next player.
// A turn: draw from the stock (two cards with two players) or take the discard pile, meld, then discard one.
// Melds are 3+ cards of one rank with at least 2 natural cards and at most 3 wild cards; a side has one meld
// per rank. A canasta is 7+ cards: natural 500, mixed 300. A side's first meld must reach a minimum count
// that depends on its score. Going out needs a canasta (two with two players).
import { newSeed, shuffle } from '../_lib/rng.js';

export const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4']; // meldable natural ranks, high to low
const SUITS = ['s', 'h', 'd', 'c'];

export const isJoker = (c) => c[0] === 'X';
export const isWild = (c) => c[0] === 'X' || c[0] === '2';
export const isRedThree = (c) => c[0] === '3' && (c[1] === 'h' || c[1] === 'd');
export const isBlackThree = (c) => c[0] === '3' && (c[1] === 's' || c[1] === 'c');
export const face = (c) => c.slice(0, 2);
export function cardValue(c) {
  if (isJoker(c)) return 50;
  if (c[0] === '2' || c[0] === 'A') return 20;
  if ('KQJT98'.includes(c[0])) return 10;
  if (isRedThree(c)) return 100;
  return 5; // 7-4 and black 3s
}
export const sumValues = (cards) => cards.reduce((a, c) => a + cardValue(c), 0);
export const RANK_NAME = { A: 'aces', K: 'kings', Q: 'queens', J: 'jacks', T: 'tens', 9: 'nines', 8: 'eights', 7: 'sevens', 6: 'sixes', 5: 'fives', 4: 'fours', 3: 'black threes' };

export function newDeck() {
  const out = [];
  for (const copy of [1, 2]) for (const s of SUITS) for (const r of 'A23456789TJQK') out.push(r + s + copy);
  for (let i = 1; i <= 4; i++) out.push('Xj' + i);
  return out;
}

export const sidesOf = (n) => (n === 4 ? 2 : n);
export const sideOf = (s, seat) => (s.players === 4 ? seat % 2 : seat);
export const seatsOf = (s, side) => (s.players === 4 ? [side, side + 2] : [side]);
export const dealSize = (n) => ({ 2: 15, 3: 13, 4: 11 })[n];
export const drawCount = (s) => (s.players === 2 ? 2 : 1);
export const canastasNeeded = (s) => (s.players === 2 ? 2 : 1);
export const minimumFor = (score) => (score < 0 ? 15 : score < 1500 ? 50 : score < 3000 ? 90 : 120);
export const CANASTA_NATURAL = 500, CANASTA_MIXED = 300, GO_OUT = 100, GO_OUT_CONCEALED = 200;

export const meldInfo = (m) => {
  const wild = m.cards.filter(isWild).length;
  const canasta = m.cards.length >= 7;
  return { wild, natural: m.cards.length - wild, canasta, kind: canasta ? (wild ? 'mixed' : 'natural') : null };
};
export const canastaCount = (melds) => melds.filter((m) => m.cards.length >= 7).length;
export const meldBonus = (m) => (m.cards.length >= 7 ? (meldInfo(m).wild ? CANASTA_MIXED : CANASTA_NATURAL) : 0);

// Pile facts that work on both the full state and a seat's view.
export const pileTop = (s) => (s.pile ? s.pile.at(-1) ?? null : s.pileTop ?? null);
export const pileSize = (s) => (s.pile ? s.pile.length : s.pileSize ?? 0);
export const sideMelded = (s, side) => s.melds[side].length > 0;
// Is the pile frozen for this side (pile holds a wild card / red three, or the side has not melded yet)?
export const frozenFor = (s, side) => s.pileFrozen || !sideMelded(s, side);

// ---------- meld checking (works on a view too) ----------

// groups: [{ cards, rank? }]; opts: { top, gain } when taking the pile (the top card joins the first group;
// gain = cards of the pile going into the hand). Returns { ok, error } or { ok: true, melds, value, used,
// handAfter, out, canastas }.
export function checkMelds(s, seat, groups, { top = null, gain = 0 } = {}) {
  const bad = (error) => ({ ok: false, error });
  if (!Array.isArray(groups)) return bad('Bad meld');
  const hand = s.hands[seat];
  if (!Array.isArray(hand)) return bad('Not your hand');
  const side = sideOf(s, seat);
  const used = [];
  const added = new Map(); // rank -> cards added
  let blackThree = false;
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    const cards = Array.isArray(g) ? g : g?.cards;
    if (!Array.isArray(cards)) return bad('Bad meld');
    for (const c of cards) {
      if (typeof c !== 'string' || !hand.includes(c)) return bad('That card is not in your hand');
      if (used.includes(c)) return bad('A card is used twice');
      used.push(c);
    }
    const all = gi === 0 && top ? [top, ...cards] : cards;
    if (!all.length) continue;
    const nat = all.filter((c) => !isWild(c));
    if (nat.some(isRedThree)) return bad('Red threes are never melded');
    const ranks = [...new Set(nat.map((c) => c[0]))];
    if (ranks.length > 1) return bad('A meld is all one rank (plus wild cards)');
    const rank = ranks[0] ?? (Array.isArray(g) ? null : g.rank);
    if (!rank || !(RANKS.includes(rank) || rank === '3')) return bad('Say which meld the wild cards go on');
    if (rank === '3') blackThree = true;
    added.set(rank, [...(added.get(rank) ?? []), ...all]);
  }
  if (!added.size) return bad('Choose some cards to meld');
  const melds = s.melds[side].map((m) => ({ rank: m.rank, cards: m.cards.slice() }));
  let value = 0;
  for (const [rank, cards] of added) {
    value += sumValues(cards);
    let m = melds.find((x) => x.rank === rank);
    if (rank === '3') {
      if (m) return bad('Black threes are melded only once, when going out');
      if (cards.some(isWild)) return bad('No wild cards with black threes');
      if (cards.length < 3) return bad('A meld needs at least 3 cards');
    }
    if (!m) { m = { rank, cards: [] }; melds.push(m); }
    m.cards.push(...cards);
    const info = meldInfo(m);
    if (m.cards.length < 3) return bad(`A meld needs at least 3 cards (${RANK_NAME[rank]})`);
    if (info.natural < 2) return bad('A meld needs at least 2 natural cards');
    if (info.wild > 3) return bad('A meld may have at most 3 wild cards');
  }
  if (!sideMelded(s, side)) {
    const min = minimumFor(s.scores[side]);
    if (value < min) return bad(`Your side's first meld must count at least ${min} (this is ${value})`);
  }
  const handAfter = hand.length - used.length + gain;
  const canastas = canastaCount(melds);
  const mayGoOut = canastas >= canastasNeeded(s);
  if (handAfter < 2 && !mayGoOut) {
    return bad(`You need ${canastasNeeded(s) === 1 ? 'a canasta' : 'two canastas'} before you go out, and must keep a card to discard`);
  }
  if (blackThree && handAfter > 1) return bad('Black threes may be melded only when you go out');
  melds.sort((a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank));
  return { ok: true, melds, value, used, handAfter, out: handAfter === 0, canastas };
}

// Can this side take the pile with these hand cards (+ extra melds)? Returns checkMelds' result.
export function checkTake(s, seat, cards = [], extra = []) {
  const bad = (error) => ({ ok: false, error });
  const top = pileTop(s);
  if (!top) return bad('The discard pile is empty');
  if (isBlackThree(top)) return bad('A black three on top blocks the pile');
  if (isWild(top)) return bad('You can\'t take the pile when a wild card is on top');
  if (!Array.isArray(cards) || !Array.isArray(extra)) return bad('Bad take');
  const side = sideOf(s, seat);
  const hand = s.hands[seat];
  if (frozenFor(s, side)) {
    const pair = cards.filter((c) => typeof c === 'string' && hand?.includes(c) && !isWild(c) && c[0] === top[0]);
    if (pair.length < 2) return bad(`The pile is frozen: you need two natural ${RANK_NAME[top[0]] ?? 'cards'} from your hand to take it`);
  }
  const r = checkMelds(s, seat, [{ cards }, ...extra], { top, gain: pileSize(s) - 1 });
  if (!r.ok) return r;
  return r;
}

// ---------- game ----------

export function createGame(players = 4, { target = 5000, seed = newSeed() } = {}) {
  if (![2, 3, 4].includes(players)) throw new Error('Canasta is for 2, 3 or 4 players');
  const k = sidesOf(players);
  const s = { players, target, seed, hand: 0, dealer: players - 1, phase: 'draw', turn: 0,
    hands: [], stock: [], pile: [], pileFrozen: false, melds: Array.from({ length: k }, () => []),
    redThrees: Array.from({ length: k }, () => []), scores: Array(k).fill(0), history: [],
    meldedBefore: Array(players).fill(false), turnStartMelded: false, tookPile: false, handMoves: 0,
    moves: 0, last: null, lastHand: null, resigned: Array(players).fill(false), result: null };
  startHand(s);
  return s;
}

function startHand(s) {
  s.hand++;
  s.dealer = (s.dealer + 1) % s.players;
  const deck = shuffle(s, newDeck());
  const n = dealSize(s.players);
  s.hands = Array.from({ length: s.players }, () => deck.splice(-n));
  s.melds = s.melds.map(() => []);
  s.redThrees = s.redThrees.map(() => []);
  s.pile = [deck.pop()];
  s.pileFrozen = false;
  while (isWild(s.pile.at(-1)) || isRedThree(s.pile.at(-1))) { s.pileFrozen = true; s.pile.push(deck.pop()); }
  s.stock = deck;
  s.meldedBefore = Array(s.players).fill(false);
  s.handMoves = 0;
  for (let i = 0; i < s.players; i++) {
    const seat = (s.dealer + 1 + i) % s.players;
    layRedThrees(s, seat);
  }
  s.phase = 'draw';
  beginTurn(s, (s.dealer + 1) % s.players);
}

// Lay down any red threes in this seat's hand and replace them from the stock. Returns those laid.
function layRedThrees(s, seat) {
  const laid = [];
  for (let guard = 0; guard < 20; guard++) {
    const reds = s.hands[seat].filter(isRedThree);
    if (!reds.length) break;
    for (const c of reds) {
      s.hands[seat].splice(s.hands[seat].indexOf(c), 1);
      s.redThrees[sideOf(s, seat)].push(c);
      laid.push(c);
      if (s.stock.length) s.hands[seat].push(s.stock.pop());
    }
  }
  return laid;
}

function beginTurn(s, seat) {
  s.turn = seat;
  s.phase = 'draw';
  s.turnStartMelded = s.meldedBefore[seat];
  s.tookPile = false;
}

const fail = (error) => ({ ok: false, error });
const groupsOf = (a) => (Array.isArray(a.melds) ? a.melds : Array.isArray(a.cards) ? [{ cards: a.cards, rank: a.rank }] : null);

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail('Not a player');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    if (s.resigned[seat]) return fail('You have already left');
    s.resigned[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    const live = [...new Set(s.resigned.map((r, i) => (r ? null : sideOf(s, i))).filter((x) => x !== null))];
    if (live.length <= 1) finish(s, live);
    else autoplay(s);
    return { ok: true, state: s };
  }
  if (seat !== s.turn) return fail('It is not your turn');
  const r = act(s, seat, action);
  if (!r.ok) return r;
  autoplay(s);
  return { ok: true, state: s };
}

function act(s, seat, action) {
  const side = sideOf(s, seat);
  const hand = s.hands[seat];
  switch (action.type) {
    case 'draw': {
      if (s.phase !== 'draw') return fail('You have already drawn this turn');
      if (!s.stock.length) {
        s.moves++; s.handMoves++;
        s.last = { seat, type: 'stockout' };
        endHand(s, null);
        return { ok: true };
      }
      const k = Math.min(drawCount(s), s.stock.length);
      const reds = [];
      for (let i = 0; i < k && s.stock.length; i++) {
        hand.push(s.stock.pop());
        reds.push(...layRedThrees(s, seat));
      }
      s.phase = 'play';
      s.moves++; s.handMoves++;
      s.last = { seat, type: 'draw', count: k, redThrees: reds };
      // A red three as the last card of the stock ends the hand at once.
      if (!s.stock.length && reds.length) endHand(s, null);
      return { ok: true };
    }
    case 'take': {
      if (s.phase !== 'draw') return fail('You have already drawn this turn');
      const extra = action.melds ?? [];
      const r = checkTake(s, seat, action.cards ?? [], extra);
      if (!r.ok) return r;
      const top = s.pile.pop();
      for (const c of r.used) hand.splice(hand.indexOf(c), 1);
      const rest = s.pile;
      s.pile = [];
      s.pileFrozen = false;
      const reds = rest.filter(isRedThree);
      s.redThrees[side].push(...reds);
      hand.push(...rest.filter((c) => !isRedThree(c)));
      s.melds[side] = r.melds;
      s.meldedBefore[seat] = true;
      s.tookPile = true;
      s.phase = 'play';
      s.moves++; s.handMoves++;
      s.last = { seat, type: 'take', card: top, count: rest.length + 1, cards: r.used };
      if (!hand.length) endHand(s, seat);
      return { ok: true };
    }
    case 'meld': {
      if (s.phase !== 'play') return fail(s.phase === 'draw' ? 'Draw a card or take the pile first' : 'Not now');
      const groups = groupsOf(action);
      if (!groups) return fail('Bad meld');
      const r = checkMelds(s, seat, groups);
      if (!r.ok) return r;
      for (const c of r.used) hand.splice(hand.indexOf(c), 1);
      s.melds[side] = r.melds;
      s.meldedBefore[seat] = true;
      s.moves++; s.handMoves++;
      s.last = { seat, type: 'meld', cards: r.used };
      if (!hand.length) endHand(s, seat);
      return { ok: true };
    }
    case 'discard': {
      if (s.phase !== 'play') return fail('Draw a card or take the pile first');
      const c = action.card;
      if (typeof c !== 'string' || !hand.includes(c)) return fail('That card is not in your hand');
      if (hand.length === 1 && canastaCount(s.melds[side]) < canastasNeeded(s)) {
        return fail(`You can't go out without ${canastasNeeded(s) === 1 ? 'a canasta' : 'two canastas'}`);
      }
      hand.splice(hand.indexOf(c), 1);
      s.pile.push(c);
      if (isWild(c)) s.pileFrozen = true;
      s.moves++; s.handMoves++;
      s.last = { seat, type: 'discard', card: c, out: !hand.length };
      if (!hand.length) return endHand(s, seat), { ok: true };
      if (s.handMoves > 1500) return endHand(s, null), { ok: true }; // safety stop
      beginTurn(s, (seat + 1) % s.players);
      return { ok: true };
    }
    default: return fail('Unknown action');
  }
}

// Seats that have left are played automatically: draw, then discard (see defaultAction).
function autoplay(s) {
  for (let guard = 0; guard < 5000 && s.phase !== 'over' && s.resigned[s.turn]; guard++) {
    const r = act(s, s.turn, defaultAction(s, s.turn));
    if (!r.ok) break;
  }
}

// Score one side's hand: { meld, bonus, red, out, inHand, total, canastas }.
export function scoreSide(s, side, outSeat, concealed) {
  const melds = s.melds[side];
  const melded = melds.length > 0;
  const meld = melds.reduce((a, m) => a + sumValues(m.cards), 0);
  const bonus = melds.reduce((a, m) => a + meldBonus(m), 0);
  const reds = s.redThrees[side].length;
  const red = (reds === 4 ? 800 : reds * 100) * (melded ? 1 : -1);
  const out = outSeat !== null && sideOf(s, outSeat) === side ? (concealed ? GO_OUT_CONCEALED : GO_OUT) : 0;
  const inHand = seatsOf(s, side).reduce((a, i) => a + sumValues(s.hands[i]), 0);
  return { meld, bonus, red, out, inHand, total: meld + bonus + red + out - inHand, canastas: canastaCount(melds) };
}

function endHand(s, outSeat) {
  const concealed = outSeat !== null && !s.turnStartMelded && !s.tookPile;
  const sides = s.scores.map((_, k) => scoreSide(s, k, outSeat, concealed));
  sides.forEach((x, k) => { s.scores[k] += x.total; });
  s.lastHand = { hand: s.hand, outSeat, concealed, sides, melds: structuredClone(s.melds), redThrees: structuredClone(s.redThrees),
    hands: s.hands.map((h) => h.slice()) };
  s.history.push({ hand: s.hand, totals: sides.map((x) => x.total), outSeat });
  const top = Math.max(...s.scores);
  if (s.target === 0 || top >= s.target || s.hand >= 40) return finish(s);
  startHand(s);
}

function finish(s, liveSides = null) {
  s.phase = 'over';
  s.turn = null;
  const k = s.scores.length;
  const live = liveSides ?? [...Array(k).keys()];
  const sideOrder = [...Array(k).keys()].sort((a, b) => (live.includes(b) - live.includes(a)) || s.scores[b] - s.scores[a]);
  const sidePlace = {};
  sideOrder.forEach((x, i) => {
    const prev = sideOrder[i - 1];
    sidePlace[x] = i > 0 && s.scores[prev] === s.scores[x] && live.includes(prev) === live.includes(x) ? sidePlace[prev] : i + 1;
  });
  const maxPlace = Math.max(...Object.values(sidePlace));
  const allGone = s.resigned.every(Boolean);
  const place = (seat) => (s.resigned[seat] && !allGone ? maxPlace + 1 : sidePlace[sideOf(s, seat)]);
  const seats = [...Array(s.players).keys()];
  // Places must run from 1 with no gaps.
  const distinct = [...new Set(seats.map(place))].sort((a, b) => a - b);
  const norm = (seat) => distinct.indexOf(place(seat)) + 1;
  const ranking = seats.map((seat) => ({ seat, place: norm(seat), score: s.scores[sideOf(s, seat)], resigned: s.resigned[seat],
    detail: `${s.resigned[seat] ? 'left · ' : ''}${s.players === 4 ? 'side ' : ''}${s.scores[sideOf(s, seat)]} points` }))
    .sort((a, b) => a.place - b.place || a.seat - b.seat);
  const winners = ranking.filter((r) => r.place === 1 && !r.resigned).map((r) => r.seat);
  s.result = { winners, ranking, draw: new Set(winners.map((w) => sideOf(s, w))).size > 1 };
}

// A safe move for a timed-out or departed seat: draw; then discard (no melding), never going out.
export function defaultAction(s, seat) {
  if (s.phase === 'draw') return { type: 'draw' };
  const hand = s.hands[seat];
  const score = (c) => (isWild(c) ? 1000 : isBlackThree(c) ? -10 : cardValue(c));
  const pick = [...hand].sort((a, b) => score(a) - score(b))[0];
  return { type: 'discard', card: pick };
}

export function viewFor(s, seat) {
  const over = s.phase === 'over';
  return { ...s, seed: undefined, stock: undefined, stockLeft: s.stock.length, pile: undefined,
    pileTop: s.pile.at(-1) ?? null, pileSize: s.pile.length,
    hands: s.hands.map((h, i) => (i === seat || over ? h : h.length)),
    handCounts: s.hands.map((h) => h.length),
    minimums: s.scores.map(minimumFor) };
}
