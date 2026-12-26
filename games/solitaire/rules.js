// Klondike solitaire for one player. Pure functions shared by the server and the browser.
//
// Piles: stock, waste, four foundations (one per suit, built ace to king) and seven tableau
// columns (built down in alternating colours; only a king goes into an empty column).
// Actions: { type: 'draw' }  turns 1 or 3 cards from the stock (or turns the waste back over),
//          { type: 'move', from: 'waste' | 't0'..'t6' | 'f0'..'f3', count, to: 't0'..'t6' | 'f' },
//          { type: 'auto' }   moves every card that can go to a foundation.
import { newSeed, shuffle } from '../_lib/rng.js';
import { newDeck, SUITS, isRed } from '../_lib/cards.js';

export const ORDER = 'A23456789TJQK';
export const rank = (c) => ORDER.indexOf(c[0]) + 1; // ace 1 .. king 13
export const foundationOf = (c) => SUITS.indexOf(c[1]);

export function createGame(players = 1, { draw = 1, seed = newSeed() } = {}) {
  if (players !== 1) throw new Error('Solitaire is a one-player game');
  const s = { draw, seed, stock: [], waste: [], foundations: [[], [], [], []], tableau: [], recycles: 0,
    phase: 'play', moves: 0, last: null, resigned: [false], result: null };
  const deck = shuffle(s, newDeck());
  for (let i = 0; i < 7; i++) {
    const down = deck.splice(0, i);
    s.tableau.push({ down, up: deck.splice(0, 1) });
  }
  s.stock = deck;
  return s;
}

export const canStack = (card, onto) => rank(onto) === rank(card) + 1 && isRed(onto) !== isRed(card);
export const canFound = (s, card) => rank(card) === s.foundations[foundationOf(card)].length + 1;
export const homeCount = (s) => s.foundations.reduce((a, f) => a + f.length, 0);

// The cards a 'move' would pick up, or an error string.
function pickUp(s, from, count) {
  if (from === 'waste') return s.waste.length ? [s.waste.at(-1)] : 'The waste pile is empty';
  let m = /^t([0-6])$/.exec(from);
  if (m) {
    const col = s.tableau[Number(m[1])];
    const k = count ?? 1;
    if (!Number.isInteger(k) || k < 1 || k > col.up.length) return 'Those cards are not face up';
    return col.up.slice(-k);
  }
  m = /^f([0-3])$/.exec(from);
  if (m) { const f = s.foundations[Number(m[1])]; return f.length ? [f.at(-1)] : 'That foundation is empty'; }
  return 'Unknown pile';
}

export function checkMove(s, from, count, to) {
  const cards = pickUp(s, from, count);
  if (typeof cards === 'string') return cards;
  if (to === 'f') {
    if (cards.length !== 1) return 'Only one card at a time goes to a foundation';
    if (from.startsWith('f')) return 'That card is already on a foundation';
    return canFound(s, cards[0]) ? null : 'That card does not go on its foundation yet';
  }
  const m = /^t([0-6])$/.exec(to);
  if (!m) return 'Unknown pile';
  if (to === from) return 'Pick a different column';
  const col = s.tableau[Number(m[1])];
  const top = col.up.at(-1);
  if (!top) return rank(cards[0]) === 13 ? null : 'Only a king can go into an empty column';
  return canStack(cards[0], top) ? null : 'Build down in alternating colours';
}

function doMove(s, from, count, to) {
  let cards;
  if (from === 'waste') cards = [s.waste.pop()];
  else if (from.startsWith('t')) {
    const col = s.tableau[Number(from[1])];
    cards = col.up.splice(col.up.length - (count ?? 1));
    if (!col.up.length && col.down.length) col.up.push(col.down.pop());
  } else cards = [s.foundations[Number(from[1])].pop()];
  if (to === 'f') s.foundations[foundationOf(cards[0])].push(cards[0]);
  else s.tableau[Number(to[1])].up.push(...cards);
  return cards;
}

// Moves to a foundation that are available right now (waste top and column tops).
export function foundationMoves(s) {
  const out = [];
  if (s.waste.length && canFound(s, s.waste.at(-1))) out.push({ type: 'move', from: 'waste', to: 'f' });
  s.tableau.forEach((col, i) => { if (col.up.length && canFound(s, col.up.at(-1))) out.push({ type: 'move', from: `t${i}`, to: 'f' }); });
  return out;
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (seat !== 0) return fail('This is a one-player game');
  const s = structuredClone(state);
  switch (action.type) {
    case 'resign':
      s.resigned[0] = true;
      s.last = { type: 'resign' };
      finish(s);
      return { ok: true, state: s };
    case 'draw':
      if (s.stock.length) {
        const n = Math.min(s.draw, s.stock.length);
        for (let i = 0; i < n; i++) s.waste.push(s.stock.pop());
        s.last = { type: 'draw', n };
      } else if (s.waste.length) {
        s.stock = s.waste.reverse();
        s.waste = [];
        s.recycles++;
        s.last = { type: 'recycle' };
      } else return fail('The stock and waste are both empty');
      break;
    case 'move': {
      const err = checkMove(s, action.from, action.count, action.to);
      if (err) return fail(err);
      const cards = doMove(s, action.from, action.count, action.to);
      s.last = { type: 'move', from: action.from, to: action.to, cards };
      break;
    }
    case 'auto': {
      let n = 0;
      for (let m; (m = foundationMoves(s)[0]);) { doMove(s, m.from, 1, 'f'); n++; }
      if (!n) return fail('No card can go to a foundation right now');
      s.last = { type: 'auto', n };
      break;
    }
    default: return fail('Unknown action');
  }
  s.moves++;
  if (homeCount(s) === 52) finish(s);
  return { ok: true, state: s };
}

function finish(s) {
  s.phase = 'over';
  const home = homeCount(s);
  const won = home === 52;
  s.result = {
    winners: won ? [0] : [], draw: false, reason: won ? 'solved' : 'gave-up', score: home,
    title: won ? `Solved in ${s.moves} moves!` : `${home} of 52 cards home`,
    ranking: [{ seat: 0, place: 1, score: home, resigned: !won, detail: won ? `${s.moves} moves` : `${home} cards home` }],
  };
}

// Face-down cards and the stock order stay hidden.
export function viewFor(s) {
  return { ...s, seed: undefined, stock: undefined, stockLeft: s.stock.length,
    tableau: s.tableau.map((c) => ({ down: c.down.length, up: c.up })) };
}
