// Spite and Malice for 2 players. Pure functions shared by the server and the browser.
//
// Two 52-card decks, no jokers; kings are wild. Card ids carry a copy number so each is unique: '7h1', '7h2'.
// Each player has a pay-off pile (20 cards; 13 or 26 by option) with its top card face up, a hand of 5 and four
// discard piles. Up to four building piles in the centre go A, 2, 3 … Q (a king stands for any card); a pile that
// reaches Q is set aside and shuffled back into the stock when the stock runs out. On your turn your hand is
// filled to 5, then you play cards from your hand, the top of your pay-off pile or the top of a discard pile onto
// the building piles (if your hand empties you draw 5 more), and you end the turn by discarding one card from your
// hand onto one of your discard piles. The first to empty their pay-off pile wins.
import { newSeed, shuffle } from '../_lib/rng.js';

export const RANKS = 'A23456789TJQK';
export const rankNum = (c) => RANKS.indexOf(c[0]) + 1; // A 1 … Q 12, K 13
export const isKing = (c) => c[0] === 'K';
export const face = (c) => c.slice(0, 2);
export const HAND = 5;
export const PILE_DONE = 12; // a building pile is complete at Q

export function newDeck() {
  const out = [];
  for (const copy of [1, 2]) for (const s of 'shdc') for (const r of RANKS) out.push(r + s + copy);
  return out;
}

// Can card c go on a building pile of this length (the pile's top counts as its length: A=1 … Q=12)?
export const fits = (c, pileLen) => pileLen < PILE_DONE && (isKing(c) || rankNum(c) === pileLen + 1);
// The rank a card plays as on a pile ('K' shows what it stands for).
export const playsAs = (pileLen) => RANKS[pileLen];

// Works on the state and on a view: the playable card from a source.
export function sourceCard(s, seat, from, ref) {
  if (from === 'hand') return Array.isArray(s.hands[seat]) && s.hands[seat].includes(ref) ? ref : null;
  if (from === 'payoff') return s.payoffTop ? s.payoffTop[seat] : s.payoff[seat].at(-1) ?? null;
  if (from === 'discard') return Number.isInteger(ref) && ref >= 0 && ref < 4 ? s.discards[seat][ref].at(-1) ?? null : null;
  return null;
}

// Every legal play for the seat right now (works on a view too): [{ type:'play', from, card?|index?, to }].
export function legalPlays(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  const out = [];
  const sources = [];
  if (Array.isArray(s.hands[seat])) for (const c of new Set(s.hands[seat])) sources.push([{ from: 'hand', card: c }, c]);
  const p = sourceCard(s, seat, 'payoff');
  if (p) sources.push([{ from: 'payoff' }, p]);
  for (let i = 0; i < 4; i++) { const c = sourceCard(s, seat, 'discard', i); if (c) sources.push([{ from: 'discard', index: i }, c]); }
  for (const [src, c] of sources) {
    let emptyDone = false;
    for (let t = 0; t < 4; t++) {
      const len = s.build[t].length;
      if (!fits(c, len)) continue;
      if (len === 0) { if (emptyDone) continue; emptyDone = true; }
      out.push({ type: 'play', ...src, to: t });
    }
  }
  return out;
}

export function createGame(players = 2, { payoff = 20, seed = newSeed() } = {}) {
  if (players !== 2) throw new Error('Spite and Malice is a 2-player game');
  const s = { players, payoffSize: payoff, seed, phase: 'play', turn: 0, turnNo: 1, stock: [], completed: [],
    payoff: [[], []], hands: [[], []], discards: [[[], [], [], []], [[], [], [], []]], build: [[], [], [], []],
    played: 0, stall: 0, moves: 0, last: null, lastTurn: [null, null], resigned: [false, false], result: null };
  const deck = shuffle(s, newDeck());
  s.payoff = [deck.splice(-payoff), deck.splice(-payoff)];
  s.stock = deck;
  // The higher pay-off top card goes first (kings high); a tie goes to the first seat.
  const top = (i) => rankNum(s.payoff[i].at(-1));
  s.turn = top(1) > top(0) ? 1 : 0;
  s.hands = [[], []];
  beginTurn(s, s.turn);
  return s;
}

// Fill the hand to 5 from the stock; when the stock runs out, the completed building piles are shuffled in.
function refill(s, seat) {
  const hand = s.hands[seat];
  while (hand.length < HAND) {
    if (!s.stock.length) {
      if (!s.completed.length) break;
      s.stock = shuffle(s, s.completed);
      s.completed = [];
    }
    hand.push(s.stock.pop());
  }
}

function beginTurn(s, seat) {
  s.turn = seat;
  s.phase = 'play';
  s.played = 0;
  refill(s, seat);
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
    finish(s, 1 - seat, 'resign');
    return { ok: true, state: s };
  }
  if (seat !== s.turn) return fail('It is not your turn');
  const hand = s.hands[seat];
  switch (action.type) {
    case 'play': {
      const { from } = action;
      if (!['hand', 'payoff', 'discard'].includes(from)) return fail('Play from your hand, pay-off pile or a discard pile');
      const ref = from === 'hand' ? action.card : from === 'discard' ? action.index : null;
      const c = sourceCard(s, seat, from, ref);
      if (!c) return fail(from === 'hand' ? 'That card is not in your hand' : 'There is no card there');
      const to = action.to;
      if (!Number.isInteger(to) || to < 0 || to > 3) return fail('Choose a building pile');
      const len = s.build[to].length;
      if (!fits(c, len)) return fail(len === 0 ? 'Start a building pile with an ace (or a king)' : `That pile needs a ${playsAs(len) === 'T' ? '10' : playsAs(len)} (or a king)`);
      if (from === 'hand') hand.splice(hand.indexOf(c), 1);
      else if (from === 'payoff') s.payoff[seat].pop();
      else s.discards[seat][ref].pop();
      s.build[to].push(c);
      s.played++;
      s.stall = 0;
      s.moves++;
      const completed = s.build[to].length === PILE_DONE;
      s.last = { seat, type: 'play', from, card: c, to, as: playsAs(len), completed };
      if (completed) { s.completed.push(...s.build[to]); s.build[to] = []; }
      if (!s.payoff[seat].length) { finish(s, seat, 'payoff'); return { ok: true, state: s }; }
      if (!hand.length) refill(s, seat);
      return { ok: true, state: s };
    }
    case 'discard': {
      const c = action.card;
      if (!hand.includes(c)) return fail('That card is not in your hand');
      const p = action.pile;
      if (!Number.isInteger(p) || p < 0 || p > 3) return fail('Choose one of your four discard piles');
      hand.splice(hand.indexOf(c), 1);
      s.discards[seat][p].push(c);
      s.moves++;
      s.last = { seat, type: 'discard', card: c, pile: p };
      endTurn(s, seat);
      return { ok: true, state: s };
    }
    case 'end': {
      if (hand.length) return fail('End your turn by discarding a card');
      s.moves++;
      s.last = { seat, type: 'end' };
      endTurn(s, seat);
      return { ok: true, state: s };
    }
    default: return fail('Unknown action');
  }
}

function endTurn(s, seat) {
  s.lastTurn[seat] = s.played;
  s.stall = s.played ? 0 : s.stall + 1;
  // Nothing left to draw and nobody has played for two rounds, or a very long game: fewest pay-off cards wins.
  const dry = !s.stock.length && !s.completed.length;
  if ((dry && s.stall >= 4) || s.turnNo >= 600) {
    const a = s.payoff[0].length, b = s.payoff[1].length;
    return finish(s, a === b ? null : a < b ? 0 : 1, 'stuck');
  }
  s.turnNo++;
  beginTurn(s, 1 - seat);
}

function finish(s, winner, how) {
  s.phase = 'over';
  s.turn = null;
  s.how = how;
  const place = (i) => (winner === null ? 1 : i === winner ? 1 : 2);
  const ranking = [0, 1].sort((a, b) => place(a) - place(b) || a - b).map((seat) => ({ seat, place: place(seat),
    score: s.payoffSize - s.payoff[seat].length, resigned: s.resigned[seat],
    detail: `${s.resigned[seat] ? 'left · ' : ''}${s.payoff[seat].length} pay-off card${s.payoff[seat].length === 1 ? '' : 's'} left` }));
  s.result = { winners: winner === null ? [0, 1] : [winner], ranking, draw: winner === null };
}

// A safe move for a timed-out turn: play the pay-off card if it fits, else discard the first hand card.
export function defaultAction(s, seat) {
  const plays = legalPlays(s, seat);
  const pay = plays.find((p) => p.from === 'payoff');
  if (pay) return pay;
  const hand = s.hands[seat];
  if (!hand.length) return plays[0] ?? { type: 'end' };
  const card = hand.find((c) => !isKing(c)) ?? hand[0];
  return { type: 'discard', card, pile: 0 };
}

export function viewFor(s, seat) {
  return { ...s, seed: undefined, stock: undefined, stockLeft: s.stock.length, completed: undefined, completedCount: s.completed.length,
    payoff: undefined, payoffTop: s.payoff.map((p) => p.at(-1) ?? null), payoffLeft: s.payoff.map((p) => p.length),
    hands: s.hands.map((h, i) => (i === seat || s.phase === 'over' ? h : h.length)) };
}
