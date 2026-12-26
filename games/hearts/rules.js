// Hearts for 4 players. Pure functions shared by the server and the browser.
//
// Each hand: pass 3 cards (left, right, across, then no pass, in rotation; players pass in seat order
// and nobody sees what they get until all have passed), then 13 tricks. The holder of the 2 of clubs
// leads it. Follow suit if you can. No hearts or queen of spades on the first trick unless you have
// nothing else; hearts can't be led until a heart has been played (unless you hold only hearts).
// Each heart costs 1 point, the queen of spades 13; taking all 26 ("shooting the moon") gives every
// other player 26 instead. When someone reaches the target at the end of a hand, the lowest score wins.
// A player who leaves keeps their seat, played automatically, and places last.
import { newSeed, shuffle } from '../_lib/rng.js';
import { newDeck, rankValue } from '../_lib/cards.js';
import { followable, trickWinner, removeCard, suitOf } from '../_lib/tricks.js';

export const PASS_DIRS = ['left', 'right', 'across', 'none'];
const PASS_OFFSET = { left: 1, right: 3, across: 2 };
export const QS = 'Qs';
export const cardPoints = (c) => (c === QS ? 13 : suitOf(c) === 'h' ? 1 : 0);

export function createGame(players = 4, { target = 100, seed = newSeed() } = {}) {
  if (players !== 4) throw new Error('Hearts is a 4-player game');
  const s = { players, target, seed, hand: 0, phase: 'pass', passDir: 'left', hands: [], passed: [], turn: 0,
    trick: [], lastTrick: null, trickNo: 0, heartsBroken: false, taken: [0, 0, 0, 0], tricksWon: [0, 0, 0, 0],
    scores: [0, 0, 0, 0], history: [], received: [null, null, null, null], moves: 0, last: null, lastHand: null,
    resigned: [false, false, false, false], result: null };
  startHand(s);
  return s;
}

function startHand(s) {
  s.hand++;
  s.passDir = PASS_DIRS[(s.hand - 1) % 4];
  const deck = shuffle(s, newDeck());
  s.hands = [0, 1, 2, 3].map((i) => deck.slice(i * 13, i * 13 + 13));
  s.passed = [null, null, null, null];
  s.received = [null, null, null, null];
  s.trick = []; s.lastTrick = null; s.trickNo = 0; s.heartsBroken = false;
  s.taken = [0, 0, 0, 0]; s.tricksWon = [0, 0, 0, 0];
  if (s.passDir === 'none') startPlay(s);
  else { s.phase = 'pass'; s.turn = 0; }
  autoplay(s);
}

function startPlay(s) {
  s.phase = 'play';
  s.turn = s.hands.findIndex((h) => h.includes('2c'));
}

// Cards this seat may play now.
export function playable(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  const hand = s.hands[seat];
  if (!s.trick.length) {
    if (s.trickNo === 0) return hand.includes('2c') ? ['2c'] : [];
    const nonHearts = hand.filter((c) => suitOf(c) !== 'h');
    return s.heartsBroken || !nonHearts.length ? hand.slice() : nonHearts;
  }
  let ok = followable(hand, s.trick);
  if (s.trickNo === 0 && suitOf(ok[0]) !== suitOf(s.trick[0].card)) {
    const clean = ok.filter((c) => !cardPoints(c));
    if (clean.length) ok = clean;
  }
  return ok;
}

export function legalActions(s, seat) {
  if (s.phase === 'pass' && s.turn === seat) return [{ type: 'pass', cards: s.hands[seat].slice(0, 3) }];
  return playable(s, seat).map((card) => ({ type: 'play', card }));
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    if (s.resigned[seat]) return fail('You have already left');
    s.resigned[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    if (s.resigned.every(Boolean)) finish(s);
    else autoplay(s);
    return { ok: true, state: s };
  }
  if (seat !== s.turn) return fail('It is not your turn');
  const r = act(s, seat, action);
  if (r) return fail(r);
  autoplay(s);
  return { ok: true, state: s };
}

// Apply one action in place; returns an error string or null.
function act(s, seat, action) {
  if (s.phase === 'pass') {
    if (action.type !== 'pass') return 'Choose 3 cards to pass first';
    const cards = action.cards;
    if (!Array.isArray(cards) || cards.length !== 3 || new Set(cards).size !== 3 || !cards.every((c) => s.hands[seat].includes(c))) return 'Pass exactly 3 of your cards';
    for (const c of cards) removeCard(s.hands[seat], c);
    s.passed[seat] = cards.slice();
    s.moves++;
    s.last = { seat, type: 'pass' };
    if (s.passed.every(Boolean)) {
      for (let i = 0; i < 4; i++) {
        const to = (i + PASS_OFFSET[s.passDir]) % 4;
        s.hands[to].push(...s.passed[i]);
        s.received[to] = s.passed[i];
      }
      startPlay(s);
    } else s.turn = (seat + 1) % 4;
    return null;
  }
  if (action.type !== 'play') return 'Play a card';
  const ok = playable(s, seat);
  if (!ok.includes(action.card)) {
    if (!s.hands[seat].includes(action.card)) return 'That card is not in your hand';
    if (!s.trick.length && s.trickNo === 0) return 'The 2 of clubs leads the first trick';
    if (s.trick.length && suitOf(action.card) !== suitOf(s.trick[0].card) && s.hands[seat].some((c) => suitOf(c) === suitOf(s.trick[0].card))) return 'You must follow suit';
    if (!s.trick.length) return 'Hearts have not been broken yet';
    return 'No points on the first trick unless you have nothing else';
  }
  removeCard(s.hands[seat], action.card);
  s.trick.push({ seat, card: action.card });
  if (suitOf(action.card) === 'h') s.heartsBroken = true;
  s.moves++;
  s.last = { seat, type: 'play', card: action.card };
  if (s.trick.length < 4) { s.turn = (seat + 1) % 4; return null; }
  const winner = trickWinner(s.trick);
  const pts = s.trick.reduce((a, p) => a + cardPoints(p.card), 0);
  s.taken[winner] += pts;
  s.tricksWon[winner]++;
  s.lastTrick = { cards: s.trick, winner, points: pts };
  s.last.trickWinner = winner;
  s.trick = [];
  s.trickNo++;
  s.turn = winner;
  if (s.trickNo === 13) endHand(s);
  return null;
}

function endHand(s) {
  const moon = s.taken.findIndex((t) => t === 26);
  const pts = moon >= 0 ? s.taken.map((_, i) => (i === moon ? 0 : 26)) : s.taken.slice();
  for (let i = 0; i < 4; i++) s.scores[i] += pts[i];
  s.history.push(pts);
  s.lastHand = { hand: s.hand, points: pts, taken: s.taken.slice(), moon: moon >= 0 ? moon : null, lastTrick: s.lastTrick };
  if (s.scores.some((x) => x >= s.target)) return finish(s);
  startHand(s);
}

// Seats whose player has left are played automatically with a simple safe choice.
export function defaultAction(s, seat) {
  if (s.phase === 'pass') {
    const danger = (c) => (c === QS ? 100 : c === 'As' || c === 'Ks' ? 90 : 0) + rankValue(c) + (suitOf(c) === 'h' ? 5 : 0);
    return { type: 'pass', cards: [...s.hands[seat]].sort((a, b) => danger(b) - danger(a)).slice(0, 3) };
  }
  const ok = playable(s, seat);
  const lowest = [...ok].sort((a, b) => rankValue(a) - rankValue(b));
  return { type: 'play', card: lowest[0] };
}

function autoplay(s) {
  for (let guard = 0; guard < 200 && s.phase !== 'over' && s.resigned[s.turn]; guard++) act(s, s.turn, defaultAction(s, s.turn));
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  const seats = [0, 1, 2, 3];
  const key = (i) => (s.resigned[i] ? 1e9 : s.scores[i]);
  const order = seats.sort((a, b) => key(a) - key(b) || a - b);
  const ranking = order.map((seat) => ({ seat, place: 1 + order.filter((o) => key(o) < key(seat)).length, score: s.scores[seat],
    resigned: s.resigned[seat], detail: s.resigned[seat] ? `left (${s.scores[seat]} points)` : `${s.scores[seat]} points` }));
  s.result = { winners: ranking.filter((r) => r.place === 1 && !r.resigned).map((r) => r.seat), ranking, draw: false, reason: 'target' };
}

// You see your own hand, the cards passed to you once passing is over, and the table.
export function viewFor(s, seat) {
  return { ...s, seed: undefined,
    hands: s.hands.map((h, i) => (i === seat ? h : h.length)),
    passed: s.passed.map((p, i) => (i === seat ? p : !!p)),
    received: s.received.map((r, i) => (i === seat ? r : null)) };
}
