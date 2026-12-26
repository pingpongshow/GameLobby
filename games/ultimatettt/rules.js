// Nine-Board Noughts and Crosses. Pure functions shared by the server, the bot and the browser.
//
// Nine small 3x3 boards in a 3x3 grid. Board b (0..8, row by row) and cell c (0..8, row by row) is board[b * 9 + c]:
// 0 empty, 1 = X (seat 0, moves first), 2 = O (seat 1).
// State: { board[81], boards[9], forced, turn, phase:'play'|'over', moves, last, line, countBoards, resigned, result }
//   boards[b]: 0 open, 1 claimed by X, 2 claimed by O, 3 full with no winner.
//   forced: the small board the player to move must play in, or -1 for any open board.
//   line: the three boards [b, b, b] that won the game.
//   countBoards: option; when the game ends with no line, the player with more boards claimed wins.

export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
export const MARK = ['X', 'O'];
const fail = (error) => ({ ok: false, error });

export function createGame(players = 2, options = {}) {
  if (players !== 2) throw new Error('Nine-Board Noughts and Crosses is a 2-player game');
  return { board: Array(81).fill(0), boards: Array(9).fill(0), forced: -1, turn: 0, phase: 'play', moves: 0, last: null,
    line: null, countBoards: !!options.countBoards, resigned: [false, false], result: null };
}

// The line of three equal non-zero values among 9 cells read through `get`, or null.
export function lineOf(get) {
  for (const l of LINES) {
    const v = get(l[0]);
    if (v && v !== 3 && v === get(l[1]) && v === get(l[2])) return l;
  }
  return null;
}

// Status of small board b once a stone has gone in: 0 open, 1/2 claimed, 3 full.
export function smallStatus(board, b) {
  const l = lineOf((i) => board[b * 9 + i]);
  if (l) return board[b * 9 + l[0]];
  for (let i = 0; i < 9; i++) if (!board[b * 9 + i]) return 0;
  return 3;
}

// Boards the player to move may play in.
export function openBoards(s) {
  if (s.forced >= 0 && s.boards[s.forced] === 0) return [s.forced];
  const out = [];
  for (let b = 0; b < 9; b++) if (s.boards[b] === 0) out.push(b);
  return out;
}

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  const out = [];
  for (const b of openBoards(s)) for (let c = 0; c < 9; c++) if (!s.board[b * 9 + c]) out.push({ type: 'place', b, c });
  return out;
}

export const claimed = (s, seat) => s.boards.filter((v) => v === seat + 1).length;

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase !== 'play') return fail('The game is over');
  if (seat !== 0 && seat !== 1) return fail('Not a player');
  if (action.type === 'resign') {
    const s = structuredClone(state);
    s.resigned[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    finish(s, [1 - seat], 'resigned');
    return { ok: true, state: s };
  }
  if (action.type !== 'place') return fail('Unknown action');
  if (seat !== state.turn) return fail('It is not your turn');
  const { b, c } = action;
  if (!Number.isInteger(b) || !Number.isInteger(c) || b < 0 || c < 0 || b > 8 || c > 8) return fail('Bad square');
  if (state.boards[b] !== 0) return fail('That board is already decided');
  if (!openBoards(state).includes(b)) return fail('You must play in the highlighted board');
  if (state.board[b * 9 + c]) return fail('That square is taken');
  const s = structuredClone(state);
  s.board[b * 9 + c] = seat + 1;
  s.boards[b] = smallStatus(s.board, b);
  s.moves++;
  s.last = { seat, type: 'place', b, c, claimed: s.boards[b] === seat + 1 };
  const line = lineOf((i) => s.boards[i]);
  if (line) { s.line = line; finish(s, [seat], 'line'); return { ok: true, state: s }; }
  if (s.boards.every((v) => v !== 0)) {
    const [x, o] = [claimed(s, 0), claimed(s, 1)];
    if (s.countBoards && x !== o) finish(s, [x > o ? 0 : 1], 'count');
    else finish(s, [0, 1], 'draw');
    return { ok: true, state: s };
  }
  s.forced = s.boards[c] === 0 ? c : -1;
  s.turn = 1 - seat;
  return { ok: true, state: s };
}

function finish(s, winners, reason) {
  s.phase = 'over';
  s.turn = null;
  s.forced = -1;
  const scores = [claimed(s, 0), claimed(s, 1)];
  const ranking = [0, 1]
    .sort((a, b) => (winners.includes(b) - winners.includes(a)) || a - b)
    .map((seat) => ({ seat, place: winners.includes(seat) ? 1 : 2, score: scores[seat], resigned: s.resigned[seat],
      detail: s.resigned[seat] ? 'resigned' : `${scores[seat]} board${scores[seat] === 1 ? '' : 's'}${reason === 'line' && winners[0] === seat ? ', three in a row' : ''}` }));
  s.result = { scores, winners, ranking, reason, draw: winners.length === 2 };
}

// Nothing is hidden; every seat and spectators see the same.
export const viewFor = (s) => structuredClone(s);
