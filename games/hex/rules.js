// Hex. Pure functions shared by the server, the bot and the browser.
//
// The board is an n x n rhombus of hexagons; cell index = r * n + c. Neighbours of (r, c):
//   (r-1, c), (r-1, c+1), (r, c-1), (r, c+1), (r+1, c-1), (r+1, c).
// board[i]: 0 empty, 1 Red (seat 0, moves first, joins the top and bottom edges), 2 Blue (seat 1, joins left and right).
// State: { size, swapRule, board, turn, phase:'play'|'over', moves, placed, canSwap, swapped, last, path, resigned, result }
//   placed: stones placed so far; canSwap: Blue may swap now (right after Red's first stone).
//   path: the winning chain [i, ...] from one edge to the other once the game is won.

export const SIZES = [9, 11, 13];
export const SIZE = 11;
const fail = (error) => ({ ok: false, error });

const NB = new Map();
// Neighbour lists for a board size (cached).
export function neighbours(n) {
  if (NB.has(n)) return NB.get(n);
  const out = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const l = [];
    for (const [dr, dc] of [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0]]) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && cc >= 0 && rr < n && cc < n) l.push(rr * n + cc);
    }
    out.push(l);
  }
  NB.set(n, out);
  return out;
}

// Does colour v (1 Red, 2 Blue) touch the start edge at cell i / the far edge?
const onStart = (v, n, i) => (v === 1 ? i < n : i % n === 0);
const onEnd = (v, n, i) => (v === 1 ? i >= n * (n - 1) : i % n === n - 1);

// The shortest chain of v's stones joining v's two edges, or null. Breadth-first from the start edge.
export function winningPath(board, n, v) {
  const nb = neighbours(n);
  const prev = new Int32Array(n * n).fill(-2);
  const queue = [];
  for (let k = 0; k < n; k++) {
    const i = v === 1 ? k : k * n;
    if (board[i] === v) { prev[i] = -1; queue.push(i); }
  }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    if (onEnd(v, n, i)) {
      const path = [];
      for (let j = i; j !== -1; j = prev[j]) path.push(j);
      return path.reverse();
    }
    for (const j of nb[i]) if (prev[j] === -2 && board[j] === v) { prev[j] = i; queue.push(j); }
  }
  return null;
}

export function createGame(players = 2, options = {}) {
  if (players !== 2) throw new Error('Hex is a 2-player game');
  const size = SIZES.includes(options.size) ? options.size : SIZE;
  return { size, swapRule: options.swap !== false, board: Array(size * size).fill(0), turn: 0, phase: 'play', moves: 0,
    placed: 0, canSwap: false, swapped: false, last: null, path: null, resigned: [false, false], result: null };
}

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  const out = [];
  for (let i = 0; i < s.board.length; i++) if (!s.board[i]) out.push({ type: 'place', r: Math.floor(i / s.size), c: i % s.size });
  if (s.canSwap) out.push({ type: 'swap' });
  return out;
}

export const stones = (board, seat) => board.reduce((a, v) => a + (v === seat + 1 ? 1 : 0), 0);

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (seat !== 0 && seat !== 1) return fail('Not a player');
  if (action.type === 'resign') {
    const s = structuredClone(state);
    s.resigned[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    finish(s, 1 - seat, 'resigned');
    return { ok: true, state: s };
  }
  if (seat !== state.turn) return fail('It is not your turn');
  const n = state.size;
  if (action.type === 'swap') {
    if (!state.canSwap) return fail('You can only swap straight after Red\'s first stone');
    // Swap: Red's stone is replaced by a Blue stone at its mirror image across the long diagonal; Red moves again.
    const s = structuredClone(state);
    const i = s.board.findIndex((v) => v === 1);
    const r = Math.floor(i / n), c = i % n;
    s.board[i] = 0;
    s.board[c * n + r] = 2;
    s.canSwap = false;
    s.swapped = true;
    s.moves++;
    s.last = { seat, type: 'swap', from: { r, c }, r: c, c: r };
    s.turn = 0;
    return { ok: true, state: s };
  }
  if (action.type !== 'place') return fail('Unknown action');
  const { r, c } = action;
  if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= n || c >= n) return fail('Bad cell');
  if (state.board[r * n + c]) return fail('That cell is taken');
  const s = structuredClone(state);
  s.board[r * n + c] = seat + 1;
  s.moves++;
  s.placed++;
  s.last = { seat, type: 'place', r, c };
  s.canSwap = s.swapRule && s.placed === 1 && seat === 0;
  const path = winningPath(s.board, n, seat + 1);
  if (path) { s.path = path; finish(s, seat, 'connected'); }
  else s.turn = 1 - seat;
  return { ok: true, state: s };
}

function finish(s, winner, reason) {
  s.phase = 'over';
  s.turn = null;
  s.canSwap = false;
  const scores = [stones(s.board, 0), stones(s.board, 1)];
  const ranking = [winner, 1 - winner].map((seat) => ({ seat, place: seat === winner ? 1 : 2, score: seat === winner ? 1 : 0,
    resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'resigned' : seat === winner && reason === 'connected' ? `connected in ${scores[seat]} stones` : `${scores[seat]} stones` }));
  s.result = { scores, winners: [winner], ranking, reason, draw: false };
}

// Nothing is hidden in Hex; every seat and spectators see the same.
export const viewFor = (s) => structuredClone(s);
