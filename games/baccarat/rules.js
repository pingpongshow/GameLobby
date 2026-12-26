// Baccarat (punto banco) for 1-6 players with play chips. Pure functions shared by the server and the browser.
//
// Each round, players bet in seat order and press Done; then one coup is dealt from an 8-deck shoe
// by the fixed drawing rules (nobody makes a choice), and every bet is settled.
// Bets: 'player' 1:1; 'banker' 1:1 less 5% commission (rounded down); 'tie' 8:1, and on a tie Player
// and Banker bets push; 'ppair' / 'bpair' 11:1 when that side's first two cards are the same rank.
// The shoe is reshuffled before a round once it is past the cut card (fewer than CUT cards left).
import { newSeed, shuffle } from '../_lib/rng.js';
import { newDeck } from '../_lib/cards.js';

export const DECKS = 8;
export const CUT = 16;
export const MIN_CHIP = 5;
export const KINDS = ['player', 'banker', 'tie', 'ppair', 'bpair'];
export const LABELS = { player: 'Player', banker: 'Banker', tie: 'Tie', ppair: 'Player Pair', bpair: 'Banker Pair' };

// A = 1, 2-9 face value, 10 and pictures 0.
export const cardPoints = (c) => (c[0] === 'A' ? 1 : 'TJQK'.includes(c[0]) ? 0 : Number(c[0]));
export const handTotal = (cards) => cards.reduce((a, c) => a + cardPoints(c), 0) % 10;

// The Banker's third-card rule. playerThird is the points value (0-9) of the Player's third card,
// or null when the Player stood on two cards.
export function bankerDraws(bankerTotal, playerThird) {
  if (playerThird === null) return bankerTotal <= 5;
  switch (bankerTotal) {
    case 0: case 1: case 2: return true;
    case 3: return playerThird !== 8;
    case 4: return playerThird >= 2 && playerThird <= 7;
    case 5: return playerThird >= 4 && playerThird <= 7;
    case 6: return playerThird === 6 || playerThird === 7;
    default: return false;
  }
}

// Deal one coup. draw() returns the next card. Cards go Player, Banker, Player, Banker, then any third cards.
export function playCoup(draw) {
  const player = [draw()], banker = [draw()];
  player.push(draw()); banker.push(draw());
  const p2 = handTotal(player), b2 = handTotal(banker);
  const natural = p2 >= 8 || b2 >= 8;
  let playerThird = null;
  if (!natural) {
    if (p2 <= 5) { const c = draw(); player.push(c); playerThird = cardPoints(c); }
    if (bankerDraws(b2, playerThird)) banker.push(draw());
  }
  const pt = handTotal(player), bt = handTotal(banker);
  return {
    player, banker, playerTotal: pt, bankerTotal: bt, natural,
    winner: pt > bt ? 'player' : bt > pt ? 'banker' : 'tie',
    playerPair: player[0][0] === player[1][0], bankerPair: banker[0][0] === banker[1][0],
  };
}

// Chips back (stake included) for one bet on a finished coup.
export function settleBet(kind, amount, coup) {
  const w = coup.winner;
  switch (kind) {
    case 'player': return w === 'player' ? amount * 2 : w === 'tie' ? amount : 0;
    case 'banker': return w === 'banker' ? amount + Math.floor(amount * 0.95) : w === 'tie' ? amount : 0;
    case 'tie': return w === 'tie' ? amount * 9 : 0;
    case 'ppair': return coup.playerPair ? amount * 12 : 0;
    case 'bpair': return coup.bankerPair ? amount * 12 : 0;
    default: return 0;
  }
}

export function createGame(players = 1, { rounds = 30, chips = 1000, seed = newSeed() } = {}) {
  if (players < 1 || players > 6) throw new Error('Baccarat takes 1-6 players');
  const s = {
    players, rounds, startChips: chips, chips: Array(players).fill(chips), seed, shoe: [],
    phase: 'bet', round: 0, turn: 0, bets: [], done: [],
    out: Array(players).fill(false), resigned: Array(players).fill(false),
    moves: 0, last: null, lastCoup: null, roads: [], reshuffled: false, result: null,
  };
  startRound(s);
  return s;
}

function startRound(s) {
  s.round++;
  s.reshuffled = false;
  if (s.shoe.length < CUT) { s.shoe = shuffle(s, newDeck(DECKS)); s.reshuffled = true; }
  s.phase = 'bet';
  s.bets = Array.from({ length: s.players }, () => ({}));
  s.done = s.out.slice();
  s.turn = s.done.findIndex((d) => !d);
}

export const staked = (bets) => Object.values(bets ?? {}).reduce((a, b) => a + b, 0);

export function legalActions(s, seat) {
  if (s.phase !== 'bet' || s.turn !== seat) return [];
  return [{ type: 'deal' }, ...(s.chips[seat] >= MIN_CHIP ? [{ type: 'bet', kind: 'banker', amount: MIN_CHIP }] : [])];
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail('Not a player');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    if (s.resigned[seat]) return fail('You have already left');
    s.resigned[seat] = true;
    s.out[seat] = true;
    s.chips[seat] += staked(s.bets[seat]);
    s.bets[seat] = {};
    s.done[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    advance(s);
    return { ok: true, state: s };
  }
  if (seat !== s.turn) return fail('It is not your turn to bet');
  switch (action.type) {
    case 'bet': {
      if (!KINDS.includes(action.kind)) return fail('Unknown bet');
      const a = action.amount;
      if (!Number.isInteger(a) || a < MIN_CHIP || a % MIN_CHIP) return fail(`Chips come in steps of ${MIN_CHIP}`);
      if (a > s.chips[seat]) return fail('You do not have that many chips');
      s.chips[seat] -= a;
      s.bets[seat][action.kind] = (s.bets[seat][action.kind] ?? 0) + a;
      s.moves++;
      s.last = { seat, type: 'bet', kind: action.kind, amount: a };
      return { ok: true, state: s };
    }
    case 'clear': {
      const back = staked(s.bets[seat]);
      if (!back) return fail('You have no bets to take back');
      s.chips[seat] += back;
      s.bets[seat] = {};
      s.moves++;
      s.last = { seat, type: 'clear' };
      return { ok: true, state: s };
    }
    case 'deal':
      s.done[seat] = true;
      s.moves++;
      s.last = { seat, type: 'done' };
      advance(s);
      return { ok: true, state: s };
    default: return fail('Unknown action');
  }
}

function advance(s) {
  if (s.phase !== 'bet') return;
  const next = s.done.findIndex((d) => !d);
  if (next >= 0) { s.turn = next; return; }
  if (s.out.every(Boolean)) return finish(s);
  deal(s);
}

function deal(s) {
  const coup = playCoup(() => s.shoe.pop());
  const results = s.bets.map((bets, seat) => {
    let back = 0;
    const lines = Object.entries(bets).map(([kind, amount]) => {
      const paid = settleBet(kind, amount, coup);
      back += paid;
      return { kind, amount, paid, net: paid - amount, outcome: paid > amount ? 'win' : paid === amount ? 'push' : 'lose' };
    });
    s.chips[seat] += back;
    return { seat, lines, net: lines.reduce((a, l) => a + l.net, 0) };
  });
  s.lastCoup = { round: s.round, ...coup, results };
  s.roads = [...s.roads, { w: coup.winner[0].toUpperCase(), p: coup.playerTotal, b: coup.bankerTotal, pp: coup.playerPair, bp: coup.bankerPair }].slice(-60);
  for (let i = 0; i < s.players; i++) if (!s.out[i] && s.chips[i] < MIN_CHIP) s.out[i] = true;
  if (s.round >= s.rounds || s.out.every(Boolean)) return finish(s);
  startRound(s);
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  for (let i = 0; i < s.players; i++) { s.chips[i] += staked(s.bets[i]); s.bets[i] = {}; }
  const seats = [...Array(s.players).keys()];
  const score = (i) => (s.resigned[i] ? -1 : s.chips[i]);
  const best = Math.max(...seats.map(score));
  const winners = seats.filter((i) => !s.resigned[i] && s.chips[i] === best);
  const order = seats.sort((a, b) => score(b) - score(a) || a - b);
  const ranking = order.map((seat) => ({
    seat, place: 1 + order.filter((o) => score(o) > score(seat)).length, score: s.chips[seat], resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'left the table' : `${s.chips[seat]} chips (${s.chips[seat] >= s.startChips ? '+' : ''}${s.chips[seat] - s.startChips})`,
  }));
  s.result = { winners, ranking, draw: winners.length > 1 && winners.length === s.players, reason: 'rounds' };
}

// The shoe order and the seed never leave the server; a count of cards left is enough.
export const viewFor = (s) => ({ ...s, seed: undefined, shoe: undefined, shoeLeft: s.shoe.length });
