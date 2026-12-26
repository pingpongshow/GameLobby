// Dominoes (the draw game, or the block game) for 2-4 players with a double-six set.
// Pure functions shared by the server and the browser.
//
// Deal 7 tiles each with 2 players, 5 each with 3 or 4; the rest is the boneyard. The first hand is led
// by the player holding the highest double (or, with no doubles out, the heaviest tile); later hands
// by the winner of the previous hand. The line of play has two open ends. On your turn you must play a
// tile that matches an end if you can. If you can't, draw one tile at a time until you can play or the
// boneyard is empty, then pass (the block variant has no drawing: you just pass). The hand ends when
// someone plays their last tile ("dominoes"), or nobody can move (blocked: the lowest pip count wins,
// and a tie for lowest scores nothing). The winner scores the pips left in the other hands, rounded
// to the nearest 5. Play one hand, or to 50 or 100.
import { newSeed } from '../_lib/rng.js';
import { shuffledSet, pips, isDouble, total, matches, otherEnd, handPips, isTile, byWeight } from '../_lib/dominoes.js';

export const MAX_PIP = 6;
export const MAX_HANDS = 60; // safety stop for target games

export const round5 = (n) => Math.round(n / 5) * 5;
export const tilesEach = (players) => (players === 2 ? 7 : 5);

export function createGame(players = 2, { target = 100, block = false, seed = newSeed() } = {}) {
  if (players < 2 || players > 4) throw new Error('Dominoes takes 2-4 players');
  const s = { players, target, block: !!block, seed, hand: 0, phase: 'play', hands: [], boneyard: [], line: [],
    turn: 0, leader: null, passes: 0, knocked: [], scores: Array(players).fill(0), moves: 0, last: null, lastHand: null,
    resigned: Array(players).fill(false), result: null };
  startHand(s);
  return s;
}

export const activeSeats = (s) => [...Array(s.players).keys()].filter((i) => !s.resigned[i]);
const nextSeat = (s, from) => { for (let k = 1; k <= s.players; k++) { const i = (from + k) % s.players; if (!s.resigned[i]) return i; } return from; };

function startHand(s) {
  s.hand++;
  const set = shuffledSet(s, MAX_PIP);
  const n = tilesEach(activeSeats(s).length);
  s.hands = Array.from({ length: s.players }, () => []);
  for (let r = 0; r < n; r++) for (const i of activeSeats(s)) s.hands[i].push(set.pop());
  s.boneyard = set;
  s.line = [];
  s.passes = 0;
  s.knocked = Array.from({ length: s.players }, () => []);
  s.phase = 'play';
  if (s.leader == null || s.resigned[s.leader]) {
    // Highest double leads; with no doubles dealt, the heaviest tile.
    let best = null, who = activeSeats(s)[0];
    for (const i of activeSeats(s)) for (const t of s.hands[i]) {
      const key = (isDouble(t) ? 100 : 0) + total(t) * 2 + (pips(t)[1] / 10);
      if (best == null || key > best) { best = key; who = i; }
    }
    s.leader = who;
  }
  s.turn = s.leader;
}

// The two open ends [left, right], or null before the first tile.
export const ends = (s) => (s.line.length ? [s.line[0].a, s.line.at(-1).b] : null);

// Which ends tile t may go on: [] | ['left'] | ['right'] | ['left','right']. Equal ends count once ('left').
export function fits(s, t) {
  const e = ends(s);
  if (!e) return ['right'];
  const out = [];
  if (matches(t, e[0])) out.push('left');
  if (matches(t, e[1]) && !(e[0] === e[1] && out.length)) out.push('right');
  return out;
}

export const playable = (s, seat) => (s.phase === 'play' && s.turn === seat && Array.isArray(s.hands[seat]) ? s.hands[seat].filter((t) => fits(s, t).length) : []);
const boneyardCount = (s) => (Array.isArray(s.boneyard) ? s.boneyard.length : s.boneyardLeft ?? 0);
export const canDraw = (s, seat) => !s.block && s.phase === 'play' && s.turn === seat && boneyardCount(s) > 0 && !playable(s, seat).length;
export const canPass = (s, seat) => s.phase === 'play' && s.turn === seat && !playable(s, seat).length && (s.block || boneyardCount(s) === 0);

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  const out = [];
  for (const tile of playable(s, seat)) for (const end of fits(s, tile)) out.push({ type: 'play', tile, end });
  if (canDraw(s, seat)) out.push({ type: 'draw' });
  if (canPass(s, seat)) out.push({ type: 'pass' });
  return out;
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail('You are not playing');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    if (s.resigned[seat]) return fail('You have already left');
    s.resigned[seat] = true;
    s.boneyard.unshift(...s.hands[seat]); // their tiles go to the bottom of the boneyard
    s.hands[seat] = [];
    s.moves++;
    s.passes = 0;
    s.last = { seat, type: 'resign' };
    if (activeSeats(s).length < 2) return { ok: true, state: (finish(s), s) };
    if (s.turn === seat) s.turn = nextSeat(s, seat);
    if (s.leader === seat) s.leader = null;
    return { ok: true, state: s };
  }
  if (s.resigned[seat]) return fail('You have left this game');
  if (seat !== s.turn) return fail('It is not your turn');
  switch (action.type) {
    case 'play': {
      const t = action.tile;
      if (!isTile(t, MAX_PIP) || !s.hands[seat].includes(t)) return fail('That tile is not in your hand');
      const where = fits(s, t);
      if (!where.length) { const e = ends(s); return fail(`That tile doesn't match ${e[0] === e[1] ? `the ${e[0]}s` : `${e[0]} or ${e[1]}`}`); }
      let end = action.end;
      if (end == null) {
        if (where.length > 1) return fail('Choose which end to play on');
        end = where[0];
      }
      if (end !== 'left' && end !== 'right') return fail('Play on the left or the right end');
      if (!where.includes(end)) {
        // On an empty line, or with equal ends, either end is the same.
        const e = ends(s);
        if (e && e[0] !== e[1]) return fail(`That tile doesn't fit the ${end} end`);
      }
      s.hands[seat].splice(s.hands[seat].indexOf(t), 1);
      const e = ends(s);
      const [lo, hi] = pips(t);
      if (!e) s.line.push({ t, a: lo, b: hi, seat });
      else if (end === 'left') { const o = otherEnd(t, e[0]); s.line.unshift({ t, a: o, b: e[0], seat }); }
      else { const o = otherEnd(t, e[1]); s.line.push({ t, a: e[1], b: o, seat }); }
      s.moves++;
      s.passes = 0;
      s.last = { seat, type: 'play', tile: t, end };
      if (!s.hands[seat].length) return { ok: true, state: (endHand(s, 'domino'), s) };
      s.turn = nextSeat(s, seat);
      return { ok: true, state: s };
    }
    case 'draw': {
      if (s.block) return fail('There is no drawing in the block game: pass');
      if (playable(s, seat).length) return fail('You have a tile that fits: play it');
      if (!s.boneyard.length) return fail('The boneyard is empty: pass');
      s.hands[seat].push(s.boneyard.pop());
      s.moves++;
      s.last = { seat, type: 'draw' };
      const e = ends(s);
      if (e) s.knocked[seat] = [...new Set([...s.knocked[seat], ...e])];
      return { ok: true, state: s };
    }
    case 'pass': {
      if (playable(s, seat).length) return fail('You have a tile that fits: play it');
      if (!s.block && s.boneyard.length) return fail('Draw from the boneyard until you can play');
      s.moves++;
      s.passes++;
      s.last = { seat, type: 'pass' };
      const e = ends(s);
      if (e) s.knocked[seat] = [...new Set([...s.knocked[seat], ...e])];
      if (s.passes >= activeSeats(s).length) return { ok: true, state: (endHand(s, 'blocked'), s) };
      s.turn = nextSeat(s, seat);
      return { ok: true, state: s };
    }
    default: return fail('Unknown action');
  }
}

function endHand(s, how) {
  const act = activeSeats(s);
  const left = s.hands.map((h) => handPips(h));
  let winner = null;
  if (how === 'domino') winner = s.turn;
  else {
    const low = Math.min(...act.map((i) => left[i]));
    const lows = act.filter((i) => left[i] === low);
    winner = lows.length === 1 ? lows[0] : null;
  }
  const raw = winner == null ? 0 : act.filter((i) => i !== winner).reduce((a, i) => a + left[i], 0);
  const won = round5(raw);
  if (winner != null) s.scores[winner] += won;
  s.lastHand = { hand: s.hand, winner, how, raw, won, pips: left, left: s.hands.map((h) => h.slice()), line: s.line.map((x) => x.t) };
  s.leader = winner != null ? winner : nextSeat(s, s.leader ?? s.turn);
  if (!s.target || s.scores.some((x) => x >= s.target) || s.hand >= MAX_HANDS) return finish(s);
  startHand(s);
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  const seats = [...Array(s.players).keys()];
  const lh = s.lastHand;
  // Target games rank by score; one-hand games by pips left (the domino player has none).
  const pipsLeft = (i) => (lh ? lh.pips[i] : handPips(s.hands[i]));
  const key = (i) => (s.resigned[i] ? -1e9 : s.target ? s.scores[i] : -pipsLeft(i));
  const order = seats.sort((a, b) => key(b) - key(a) || a - b);
  const ranking = order.map((seat) => ({ seat, place: 1 + order.filter((o) => key(o) > key(seat)).length, score: s.scores[seat], resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'left' : s.target ? `${s.scores[seat]} points`
      : lh?.winner === seat ? (lh.how === 'domino' ? `dominoed (+${lh.won})` : `lowest hand (+${lh.won})`) : `${pipsLeft(seat)} pips in hand` }));
  const winners = ranking.filter((r) => r.place === 1 && !r.resigned).map((r) => r.seat);
  s.result = { winners, ranking, draw: winners.length > 1, reason: lh?.how ?? 'left' };
}

export function viewFor(s, seat) {
  const over = s.phase === 'over';
  return { ...s, seed: undefined, boneyard: undefined, boneyardLeft: s.boneyard.length,
    hands: s.hands.map((h, i) => (i === seat || over ? h.slice() : h.length)) };
}

export { byWeight };
