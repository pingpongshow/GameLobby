// Nine Men's Morris. Pure functions shared by the server and the browser.
//
// 24 points, numbered row by row on a 7x7 grid (see POS). board[p]: 0 empty, 1 = seat 0 (Light, moves first), 2 = seat 1 (Dark).
// A turn is one action: place a piece (while you still have pieces in hand) or move one. If it closes a mill the same
// player then sends a second action, `remove`, while `removing` is true.
// State: { board, hand:[n,n], turn, removing, phase:'play'|'over', moves, quiet, history, last, opts, resigned, result }
//   opts: { fly, drawMoves, repetition }

export const PIECES = 9;
export const POS = [
  [0, 0], [0, 3], [0, 6],
  [1, 1], [1, 3], [1, 5],
  [2, 2], [2, 3], [2, 4],
  [3, 0], [3, 1], [3, 2], [3, 4], [3, 5], [3, 6],
  [4, 2], [4, 3], [4, 4],
  [5, 1], [5, 3], [5, 5],
  [6, 0], [6, 3], [6, 6],
];
export const MILLS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11], [12, 13, 14], [15, 16, 17], [18, 19, 20], [21, 22, 23],
  [0, 9, 21], [3, 10, 18], [6, 11, 15], [1, 4, 7], [16, 19, 22], [8, 12, 17], [5, 13, 20], [2, 14, 23],
];
export const ADJ = POS.map(() => []);
for (const [a, b, c] of MILLS) { ADJ[a].push(b); ADJ[b].push(a, c); ADJ[c].push(b); }
export const MILLS_AT = POS.map((_, p) => MILLS.filter((m) => m.includes(p)));

export const DEFAULTS = { fly: true, drawMoves: 50, repetition: true };
const piece = (seat) => seat + 1;
const fail = (error) => ({ ok: false, error });
const isPoint = (p) => Number.isInteger(p) && p >= 0 && p < 24;

export function createGame(players = 2, options = {}) {
  if (players !== 2) throw new Error("Nine Men's Morris is a 2-player game");
  const opts = {
    fly: options.fly ?? DEFAULTS.fly,
    drawMoves: options.drawMoves ?? DEFAULTS.drawMoves,
    repetition: options.repetition ?? DEFAULTS.repetition,
  };
  return { board: Array(24).fill(0), hand: [PIECES, PIECES], turn: 0, removing: false, phase: 'play', moves: 0, quiet: 0,
    history: {}, last: null, opts, resigned: [false, false], result: null };
}

export const onBoard = (board, seat) => board.reduce((a, v) => a + (v === piece(seat) ? 1 : 0), 0);
export const inMill = (board, p) => board[p] !== 0 && MILLS_AT[p].some((m) => m.every((q) => board[q] === board[p]));
export const canFly = (board, hand, seat, fly) => fly && hand[seat] === 0 && onBoard(board, seat) === 3;

// Points of `seat` that may be removed: those not in a mill, unless every one is in a mill.
export function removable(board, seat) {
  const mine = [];
  for (let p = 0; p < 24; p++) if (board[p] === piece(seat)) mine.push(p);
  const free = mine.filter((p) => !inMill(board, p));
  return free.length ? free : mine;
}

// Basic moves for `seat` (ignores `removing`): [{ from (or null when placing), to }].
export function stepMoves(board, hand, seat, fly) {
  const out = [];
  if (hand[seat] > 0) {
    for (let p = 0; p < 24; p++) if (!board[p]) out.push({ from: null, to: p });
    return out;
  }
  const flying = canFly(board, hand, seat, fly);
  for (let p = 0; p < 24; p++) {
    if (board[p] !== piece(seat)) continue;
    if (flying) { for (let q = 0; q < 24; q++) if (!board[q]) out.push({ from: p, to: q }); }
    else for (const q of ADJ[p]) if (!board[q]) out.push({ from: p, to: q });
  }
  return out;
}

// Would moving/placing to `to` (leaving `from`) close a mill?
export function closesMill(board, seat, from, to) {
  const v = piece(seat);
  return MILLS_AT[to].some((m) => m.every((q) => q === to || (q !== from && board[q] === v)));
}

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  if (s.removing) return removable(s.board, 1 - seat).map((at) => ({ type: 'remove', at }));
  return stepMoves(s.board, s.hand, seat, s.opts.fly)
    .map((m) => (m.from === null ? { type: 'place', to: m.to } : { type: 'move', from: m.from, to: m.to }));
}

const posKey = (s) => s.board.join('') + s.hand.join(',') + s.turn;

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (seat !== 0 && seat !== 1) return fail('Not a player');
  if (action.type === 'resign') {
    const s = structuredClone(state);
    s.resigned[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    finish(s, [1 - seat], 'resigned');
    return { ok: true, state: s };
  }
  if (seat !== state.turn) return fail('It is not your turn');
  const { type } = action;
  if (state.removing) {
    if (type !== 'remove') return fail('You formed a mill: remove one of your opponent\'s pieces first');
    if (!isPoint(action.at)) return fail('Bad point');
    if (state.board[action.at] !== piece(1 - seat)) return fail('There is no opposing piece there');
    if (!removable(state.board, 1 - seat).includes(action.at)) return fail('That piece is in a mill; take one that is not');
    const s = structuredClone(state);
    s.board[action.at] = 0;
    s.removing = false;
    s.moves++;
    s.quiet = 0;
    s.history = {};
    s.last = { seat, type: 'remove', at: action.at, prev: state.last };
    endTurn(s, seat);
    return { ok: true, state: s };
  }
  if (type === 'remove') return fail('You have not formed a mill');
  let from = null;
  const to = action.to;
  if (!isPoint(to)) return fail('Bad point');
  if (state.board[to]) return fail('That point is taken');
  if (type === 'place') {
    if (state.hand[seat] === 0) return fail('All your pieces are on the board: move one');
  } else if (type === 'move') {
    if (state.hand[seat] > 0) return fail('Place all your pieces before moving');
    from = action.from;
    if (!isPoint(from) || state.board[from] !== piece(seat)) return fail('That is not your piece');
    if (!ADJ[from].includes(to) && !canFly(state.board, state.hand, seat, state.opts.fly)) return fail('Pieces move along a line to the next point');
  } else return fail('Unknown action');
  const s = structuredClone(state);
  // A mill only lets you remove something if the opponent has a piece on the board.
  const mill = closesMill(s.board, seat, from, to) && onBoard(s.board, 1 - seat) > 0;
  if (from !== null) s.board[from] = 0; else s.hand[seat]--;
  s.board[to] = piece(seat);
  s.moves++;
  s.last = { seat, type, from, to, mill };
  if (mill) { s.removing = true; return { ok: true, state: s }; }
  if (s.hand[0] === 0 && s.hand[1] === 0) s.quiet++;
  endTurn(s, seat);
  return { ok: true, state: s };
}

// Hand the turn on and check for the end of the game. Mutates s.
function endTurn(s, seat) {
  const other = 1 - seat;
  s.turn = other;
  if (onBoard(s.board, other) + s.hand[other] < 3) return finish(s, [seat], 'pieces');
  if (!stepMoves(s.board, s.hand, other, s.opts.fly).length) return finish(s, [seat], 'blocked');
  if (s.opts.drawMoves && s.quiet >= s.opts.drawMoves) return finish(s, [0, 1], 'quiet');
  if (s.opts.repetition && s.hand[0] === 0 && s.hand[1] === 0) {
    const k = posKey(s);
    s.history[k] = (s.history[k] || 0) + 1;
    if (s.history[k] >= 3) return finish(s, [0, 1], 'repetition');
  }
}

function finish(s, winners, reason) {
  s.phase = 'over';
  s.turn = null;
  s.removing = false;
  const scores = [0, 1].map((i) => onBoard(s.board, i) + s.hand[i]);
  const ranking = [0, 1]
    .sort((a, b) => (winners.includes(b) - winners.includes(a)) || a - b)
    .map((seat) => ({ seat, place: winners.includes(seat) ? 1 : 2, score: scores[seat], resigned: s.resigned[seat],
      detail: s.resigned[seat] ? 'resigned' : `${scores[seat]} pieces left` }));
  s.result = { scores, winners, ranking, reason, draw: winners.length === 2 };
}

// What a seat (or a spectator, -1) sees: everything except the repetition bookkeeping. Nothing is hidden in this game.
export function viewFor(s, seat) {
  const { history, ...rest } = s;
  return structuredClone(rest);
}
