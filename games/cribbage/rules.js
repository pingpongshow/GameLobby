// Cribbage for 2 players, to 121. Pure functions shared by the server and the browser.
//
// Each deal: 6 cards each; both players put 2 into the dealer's crib (the non-dealer first). A starter
// is cut (a jack scores 2 for the dealer). Then pegging: players take turns playing cards and counting
// up to 31, scoring fifteens, thirty-ones, pairs and runs. A player who can't play without passing 31
// says "go" (done for you automatically); the last to play scores 1 (or 2 at exactly 31) and the count
// starts again. Then the show: the non-dealer's hand, the dealer's hand and the crib are scored with
// the starter. Points are won the moment they're scored: the first to 121 wins.
import { newSeed, shuffle, randInt } from '../_lib/rng.js';
import { newDeck } from '../_lib/cards.js';
import { removeCard } from '../_lib/tricks.js';
import { value, scoreHand, pegPoints } from './scoring.js';

export { scoreHand, pegPoints, value };

export function createGame(players = 2, { target = 121, seed = newSeed() } = {}) {
  if (players !== 2) throw new Error('Cribbage is a 2-player game');
  const s = { players, target, seed, deal: 0, dealer: 0, phase: 'discard', hands: [[], []], deck: [], crib: [], discarded: [null, null],
    kept: [null, null], starter: null, turn: 0, count: 0, pile: [], played: [[], []], lastPlayer: null, pegLog: [],
    scores: [0, 0], prevScores: [0, 0], lastShow: null, moves: 0, last: null, resigned: [false, false], result: null };
  s.dealer = randInt(s, 2);
  startDeal(s, true);
  return s;
}

function startDeal(s, first = false) {
  s.deal++;
  if (!first) s.dealer = 1 - s.dealer;
  const deck = shuffle(s, newDeck());
  s.hands = [deck.splice(-6), deck.splice(-6)];
  s.deck = deck;
  s.crib = [];
  s.discarded = [null, null];
  s.kept = [null, null];
  s.starter = null;
  s.count = 0; s.pile = []; s.played = [[], []]; s.lastPlayer = null; s.pegLog = [];
  s.phase = 'discard';
  s.turn = 1 - s.dealer;
}

const fail = (error) => ({ ok: false, error });

// Add points; ends the game the moment someone reaches the target. Returns true if it did.
function award(s, seat, pts, why) {
  if (!pts || s.phase === 'over') return s.phase === 'over';
  s.prevScores[seat] = s.scores[seat];
  s.scores[seat] += pts;
  s.pegLog.push({ seat, pts, why });
  if (s.scores[seat] >= s.target) { finish(s, seat); return true; }
  return false;
}

export const canPlayCard = (s, seat, c) => s.count + value(c) <= 31 && s.hands[seat].includes(c);
export const playable = (s, seat) => (s.phase === 'peg' && s.turn === seat ? s.hands[seat].filter((c) => s.count + value(c) <= 31) : []);

export function legalActions(s, seat) {
  if (s.turn !== seat) return [];
  if (s.phase === 'discard') return [{ type: 'discard', cards: s.hands[seat].slice(0, 2) }];
  return playable(s, seat).map((card) => ({ type: 'play', card }));
}

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    s.resigned[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    finish(s, 1 - seat);
    return { ok: true, state: s };
  }
  if (seat !== s.turn) return fail('It is not your turn');
  if (s.phase === 'discard') {
    if (action.type !== 'discard') return fail('Put 2 cards in the crib first');
    const cards = action.cards;
    if (!Array.isArray(cards) || cards.length !== 2 || cards[0] === cards[1] || !cards.every((c) => s.hands[seat].includes(c))) return fail('Choose 2 of your cards for the crib');
    for (const c of cards) removeCard(s.hands[seat], c);
    s.crib.push(...cards);
    s.discarded[seat] = cards;
    s.kept[seat] = s.hands[seat].slice();
    s.moves++;
    s.last = { seat, type: 'discard' };
    if (s.discarded.every(Boolean)) {
      s.starter = s.deck.pop();
      s.phase = 'peg';
      s.turn = 1 - s.dealer;
      if (s.starter[0] === 'J' && award(s, s.dealer, 2, 'his heels (jack starter)')) return { ok: true, state: s };
    } else s.turn = 1 - seat;
    return { ok: true, state: s };
  }
  if (action.type !== 'play') return fail('Play a card');
  const c = action.card;
  if (!s.hands[seat].includes(c)) return fail('That card is not in your hand');
  if (s.count + value(c) > 31) return fail(`That would take the count past 31 (it's ${s.count})`);
  removeCard(s.hands[seat], c);
  s.pile.push(c);
  s.played[seat].push(c);
  s.count += value(c);
  s.lastPlayer = seat;
  s.moves++;
  s.last = { seat, type: 'play', card: c, count: s.count, points: pegPoints(s.pile, s.count) };
  for (const p of s.last.points) if (award(s, seat, p.pts, p.why)) return { ok: true, state: s };
  if (s.count === 31) resetCount(s);
  advance(s, seat);
  return { ok: true, state: s };
}

function resetCount(s) { s.count = 0; s.pile = []; }
const canPlay = (s, seat) => s.hands[seat].some((c) => s.count + value(c) <= 31);

// Decide who plays next, scoring "go" and the last card as needed.
function advance(s, last) {
  for (let guard = 0; guard < 20 && s.phase === 'peg'; guard++) {
    const o = 1 - last;
    if (!s.hands[0].length && !s.hands[1].length) {
      if (s.count > 0 && award(s, last, 1, 'last card')) return;
      return show(s);
    }
    if (canPlay(s, o)) { s.turn = o; return; }
    if (canPlay(s, last)) { s.turn = last; return; }   // the other player says go
    if (s.count > 0 && award(s, last, 1, 'go')) return;
    resetCount(s);
    s.turn = s.hands[o].length ? o : last;
    if (canPlay(s, s.turn)) return;
  }
}

function show(s) {
  const pone = 1 - s.dealer;
  const parts = [
    { seat: pone, what: 'hand', cards: s.kept[pone], score: scoreHand(s.kept[pone], s.starter) },
    { seat: s.dealer, what: 'hand', cards: s.kept[s.dealer], score: scoreHand(s.kept[s.dealer], s.starter) },
    { seat: s.dealer, what: 'crib', cards: s.crib.slice(), score: scoreHand(s.crib, s.starter, true) },
  ];
  s.lastShow = { deal: s.deal, starter: s.starter, parts, pegLog: s.pegLog.slice() };
  for (const p of parts) if (award(s, p.seat, p.score.total, p.what === 'crib' ? 'crib' : 'hand')) return;
  startDeal(s);
}

function finish(s, winner) {
  s.phase = 'over';
  s.turn = null;
  const loser = 1 - winner;
  const skunk = s.resigned[loser] || s.target !== 121 ? null : s.scores[loser] < 61 ? 'double skunk' : s.scores[loser] < 91 ? 'skunk' : null;
  s.result = {
    winners: [winner], draw: false, reason: s.resigned[loser] ? 'resigned' : 'target', skunk,
    ranking: [winner, loser].map((seat, i) => ({ seat, place: i + 1, score: s.scores[seat], resigned: s.resigned[seat],
      detail: s.resigned[seat] ? 'resigned' : `${s.scores[seat]} points${i === 0 && skunk ? ` (${skunk})` : ''}` })),
  };
}

// You see your own cards; the crib and your opponent's hand are hidden until the show.
export function viewFor(s, seat) {
  const over = s.phase === 'over';
  return { ...s, seed: undefined, deck: undefined,
    hands: s.hands.map((h, i) => (i === seat || over ? h : h.length)),
    kept: s.kept.map((k, i) => (i === seat || over ? k : k ? k.length : null)),
    discarded: s.discarded.map((d, i) => (i === seat ? d : !!d)),
    crib: over ? s.crib : s.crib.length };
}
