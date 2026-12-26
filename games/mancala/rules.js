// Mancala (Kalah rules). Pure functions shared by the server and the browser.
//
// Board: pits[0..13]. Seat 0 owns pits 0-5 and its store at 6; seat 1 owns
// pits 7-12 and its store at 13. Seeds are sown counter-clockwise (increasing
// index), skipping the opponent's store.
// State: { pits, turn, phase: 'play'|'over', moves, last, resigned, result }

export const PITS = 6;
export const SEEDS = 4;
export const STORE = [6, 13];

export const ownPits = (seat) => (seat === 0 ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12]);
export const ownerOf = (i) => (i < 7 ? 0 : 1);
export const opposite = (i) => 12 - i; // pit straight across (0<->12, 5<->7)

export function createGame(players = 2) {
  if (players !== 2) throw new Error('Mancala is a 2-player game');
  const pits = Array(14).fill(SEEDS);
  pits[6] = 0; pits[13] = 0;
  return { pits, turn: 0, phase: 'play', moves: 0, last: null, resigned: [false, false], result: null };
}

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  return ownPits(seat).filter((i) => s.pits[i] > 0).map((pit) => ({ type: 'sow', pit }));
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (action.type === 'resign') {
    const s = structuredClone(state);
    s.resigned[seat] = true;
    s.last = { seat, type: 'resign' };
    finish(s, 'resigned');
    return { ok: true, state: s };
  }
  if (action.type !== 'sow') return fail('Unknown action');
  if (seat !== state.turn) return fail('It is not your turn');
  const pit = action.pit;
  if (!Number.isInteger(pit) || !ownPits(seat).includes(pit)) return fail('Pick one of your own pits');
  if (state.pits[pit] === 0) return fail('That pit is empty');
  const s = structuredClone(state);
  sow(s, seat, pit);
  return { ok: true, state: s };
}

// Sow from `pit` and apply extra turn, capture and end-of-game rules. Mutates s.
export function sow(s, seat, pit) {
  const p = s.pits;
  let seeds = p[pit];
  p[pit] = 0;
  let i = pit;
  const sown = [];
  while (seeds > 0) {
    i = (i + 1) % 14;
    if (i === STORE[1 - seat]) continue; // never sow into the opponent's store
    p[i]++;
    seeds--;
    sown.push(i);
  }
  const last = { seat, type: 'sow', pit, sown, end: i, extra: false, capture: null };
  // Capture: last seed lands in one of your own pits that was empty, and the
  // pit opposite has seeds: both go to your store.
  if (ownerOf(i) === seat && i !== STORE[seat] && p[i] === 1 && p[opposite(i)] > 0) {
    const taken = p[opposite(i)] + 1;
    last.capture = { pit: i, from: opposite(i), seeds: taken };
    p[STORE[seat]] += taken;
    p[i] = 0;
    p[opposite(i)] = 0;
  }
  s.moves++;
  s.last = last;
  // The game ends when either side has no seeds left in its pits.
  if (ownPits(0).every((k) => p[k] === 0) || ownPits(1).every((k) => p[k] === 0)) {
    sweep(s);
    finish(s, 'side-empty');
    return;
  }
  if (i === STORE[seat]) last.extra = true; // last seed in your own store: go again
  else s.turn = 1 - seat;
}

// Seeds still in a side's pits go to that side's store.
export function sweep(s) {
  const swept = [0, 0];
  for (const seat of [0, 1]) {
    for (const k of ownPits(seat)) { swept[seat] += s.pits[k]; s.pits[STORE[seat]] += s.pits[k]; s.pits[k] = 0; }
  }
  if (s.last) s.last.swept = swept;
}

function finish(s, reason) {
  s.phase = 'over';
  s.turn = null;
  const scores = [s.pits[STORE[0]], s.pits[STORE[1]]];
  let winners;
  if (s.resigned[0] || s.resigned[1]) winners = [s.resigned[0] ? 1 : 0];
  else if (scores[0] === scores[1]) winners = [0, 1];
  else winners = [scores[0] > scores[1] ? 0 : 1];
  const ranking = [0, 1]
    .sort((a, b) => (winners.includes(b) - winners.includes(a)) || scores[b] - scores[a] || a - b)
    .map((seat) => ({ seat, place: winners.includes(seat) ? 1 : 2, score: scores[seat], resigned: s.resigned[seat], detail: s.resigned[seat] ? 'resigned' : `${scores[seat]} seeds` }));
  s.result = { scores, winners, ranking, reason, draw: winners.length === 2 };
}
