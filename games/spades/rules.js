// Spades for 4 players in two partnerships (seats 1 & 3 against seats 2 & 4). Pure functions shared by the
// server and the browser.
//
// Each hand: 13 cards each, everyone bids how many tricks they'll take (0 = nil), then 13 tricks with
// spades as trumps. Follow suit if you can; spades can't be led until one has been played (unless you
// hold only spades). A partnership that makes its combined bid scores 10 per bid trick plus 1 per extra
// trick (a "bag"); missing it costs 10 per bid trick. Nil scores 100 if the bidder takes no tricks, else
// loses 100. Every 10 bags cost 100. The first partnership to reach the target (and lead) wins.
import { newSeed, shuffle } from '../_lib/rng.js';
import { newDeck, rankValue } from '../_lib/cards.js';
import { followable, trickWinner, removeCard, suitOf } from '../_lib/tricks.js';

export const team = (seat) => seat % 2;
export const partner = (seat) => (seat + 2) % 4;

export function createGame(players = 4, { target = 300, seed = newSeed() } = {}) {
  if (players !== 4) throw new Error('Spades is a 4-player game');
  const s = { players, target, seed, hand: 0, dealer: 3, phase: 'bid', hands: [], bids: [], turn: 0, trick: [], lastTrick: null,
    trickNo: 0, spadesBroken: false, tricksWon: [0, 0, 0, 0], teamScores: [0, 0], bags: [0, 0], history: [],
    moves: 0, last: null, lastHand: null, resigned: [false, false, false, false], result: null };
  startHand(s);
  return s;
}

function startHand(s) {
  s.hand++;
  s.dealer = (s.dealer + 1) % 4;
  const deck = shuffle(s, newDeck());
  s.hands = [0, 1, 2, 3].map((i) => deck.slice(i * 13, i * 13 + 13));
  s.bids = [null, null, null, null];
  s.trick = []; s.lastTrick = null; s.trickNo = 0; s.spadesBroken = false; s.tricksWon = [0, 0, 0, 0];
  s.phase = 'bid';
  s.turn = (s.dealer + 1) % 4;
  autoplay(s);
}

export function playable(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  const hand = s.hands[seat];
  if (!s.trick.length) {
    const other = hand.filter((c) => suitOf(c) !== 's');
    return s.spadesBroken || !other.length ? hand.slice() : other;
  }
  return followable(hand, s.trick);
}

export function legalActions(s, seat) {
  if (s.phase === 'bid' && s.turn === seat) return Array.from({ length: 14 }, (_, n) => ({ type: 'bid', n }));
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
  const err = act(s, seat, action);
  if (err) return fail(err);
  autoplay(s);
  return { ok: true, state: s };
}

function act(s, seat, action) {
  if (s.phase === 'bid') {
    if (action.type !== 'bid') return 'Make your bid first';
    if (!Number.isInteger(action.n) || action.n < 0 || action.n > 13) return 'Bid 0 (nil) to 13 tricks';
    s.bids[seat] = action.n;
    s.moves++;
    s.last = { seat, type: 'bid', n: action.n };
    s.turn = (seat + 1) % 4;
    if (s.bids.every((b) => b !== null)) { s.phase = 'play'; s.turn = (s.dealer + 1) % 4; }
    return null;
  }
  if (action.type !== 'play') return 'Play a card';
  if (!playable(s, seat).includes(action.card)) {
    if (!s.hands[seat].includes(action.card)) return 'That card is not in your hand';
    if (s.trick.length) return 'You must follow suit';
    return 'Spades have not been broken yet';
  }
  removeCard(s.hands[seat], action.card);
  s.trick.push({ seat, card: action.card });
  if (suitOf(action.card) === 's') s.spadesBroken = true;
  s.moves++;
  s.last = { seat, type: 'play', card: action.card };
  if (s.trick.length < 4) { s.turn = (seat + 1) % 4; return null; }
  const winner = trickWinner(s.trick, 's');
  s.tricksWon[winner]++;
  s.lastTrick = { cards: s.trick, winner };
  s.last.trickWinner = winner;
  s.trick = [];
  s.trickNo++;
  s.turn = winner;
  if (s.trickNo === 13) endHand(s);
  return null;
}

// Score one partnership's hand: { points, bags, detail }.
export function scoreTeam(bids, tricks, t) {
  const seats = [t, t + 2];
  let points = 0, bags = 0;
  const contract = seats.reduce((a, i) => a + (bids[i] > 0 ? bids[i] : 0), 0);
  const made = seats.reduce((a, i) => a + (bids[i] > 0 ? tricks[i] : 0), 0);
  const notes = [];
  if (contract > 0) {
    if (made >= contract) { points += 10 * contract + (made - contract); bags += made - contract; notes.push(`made ${contract}`); }
    else { points -= 10 * contract; notes.push(`set (bid ${contract}, took ${made})`); }
  }
  for (const i of seats) {
    if (bids[i] !== 0) continue;
    if (tricks[i] === 0) { points += 100; notes.push('nil made'); }
    else { points -= 100; bags += tricks[i]; points += tricks[i]; notes.push('nil failed'); }
  }
  return { points, bags, detail: notes.join(', ') };
}

function endHand(s) {
  const res = [0, 1].map((t) => scoreTeam(s.bids, s.tricksWon, t));
  const penalty = [0, 0];
  for (const t of [0, 1]) {
    s.teamScores[t] += res[t].points;
    s.bags[t] += res[t].bags;
    while (s.bags[t] >= 10) { s.bags[t] -= 10; s.teamScores[t] -= 100; penalty[t] += 100; }
  }
  const entry = { hand: s.hand, bids: s.bids.slice(), tricks: s.tricksWon.slice(), points: res.map((r, t) => r.points - penalty[t]),
    detail: res.map((r, t) => r.detail + (penalty[t] ? `, 10 bags: -${penalty[t]}` : '')), lastTrick: s.lastTrick };
  s.history.push({ bids: entry.bids, tricks: entry.tricks, points: entry.points });
  s.lastHand = entry;
  const [a, b] = s.teamScores;
  if ((a >= s.target || b >= s.target) && a !== b) return finish(s);
  if (s.hand >= 40) return finish(s); // a safety stop for endless low-scoring games
  startHand(s);
}

// For a seat whose player has left: bid 2, then play the lowest legal card.
export function defaultAction(s, seat) {
  if (s.phase === 'bid') return { type: 'bid', n: 2 };
  const ok = [...playable(s, seat)].sort((a, b) => rankValue(a) - rankValue(b));
  return { type: 'play', card: ok[0] };
}

function autoplay(s) {
  for (let guard = 0; guard < 200 && s.phase !== 'over' && s.resigned[s.turn]; guard++) act(s, s.turn, defaultAction(s, s.turn));
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  const [a, b] = s.teamScores;
  const winTeam = a === b ? null : a > b ? 0 : 1;
  const place = (i) => (s.resigned[i] ? 3 : winTeam === null || team(i) === winTeam ? 1 : 2);
  const order = [0, 1, 2, 3].sort((x, y) => place(x) - place(y) || x - y);
  const ranking = order.map((seat) => ({ seat, place: place(seat), score: s.teamScores[team(seat)], resigned: s.resigned[seat],
    detail: `${s.resigned[seat] ? 'left · ' : ''}team ${s.teamScores[team(seat)]}` }));
  s.result = { winners: order.filter((i) => place(i) === 1), ranking, draw: winTeam === null, reason: 'target' };
}

export function viewFor(s, seat) {
  return { ...s, seed: undefined, hands: s.hands.map((h, i) => (i === seat ? h : h.length)) };
}
