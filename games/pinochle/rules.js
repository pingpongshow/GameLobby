// Pinochle for 4 players in two partnerships (seats 1 & 3 against seats 2 & 4). Pure functions shared by
// the server and the browser.
//
// 48-card deck (two each of A 10 K Q J 9 in four suits), 12 cards each. An auction starting left of the
// dealer: the minimum bid is 250, raises are in tens, and a pass is final. If everyone passes the dealer
// is stuck with 250. The high bidder names trumps; every hand's meld is worked out and shown. The bidder
// leads; follow suit and beat the winning card if you can, trump if you can't follow (over-trumping if
// you can). Of two identical cards the first played wins. A, 10 and K count 10 each and the last trick 10
// (250 in all). A team's meld counts only if it takes at least one counter or the last trick. The bidding
// team must make its bid with meld + counters or loses the bid. Game to 1500 (or 500); if both teams get
// there on the same hand, the bidding team wins.
import { newSeed, shuffle } from '../_lib/rng.js';
import { newDeck, legalCards, trickWinner, isCounter, power, suitOf, SUITS, sortCards } from './deck.js';
import { meldFor } from './meld.js';
import { removeCard } from '../_lib/tricks.js';

export { meldFor, legalCards, trickWinner, isCounter, power, sortCards };
export const MIN_BID = 250, MAX_BID = 2000, LAST_TRICK = 10;
export const team = (seat) => seat % 2;
export const partner = (seat) => (seat + 2) % 4;

export function createGame(players = 4, { target = 1500, seed = newSeed() } = {}) {
  if (players !== 4) throw new Error('Pinochle is a 4-player game');
  const s = { players, target, seed, hand: 0, dealer: 3, phase: 'bid', hands: [], bids: [], highBid: null, highBidder: null,
    declarer: null, bid: null, stuck: false, trump: null, meld: null, turn: 0, trick: [], lastTrick: null, trickNo: 0,
    tricksWon: [0, 0, 0, 0], counters: [0, 0], points: [0, 0], teamScores: [0, 0], history: [],
    moves: 0, last: null, lastHand: null, resigned: [false, false, false, false], result: null };
  startHand(s);
  return s;
}

function startHand(s) {
  s.hand++;
  s.dealer = (s.dealer + 1) % 4;
  const deck = shuffle(s, newDeck());
  s.hands = [0, 1, 2, 3].map((i) => deck.slice(i * 12, i * 12 + 12));
  s.bids = [null, null, null, null]; // a number, or 'pass'
  s.highBid = null; s.highBidder = null; s.declarer = null; s.bid = null; s.stuck = false; s.trump = null; s.meld = null;
  s.trick = []; s.lastTrick = null; s.trickNo = 0; s.tricksWon = [0, 0, 0, 0]; s.counters = [0, 0]; s.points = [0, 0];
  s.phase = 'bid';
  s.turn = (s.dealer + 1) % 4;
  autoplay(s);
}

export const minNextBid = (s) => (s.highBid === null ? MIN_BID : s.highBid + 10);

export function playable(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  return legalCards(s.hands[seat], s.trick, s.trump);
}

export function legalActions(s, seat) {
  if (s.phase === 'over' || s.turn !== seat) return [];
  if (s.phase === 'bid') return [{ type: 'pass' }, { type: 'bid', amount: minNextBid(s) }];
  if (s.phase === 'trump') return SUITS.map((suit) => ({ type: 'trump', suit }));
  return playable(s, seat).map((card) => ({ type: 'play', card }));
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat > 3) return fail('Not a player');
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

const nextBidder = (s, from) => { for (let k = 1; k <= 4; k++) { const i = (from + k) % 4; if (s.bids[i] !== 'pass') return i; } return from; };

function act(s, seat, action) {
  if (s.phase === 'bid') {
    if (action.type === 'pass') {
      s.bids[seat] = 'pass';
      s.last = { seat, type: 'pass' };
    } else if (action.type === 'bid') {
      const a = action.amount;
      if (!Number.isInteger(a) || a % 10 !== 0) return 'Bids go up in tens';
      if (a < minNextBid(s)) return `Bid at least ${minNextBid(s)}`;
      if (a > MAX_BID) return `The highest bid is ${MAX_BID}`;
      s.bids[seat] = a; s.highBid = a; s.highBidder = seat;
      s.last = { seat, type: 'bid', amount: a };
    } else return 'Bid or pass';
    s.moves++;
    const passed = s.bids.filter((b) => b === 'pass').length;
    if (passed === 3 && s.highBidder !== null) return winAuction(s, s.highBidder, s.highBid, false);
    if (passed >= 3 && s.highBidder === null) return winAuction(s, s.dealer, MIN_BID, true); // dealer stuck
    s.turn = nextBidder(s, seat);
    return null;
  }
  if (s.phase === 'trump') {
    if (action.type !== 'trump') return 'Name trumps';
    if (!SUITS.includes(action.suit)) return 'Pick a suit';
    s.trump = action.suit;
    s.meld = s.hands.map((h) => meldFor(h, s.trump));
    s.phase = 'play';
    s.turn = s.declarer;
    s.moves++;
    s.last = { seat, type: 'trump', suit: action.suit };
    return null;
  }
  if (action.type !== 'play') return 'Play a card';
  if (!s.hands[seat].includes(action.card)) return 'That card is not in your hand';
  if (!playable(s, seat).includes(action.card)) {
    const led = suitOf(s.trick[0].card);
    if (s.hands[seat].some((c) => suitOf(c) === led)) return suitOf(action.card) === led ? 'You must beat the winning card if you can' : 'You must follow suit';
    return suitOf(action.card) === s.trump ? 'You must over-trump if you can' : 'You must trump if you can';
  }
  removeCard(s.hands[seat], action.card);
  s.trick.push({ seat, card: action.card });
  s.moves++;
  s.last = { seat, type: 'play', card: action.card };
  if (s.trick.length < 4) { s.turn = (seat + 1) % 4; return null; }
  const winner = trickWinner(s.trick, s.trump);
  const t = team(winner);
  const n = s.trick.filter((p) => isCounter(p.card)).length;
  s.counters[t] += n;
  s.points[t] += 10 * n;
  s.tricksWon[winner]++;
  s.trickNo++;
  if (s.trickNo === 12) { s.points[t] += LAST_TRICK; s.lastTrickTeam = t; }
  s.lastTrick = { cards: s.trick, winner, points: 10 * n + (s.trickNo === 12 ? LAST_TRICK : 0) };
  s.last.trickWinner = winner;
  s.trick = [];
  s.turn = winner;
  if (s.trickNo === 12) endHand(s);
  return null;
}

function winAuction(s, seat, amount, stuck) {
  s.declarer = seat; s.bid = amount; s.stuck = stuck;
  s.phase = 'trump';
  s.turn = seat;
  return null;
}

// Score a hand for both teams. meld: [seat totals], points: [team trick points], took: [team took a counter or last trick].
export function scoreHand({ declarer, bid, meld, points, took }) {
  const D = team(declarer);
  return [0, 1].map((t) => {
    const m = meld[t] + meld[t + 2];
    const counted = took[t] ? m : 0;
    const got = counted + points[t];
    if (t === D) return got >= bid ? { score: got, made: true, meld: counted, lostMeld: m - counted, points: points[t] }
      : { score: -bid, made: false, meld: counted, lostMeld: m - counted, points: points[t] };
    return { score: got, meld: counted, lostMeld: m - counted, points: points[t] };
  });
}

function endHand(s) {
  const took = [0, 1].map((t) => s.counters[t] > 0 || s.lastTrickTeam === t);
  const res = scoreHand({ declarer: s.declarer, bid: s.bid, meld: s.meld.map((m) => m.total), points: s.points, took });
  for (const t of [0, 1]) s.teamScores[t] += res[t].score;
  s.lastHand = { hand: s.hand, declarer: s.declarer, bid: s.bid, stuck: s.stuck, trump: s.trump, res, meld: s.meld, scores: s.teamScores.slice() };
  s.history.push({ declarer: s.declarer, bid: s.bid, trump: s.trump, points: res.map((r) => r.score) });
  delete s.lastTrickTeam;
  const D = team(s.declarer);
  const over = s.teamScores.map((x) => x >= s.target);
  if (over[D]) return finish(s, D);
  if (over[1 - D]) return finish(s, 1 - D);
  if (s.hand >= 50) return finish(s); // safety stop
  startHand(s);
}

// For a seat whose player has left (or a timed-out turn): pass, name the suit with the most meld + cards,
// play the lowest legal card.
export function defaultAction(s, seat) {
  if (s.phase === 'bid') return { type: 'pass' };
  if (s.phase === 'trump') {
    const v = (suit) => meldFor(s.hands[seat], suit).total + 10 * s.hands[seat].filter((c) => suitOf(c) === suit).length;
    return { type: 'trump', suit: [...SUITS].sort((a, b) => v(b) - v(a))[0] };
  }
  const ok = playable(s, seat).sort((a, b) => isCounter(a) - isCounter(b) || power(a) - power(b));
  return { type: 'play', card: ok[0] };
}

function autoplay(s) {
  for (let guard = 0; guard < 400 && s.phase !== 'over' && s.resigned[s.turn]; guard++) act(s, s.turn, defaultAction(s, s.turn));
}

function finish(s, winTeam = null) {
  s.phase = 'over';
  s.turn = null;
  if (winTeam === null) { const [a, b] = s.teamScores; winTeam = a === b ? null : a > b ? 0 : 1; }
  const place = (i) => (s.resigned[i] && !s.resigned.every(Boolean) ? 3 : winTeam === null || team(i) === winTeam ? 1 : 2);
  const order = [0, 1, 2, 3].sort((x, y) => place(x) - place(y) || x - y);
  const ranking = order.map((seat) => ({ seat, place: place(seat), score: s.teamScores[team(seat)], resigned: s.resigned[seat],
    detail: `${s.resigned[seat] ? 'left · ' : ''}team ${s.teamScores[team(seat)]}` }));
  // Places must start at 1 and winners come first.
  const min = Math.min(...ranking.map((r) => r.place));
  for (const r of ranking) r.place -= min - 1;
  s.result = { winners: ranking.filter((r) => r.place === 1 && !r.resigned).map((r) => r.seat), ranking, draw: winTeam === null };
}

export function viewFor(s, seat) {
  return { ...s, seed: undefined, hands: s.hands.map((h, i) => (i === seat ? h : h.length)) };
}
