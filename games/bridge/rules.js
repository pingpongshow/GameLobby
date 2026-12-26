// Contract bridge for 4 players, Chicago style: sets of four deals with fixed vulnerability, scored with the
// duplicate table. North/South (seats 0 & 2) play East/West (seats 1 & 3). Pure functions shared by the
// server and the browser.
//
// Each deal: 13 cards each; an auction starting with the dealer (bids 1♣..7NT, pass, double, redouble).
// Four passes at the start: the deal is passed out and scores 0. Otherwise the last bid is the contract;
// the declarer is the first of the winning side to have named its strain, and their partner is dummy.
// The player left of the declarer leads; dummy's hand is then shown to everyone and the declarer plays it.
// Follow suit if you can; the highest trump wins, else the highest card of the suit led.
import { newSeed, shuffle } from '../_lib/rng.js';
import { newDeck } from '../_lib/cards.js';
import { removeCard } from '../_lib/tricks.js';
import {
  team, partner, nextSeat, vulnerability, auctionInfo, legalCalls, contractOf, scoreContract, actorFor, legalCards,
  winnerOf, STRAINS,
} from './core.js';
import { chooseAction } from './bot.js';

export * from './core.js';

export function createGame(players = 4, { deals = 4, seed = newSeed() } = {}) {
  if (players !== 4) throw new Error('Bridge is a 4-player game');
  const s = {
    players, deals, seed, dealNo: 0, dealer: 0, vul: [false, false], phase: 'auction', hands: [], dealt: null,
    auction: [], contract: null, dummy: null, turn: 0, toPlay: null, trick: [], lastTrick: null, played: [], trickNo: 0,
    won: [0, 0], history: [], totals: [0, 0], moves: 0, last: null, lastDeal: null,
    resigned: [false, false, false, false], result: null,
  };
  startDeal(s);
  return s;
}

function startDeal(s) {
  if (s.dealNo >= s.deals) return finish(s);
  s.dealNo++;
  s.dealer = (s.dealNo - 1) % 4;
  s.vul = vulnerability(s.dealNo);
  const deck = shuffle(s, newDeck());
  s.hands = [0, 1, 2, 3].map((i) => deck.slice(i * 13, i * 13 + 13));
  s.dealt = s.hands.map((h) => h.slice());
  s.auction = []; s.contract = null; s.dummy = null; s.toPlay = null;
  s.trick = []; s.lastTrick = null; s.played = []; s.trickNo = 0; s.won = [0, 0];
  s.phase = 'auction';
  s.turn = s.dealer;
}

// Cards the player on turn may play (from dummy's hand when the declarer plays for dummy).
// Works on the full state and on a seat's view (where dummy's cards are in dummyCards).
export function playable(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  const hand = Array.isArray(s.hands[s.toPlay]) ? s.hands[s.toPlay] : s.dummyCards;
  return Array.isArray(hand) ? legalCards(hand, s.trick) : [];
}

export function legalActions(s, seat) {
  if (s.phase === 'over' || s.turn !== seat) return [];
  if (s.phase === 'auction') return legalCalls(s.auction, seat).map(callToAction);
  return playable(s, seat).map((card) => ({ type: 'play', card }));
}

export function callToAction(call) {
  if (call === 'P') return { type: 'pass' };
  if (call === 'X') return { type: 'double' };
  if (call === 'XX') return { type: 'redouble' };
  return { type: 'bid', level: Number(call[0]), strain: call[1] };
}

export function actionToCall(a) {
  if (a.type === 'pass') return 'P';
  if (a.type === 'double') return 'X';
  if (a.type === 'redouble') return 'XX';
  if (a.type === 'bid' && Number.isInteger(a.level) && a.level >= 1 && a.level <= 7 && STRAINS.includes(a.strain)) return `${a.level}${a.strain}`;
  return null;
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
  if (seat !== s.turn) {
    if (s.phase === 'play' && seat === s.dummy && s.toPlay === s.dummy) return fail('Your partner, the declarer, plays dummy\'s cards');
    return fail('It is not your turn');
  }
  const err = act(s, seat, action);
  if (err) return fail(err);
  autoplay(s);
  return { ok: true, state: s };
}

function act(s, seat, action) {
  if (s.phase === 'auction') {
    if (action.type === 'play') return 'The auction is not over yet';
    const call = actionToCall(action);
    if (!call) return 'Make a call: a bid, pass, double or redouble';
    if (!legalCalls(s.auction, seat).includes(call)) {
      if (call === 'X') return 'You can only double the opponents\' last bid';
      if (call === 'XX') return 'You can only redouble when the opponents have doubled your side';
      return 'A bid must be higher than the last one';
    }
    s.auction.push({ seat, call });
    s.moves++;
    s.last = { seat, type: 'call', call };
    const info = auctionInfo(s.auction);
    if (!info.over) { s.turn = nextSeat(seat); return null; }
    if (info.passedOut) { endDeal(s); return null; }
    s.contract = contractOf(s.auction);
    s.dummy = partner(s.contract.declarer);
    s.phase = 'play';
    s.toPlay = nextSeat(s.contract.declarer);
    s.turn = actorFor(s.toPlay, s.contract);
    return null;
  }
  if (action.type !== 'play') return 'Play a card';
  const hand = s.hands[s.toPlay];
  if (!hand.includes(action.card)) return s.toPlay === seat ? 'That card is not in your hand' : 'That card is not in dummy\'s hand';
  if (!legalCards(hand, s.trick).includes(action.card)) return 'You must follow suit';
  const who = s.toPlay;
  removeCard(hand, action.card);
  s.trick.push({ seat: who, card: action.card });
  s.moves++;
  s.last = { seat: who, by: seat, type: 'play', card: action.card };
  if (s.trick.length < 4) {
    s.toPlay = nextSeat(who);
  } else {
    const winner = winnerOf(s.trick, s.contract.strain);
    s.won[team(winner)]++;
    s.lastTrick = { cards: s.trick, winner };
    s.played.push({ cards: s.trick, winner });
    s.last.trickWinner = winner;
    s.trick = [];
    s.trickNo++;
    s.toPlay = winner;
    if (s.trickNo === 13) { endDeal(s); return null; }
  }
  s.turn = actorFor(s.toPlay, s.contract);
  return null;
}

function endDeal(s) {
  const c = s.contract;
  const points = [0, 0];
  let tricks = null;
  if (c) {
    const side = team(c.declarer);
    tricks = s.won[side];
    const sc = scoreContract(c, s.vul[side], tricks);
    if (sc >= 0) points[side] = sc; else points[1 - side] = -sc;
  }
  s.totals[0] += points[0];
  s.totals[1] += points[1];
  const entry = { deal: s.dealNo, dealer: s.dealer, vul: s.vul.slice(), contract: c, tricks, points };
  s.history.push(entry);
  s.lastDeal = { ...entry, auction: s.auction, hands: s.dealt, lastTrick: s.lastTrick, won: s.won.slice() };
  startDeal(s);
}

// The move made for a seat whose turn timer ran out, or for a player who has left: what the computer would do.
export function defaultAction(s, seat, opts) {
  let a = null;
  try { a = chooseAction(viewFor(s, seat), seat, 'normal', opts); } catch { a = null; }
  if (a && legalActions(s, seat).some((x) => sameAction(x, a))) return a;
  return s.phase === 'auction' ? { type: 'pass' } : { type: 'play', card: playable(s, seat)[0] };
}

const sameAction = (x, a) => x.type === a.type && x.card === a.card && x.level === a.level && x.strain === a.strain;

function autoplay(s) {
  for (let guard = 0; guard < 2000 && s.phase !== 'over' && s.resigned[s.turn]; guard++) {
    act(s, s.turn, defaultAction(s, s.turn, { samples: 10 }));
  }
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  s.toPlay = null;
  const leftSides = new Set([0, 1, 2, 3].filter((i) => s.resigned[i]).map(team));
  const [a, b] = s.totals;
  let winTeam;
  if (leftSides.size === 1 && !s.resigned.every(Boolean)) winTeam = 1 - [...leftSides][0];
  else winTeam = a === b ? null : a > b ? 0 : 1;
  const place = (i) => (winTeam === null || team(i) === winTeam ? 1 : 2);
  const order = [0, 1, 2, 3].sort((x, y) => place(x) - place(y) || x - y);
  const ranking = order.map((seat) => ({ seat, place: place(seat), score: s.totals[team(seat)], resigned: s.resigned[seat],
    detail: `${s.resigned[seat] ? 'left · ' : ''}${team(seat) ? 'E/W' : 'N/S'} ${s.totals[team(seat)]}` }));
  s.result = { winners: ranking.filter((r) => r.place === 1 && !r.resigned).map((r) => r.seat), ranking, draw: winTeam === null };
}

// What `seat` may see: their own hand, dummy's once the opening lead is made, and counts for the rest.
export function viewFor(s, seat) {
  const exposed = s.phase === 'play' && (s.trickNo > 0 || s.trick.length > 0);
  return {
    ...s, seed: undefined, dealt: undefined,
    hands: s.hands.map((h, i) => (i === seat ? h.slice() : h.length)),
    dummyCards: exposed ? s.hands[s.dummy].slice() : null,
  };
}


