// Fences rules. Pure functions with no I/O, shared by the server (authoritative), the bot and the browser.
//
// The board is n x n cells (9, or 7 for a short game). Cell (r, c): row 0 is the top edge.
// Walls sit in the grooves between cells and are two cells long. A wall is anchored at the groove
// crossing below-right of cell (r, c), so 0 <= r, c <= n - 2:
//   'h' at (r, c) blocks between rows r and r+1, under columns c and c+1;
//   'v' at (r, c) blocks between columns c and c+1, beside rows r and r+1.
//
// State (plain JSON):
// { n, players, pawns: [{r,c} | null], goals: ['N'|'S'|'E'|'W'], walls: [{o, r, c, seat}], wallsLeft: [k...],
//   turn, phase: 'play' | 'over', moves, turns, maxTurns, last, resigned: [bool], resignOrder: [seat], result }
//   goals: the edge each pawn races to (N = top row, S = bottom row, W = left column, E = right column).
//   turns: pawn moves and walls played so far; at maxTurns the game ends and the closest pawn wins.

export const SIZES = [9, 7];
export const SIZE = 9;
export const TOTAL_WALLS = { 9: 20, 7: 12 };
export const TURNS_EACH = 100;
export const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const fail = (error) => ({ ok: false, error });

// Seat layout: start edge and goal edge, clockwise from the bottom.
function layout(players, n) {
  const m = (n - 1) / 2;
  const bottom = { pawn: { r: n - 1, c: m }, goal: 'N' };
  const left = { pawn: { r: m, c: 0 }, goal: 'E' };
  const top = { pawn: { r: 0, c: m }, goal: 'S' };
  const right = { pawn: { r: m, c: n - 1 }, goal: 'W' };
  if (players === 2) return [bottom, top];
  if (players === 3) return [bottom, left, top];
  return [bottom, left, top, right];
}

export function wallsEach(players, n) {
  return Math.floor(TOTAL_WALLS[n] / players);
}

export function createGame(players = 2, options = {}) {
  if (!Number.isInteger(players) || players < 2 || players > 4) throw new Error('Fences is for 2 to 4 players (best with 2 or 4)');
  const n = SIZES.includes(Number(options.size)) ? Number(options.size) : SIZE;
  const seats = layout(players, n);
  return {
    n, players,
    pawns: seats.map((x) => ({ ...x.pawn })),
    goals: seats.map((x) => x.goal),
    walls: [],
    wallsLeft: seats.map(() => wallsEach(players, n)),
    turn: 0, phase: 'play', moves: 0, turns: 0, maxTurns: TURNS_EACH * players,
    last: null, resigned: seats.map(() => false), resignOrder: [], result: null,
  };
}

// ---- walls and movement -------------------------------------------------------------

// Fast lookup of the walls: { n, h: Uint8Array, v: Uint8Array } indexed r * (n - 1) + c.
export function wallGrid(s) {
  const m = s.n - 1;
  const g = { n: s.n, h: new Uint8Array(m * m), v: new Uint8Array(m * m) };
  for (const w of s.walls) g[w.o][w.r * m + w.c] = 1;
  return g;
}

// May a pawn step from (r, c) by (dr, dc) without leaving the board or crossing a wall?
export function canStep(g, r, c, dr, dc) {
  const n = g.n, m = n - 1;
  const r2 = r + dr, c2 = c + dc;
  if (r2 < 0 || c2 < 0 || r2 >= n || c2 >= n) return false;
  if (dr) {
    const rr = dr > 0 ? r : r2;
    return !((c < m && g.h[rr * m + c]) || (c > 0 && g.h[rr * m + c - 1]));
  }
  const cc = dc > 0 ? c : c2;
  return !((r < m && g.v[r * m + cc]) || (r > 0 && g.v[(r - 1) * m + cc]));
}

export function atGoal(goal, n, r, c) {
  return goal === 'N' ? r === 0 : goal === 'S' ? r === n - 1 : goal === 'W' ? c === 0 : c === n - 1;
}

// Steps from every cell to `goal` (pawns ignored); -1 where the goal can't be reached.
export function distMap(g, goal) {
  const n = g.n;
  const d = new Int16Array(n * n).fill(-1);
  const q = new Int16Array(n * n);
  let head = 0, tail = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (atGoal(goal, n, r, c)) { d[r * n + c] = 0; q[tail++] = r * n + c; }
  }
  while (head < tail) {
    const i = q[head++], r = (i / n) | 0, c = i % n;
    for (const [dr, dc] of DIRS) {
      if (!canStep(g, r, c, dr, dc)) continue;
      const j = (r + dr) * n + c + dc;
      if (d[j] < 0) { d[j] = d[i] + 1; q[tail++] = j; }
    }
  }
  return d;
}

// Shortest number of steps from (r, c) to `goal` (pawns ignored), or Infinity if walled off. Stops early.
export function distTo(g, r0, c0, goal) {
  const n = g.n;
  if (atGoal(goal, n, r0, c0)) return 0;
  const d = new Int16Array(n * n).fill(-1);
  const q = new Int16Array(n * n);
  let head = 0, tail = 0;
  d[r0 * n + c0] = 0; q[tail++] = r0 * n + c0;
  while (head < tail) {
    const i = q[head++], r = (i / n) | 0, c = i % n;
    for (const [dr, dc] of DIRS) {
      if (!canStep(g, r, c, dr, dc)) continue;
      const r2 = r + dr, c2 = c + dc, j = r2 * n + c2;
      if (d[j] >= 0) continue;
      d[j] = d[i] + 1;
      if (atGoal(goal, n, r2, c2)) return d[j];
      q[tail++] = j;
    }
  }
  return Infinity;
}

// Does a wall fit in the grooves (on the board, not overlapping or crossing another)? Paths not checked.
export function wallFits(g, o, r, c) {
  const m = g.n - 1;
  if ((o !== 'h' && o !== 'v') || !Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= m || c >= m) return false;
  const i = r * m + c;
  if (g.h[i] || g.v[i]) return false; // same spot, or crossing at the same groove crossing
  if (o === 'h') return !((c > 0 && g.h[i - 1]) || (c < m - 1 && g.h[i + 1]));
  return !((r > 0 && g.v[i - m]) || (r < m - 1 && g.v[i + m]));
}

// Does every pawn still on the board have a way to its goal?
export function allPathsOpen(g, pawns, goals) {
  for (let p = 0; p < pawns.length; p++) {
    const q = pawns[p];
    if (q && distTo(g, q.r, q.c, goals[p]) === Infinity) return false;
  }
  return true;
}

// Why a wall can't go there (string), or null if it may.
export function wallProblem(s, o, r, c, g = wallGrid(s)) {
  if (!wallFits(g, o, r, c)) return 'A wall must fit in the grooves without overlapping or crossing another wall';
  const m = g.n - 1;
  g[o][r * m + c] = 1;
  const open = allPathsOpen(g, s.pawns, s.goals);
  g[o][r * m + c] = 0;
  return open ? null : 'That wall would cut a pawn off from its goal';
}

// Cells the pawn of `seat` may move to: one step, jumping straight over an adjacent pawn, or diagonally past it
// when a wall, the edge or another pawn is behind it.
export function pawnTargets(g, pawns, seat) {
  const p = pawns[seat];
  if (!p) return [];
  const occ = (r, c) => pawns.some((q) => q && q.r === r && q.c === c);
  const out = [];
  const add = (r, c) => { if (!out.some((x) => x.r === r && x.c === c)) out.push({ r, c }); };
  for (const [dr, dc] of DIRS) {
    if (!canStep(g, p.r, p.c, dr, dc)) continue;
    const r1 = p.r + dr, c1 = p.c + dc;
    if (!occ(r1, c1)) { add(r1, c1); continue; }
    if (canStep(g, r1, c1, dr, dc) && !occ(r1 + dr, c1 + dc)) { add(r1 + dr, c1 + dc); continue; }
    for (const [pr, pc] of dr ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]]) {
      if (canStep(g, r1, c1, pr, pc) && !occ(r1 + pr, c1 + pc)) add(r1 + pr, c1 + pc);
    }
  }
  return out;
}

export function moveTargets(s, seat) {
  return pawnTargets(wallGrid(s), s.pawns, seat);
}

// Every legal wall for `seat` (empty if it has none left).
export function legalWalls(s, seat) {
  if (!s.wallsLeft[seat]) return [];
  const g = wallGrid(s);
  const out = [];
  for (const o of ['h', 'v']) for (let r = 0; r < s.n - 1; r++) for (let c = 0; c < s.n - 1; c++) {
    if (!wallProblem(s, o, r, c, g)) out.push({ type: 'wall', o, r, c });
  }
  return out;
}

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  return [...moveTargets(s, seat).map(({ r, c }) => ({ type: 'move', r, c })), ...legalWalls(s, seat)];
}

// Steps each pawn still needs (Infinity for pawns off the board).
export function distances(s) {
  const g = wallGrid(s);
  return s.pawns.map((p, i) => (p ? distTo(g, p.r, p.c, s.goals[i]) : Infinity));
}

// ---- turns --------------------------------------------------------------------------

const active = (s) => [...Array(s.players).keys()].filter((i) => !s.resigned[i]);

const hasAction = (s, seat) => moveTargets(s, seat).length > 0 || legalWalls(s, seat).length > 0;

// Pass the turn to the next player still in who can act; players with nothing legal are skipped.
function advance(s) {
  if (s.turns >= s.maxTurns) return finish(s, null, 'turns');
  for (let k = 1; k <= s.players; k++) {
    const i = (s.turn + k) % s.players;
    if (s.resigned[i]) continue;
    if (hasAction(s, i)) { s.turn = i; return; }
  }
  finish(s, null, 'stuck');
}

function finish(s, winner, reason) {
  s.phase = 'over';
  s.turn = null;
  const dist = distances(s);
  const act = active(s).sort((a, b) => ((b === winner) - (a === winner)) || dist[a] - dist[b] || a - b);
  const gone = s.resignOrder.slice().reverse(); // the first to resign places lowest
  const ranking = [];
  act.forEach((seat, i) => {
    const prev = act[i - 1];
    const tied = i > 0 && prev !== winner && dist[prev] === dist[seat];
    const place = tied ? ranking[i - 1].place : i + 1;
    ranking.push({ seat, place, score: dist[seat], resigned: false,
      detail: seat === winner ? 'reached the goal' : `${dist[seat]} step${dist[seat] === 1 ? '' : 's'} to go` });
  });
  gone.forEach((seat, k) => ranking.push({ seat, place: act.length + k + 1, score: dist[seat] === Infinity ? null : dist[seat], resigned: true, detail: 'resigned' }));
  const winners = ranking.filter((x) => x.place === 1 && !x.resigned).map((x) => x.seat);
  s.result = { winners, ranking, reason, draw: winners.length > 1 };
}

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase !== 'play') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail('You are not playing');
  if (action.type === 'resign') return resign(state, seat);
  if (state.resigned[seat]) return fail('You have resigned');
  if (seat !== state.turn) return fail('It is not your turn');

  if (action.type === 'move') {
    const { r, c } = action;
    if (!Number.isInteger(r) || !Number.isInteger(c)) return fail('Bad square');
    if (!moveTargets(state, seat).some((x) => x.r === r && x.c === c)) return fail('Your pawn cannot move there');
    const s = structuredClone(state);
    const from = s.pawns[seat];
    s.pawns[seat] = { r, c };
    s.moves++; s.turns++;
    s.last = { seat, type: 'move', from, to: { r, c } };
    if (atGoal(s.goals[seat], s.n, r, c)) finish(s, seat, 'goal');
    else advance(s);
    return { ok: true, state: s };
  }

  if (action.type === 'wall') {
    const { o, r, c } = action;
    if (!state.wallsLeft[seat]) return fail('You have no walls left');
    const problem = wallProblem(state, o, r, c);
    if (problem) return fail(problem);
    const s = structuredClone(state);
    s.walls.push({ o, r, c, seat });
    s.wallsLeft[seat]--;
    s.moves++; s.turns++;
    s.last = { seat, type: 'wall', o, r, c };
    advance(s);
    return { ok: true, state: s };
  }

  return fail('Unknown action');
}

// A resigned pawn leaves the board (its walls stay). With one player left, they win.
function resign(state, seat) {
  if (state.resigned[seat]) return fail('Already resigned');
  const s = structuredClone(state);
  s.resigned[seat] = true;
  s.resignOrder.push(seat);
  s.pawns[seat] = null;
  s.moves++;
  s.last = { seat, type: 'resign' };
  const left = active(s);
  if (left.length === 1) finish(s, left[0], 'resigned');
  else if (s.turn === seat) advance(s);
  return { ok: true, state: s };
}

// Nothing is hidden in Fences: every seat and spectators see the whole board.
export const viewFor = (s) => structuredClone(s);
