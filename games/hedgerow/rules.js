// Hedgerow rules. Pure functions with no I/O, shared by the server (which is
// authoritative) and the browser (which uses them only to highlight options).
//
// State shape (plain JSON so it can be saved to disk and sent to clients):
// {
//   size: 7 | 9 | 11, players: n,
//   pieces: [[{r,c}|null, {r,c}|null], ...]   per seat, 2 pieces each
//   walls: { "r,c,E": seat, "r,c,S": seat }   hedge on the east/south side of r,c
//   phase: 'place' | 'move' | 'over',
//   placeOrder: [seat...], placeIndex: n,      snake order for placement
//   turn: seat, resigned: [bool], moves: n, last: {...} | null,
//   result: null | { scores, ranking, winners, regions }
// }

export const SIZE = 7;               // default lawn
export const SIZES = [7, 9, 11];     // lawns a table can choose
export const PIECES_PER_PLAYER = 2;
export const MAX_STEPS = 2;
export const SIDES = ['N', 'E', 'S', 'W'];
const DELTA = { N: [-1, 0], E: [0, 1], S: [1, 0], W: [0, -1] };

export function createGame(players, size = SIZE) {
  if (!Number.isInteger(players) || players < 2 || players > 4) throw new Error('Hedgerow needs 2 to 4 players');
  if (!SIZES.includes(size)) throw new Error('Hedgerow lawns are ' + SIZES.join(', ') + ' squares wide');
  const seats = [...Array(players).keys()];
  // Snake order: 0 1 2 3 3 2 1 0, so whoever places first also places last.
  const placeOrder = [...seats, ...seats.slice().reverse()];
  return {
    size,
    players,
    pieces: seats.map(() => Array(PIECES_PER_PLAYER).fill(null)),
    walls: {},
    phase: 'place',
    placeOrder,
    placeIndex: 0,
    turn: placeOrder[0],
    resigned: seats.map(() => false),
    moves: 0,
    last: null,
    result: null,
  };
}

const inside = (s, r, c) => r >= 0 && c >= 0 && r < s.size && c < s.size;

// Normalised key for the edge on `side` of square (r,c), or null on the board edge.
export function edgeKey(s, r, c, side) {
  const [dr, dc] = DELTA[side];
  if (!inside(s, r + dr, c + dc)) return null;
  if (side === 'N') return `${r - 1},${c},S`;
  if (side === 'W') return `${r},${c - 1},E`;
  return `${r},${c},${side}`;
}

export function hasWall(s, r, c, side) {
  const k = edgeKey(s, r, c, side);
  return k === null || k in s.walls; // the board edge counts as a wall
}

export function pieceAt(s, r, c) {
  for (let p = 0; p < s.players; p++) {
    for (let i = 0; i < s.pieces[p].length; i++) {
      const q = s.pieces[p][i];
      if (q && q.r === r && q.c === c) return { seat: p, index: i };
    }
  }
  return null;
}

// Sides of (r,c) where a hedge can still go.
export function openSides(s, r, c) {
  return SIDES.filter((d) => !hasWall(s, r, c, d));
}

// Squares a piece can stop on: 0, 1 or 2 orthogonal steps (turning allowed),
// never through a hedge or another piece. Returns [{r,c,steps}].
export function reachable(s, seat, index) {
  const start = s.pieces[seat]?.[index];
  if (!start) return [];
  const seen = new Map([[`${start.r},${start.c}`, 0]]);
  let frontier = [start];
  for (let step = 1; step <= MAX_STEPS; step++) {
    const next = [];
    for (const { r, c } of frontier) {
      for (const d of SIDES) {
        if (hasWall(s, r, c, d)) continue;
        const nr = r + DELTA[d][0], nc = c + DELTA[d][1];
        const key = `${nr},${nc}`;
        if (seen.has(key)) continue;
        if (pieceAt(s, nr, nc)) continue;
        seen.set(key, step);
        next.push({ r: nr, c: nc });
      }
    }
    frontier = next;
  }
  return [...seen].map(([k, steps]) => {
    const [r, c] = k.split(',').map(Number);
    return { r, c, steps };
  });
}

// Shortest route (list of [r,c], start included) a piece takes to a reachable square,
// following the same rules as reachable(). Used so browsers can animate the walk.
export function findPath(s, seat, index, to) {
  const start = s.pieces[seat]?.[index];
  if (!start) return null;
  const startKey = `${start.r},${start.c}`;
  const parent = new Map([[startKey, null]]);
  let frontier = [start];
  for (let step = 1; step <= MAX_STEPS && !parent.has(`${to.r},${to.c}`); step++) {
    const next = [];
    for (const { r, c } of frontier) {
      for (const d of SIDES) {
        if (hasWall(s, r, c, d)) continue;
        const nr = r + DELTA[d][0], nc = c + DELTA[d][1];
        const key = `${nr},${nc}`;
        if (parent.has(key) || pieceAt(s, nr, nc)) continue;
        parent.set(key, `${r},${c}`);
        next.push({ r: nr, c: nc });
      }
    }
    frontier = next;
  }
  let key = `${to.r},${to.c}`;
  if (!parent.has(key)) return null;
  const path = [];
  while (key) { path.unshift(key.split(',').map(Number)); key = parent.get(key); }
  return path;
}

// Connected regions of squares joined by open (unhedged) sides.
// Each region: { cells: [[r,c]...], owners: [seat...] (active players with a piece inside) }
export function regions(s) {
  const id = Array.from({ length: s.size }, () => Array(s.size).fill(-1));
  const out = [];
  for (let r0 = 0; r0 < s.size; r0++) {
    for (let c0 = 0; c0 < s.size; c0++) {
      if (id[r0][c0] !== -1) continue;
      const reg = { cells: [], owners: [] };
      const stack = [[r0, c0]];
      id[r0][c0] = out.length;
      while (stack.length) {
        const [r, c] = stack.pop();
        reg.cells.push([r, c]);
        const pc = pieceAt(s, r, c);
        if (pc && !s.resigned[pc.seat] && !reg.owners.includes(pc.seat)) reg.owners.push(pc.seat);
        for (const d of SIDES) {
          if (hasWall(s, r, c, d)) continue;
          const nr = r + DELTA[d][0], nc = c + DELTA[d][1];
          if (id[nr][nc] !== -1) continue;
          id[nr][nc] = out.length;
          stack.push([nr, nc]);
        }
      }
      reg.owners.sort((a, b) => a - b);
      out.push(reg);
    }
  }
  return out;
}

// A seat still has to play while one of its pieces shares a region with another active player.
export function isContested(s, seat, regs = regions(s)) {
  if (s.resigned[seat]) return false;
  return regs.some((g) => g.owners.length > 1 && g.owners.includes(seat));
}

export function score(s) {
  const regs = regions(s);
  const scores = Array(s.players).fill(0);
  const largest = Array(s.players).fill(0);
  for (const g of regs) {
    if (g.owners.length !== 1) continue; // shared or empty regions belong to nobody
    const p = g.owners[0];
    scores[p] += g.cells.length;
    largest[p] = Math.max(largest[p], g.cells.length);
  }
  for (let p = 0; p < s.players; p++) if (s.resigned[p]) { scores[p] = 0; largest[p] = 0; }
  // Rank: total territory, then the largest single region, then a shared place.
  const order = [...Array(s.players).keys()].sort((a, b) =>
    (s.resigned[a] - s.resigned[b]) || (scores[b] - scores[a]) || (largest[b] - largest[a]) || (a - b));
  const ranking = [];
  let place = 0;
  order.forEach((p, i) => {
    const prev = order[i - 1];
    const tied = i > 0 && !s.resigned[p] && !s.resigned[prev] && scores[p] === scores[prev] && largest[p] === largest[prev];
    if (!tied) place = i + 1;
    ranking.push({ seat: p, place, score: scores[p], largest: largest[p], resigned: s.resigned[p],
      detail: s.resigned[p] ? 'resigned' : `${scores[p]} squares · largest ${largest[p]}` });
  });
  const winners = ranking.filter((x) => x.place === 1 && !x.resigned).map((x) => x.seat);
  return { scores, largest, ranking, winners, regions: regs };
}

function finish(s, reason) {
  s.phase = 'over';
  s.turn = null;
  s.result = { ...score(s), reason };
}

// Move the turn to the next seat that still has a contested piece; end the game if none.
function advance(s) {
  const regs = regions(s);
  const active = [...Array(s.players).keys()].filter((p) => !s.resigned[p]);
  if (active.length <= 1) return finish(s, active.length ? 'others-resigned' : 'all-resigned');
  if (!regs.some((g) => g.owners.length > 1)) return finish(s, 'separated');
  for (let k = 1; k <= s.players; k++) {
    const p = (s.turn + k) % s.players;
    if (isContested(s, p, regs)) { s.turn = p; return; }
  }
  finish(s, 'separated'); // unreachable in practice
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const fail = (error) => ({ ok: false, error });

// Every legal action for `seat` right now (used by bots, timeouts and tests).
export function legalActions(s, seat) {
  if (s.phase === 'over' || s.turn !== seat) return [];
  if (s.phase === 'place') {
    const out = [];
    for (let r = 0; r < s.size; r++) for (let c = 0; c < s.size; c++)
      if (!pieceAt(s, r, c)) out.push({ type: 'place', r, c });
    return out;
  }
  const out = [];
  for (let i = 0; i < s.pieces[seat].length; i++) {
    for (const to of reachable(s, seat, i)) {
      // Sides of the destination, judged as if the piece had already moved there.
      for (const wall of openSides(s, to.r, to.c)) out.push({ type: 'move', piece: i, to: { r: to.r, c: to.c }, wall });
    }
  }
  return out;
}

// Validate and apply one action. Returns { ok, state } or { ok:false, error }.
// The input state is never mutated.
export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (action.type === 'resign') return resign(state, seat);
  if (state.phase === 'over') return fail('The game is over');
  if (seat !== state.turn) return fail('It is not your turn');
  const s = clone(state);

  if (action.type === 'place') {
    if (s.phase !== 'place') return fail('All pieces are already placed');
    const { r, c } = action;
    if (!Number.isInteger(r) || !Number.isInteger(c) || !inside(s, r, c)) return fail('That square is off the board');
    if (pieceAt(s, r, c)) return fail('That square is taken');
    const slot = s.pieces[seat].findIndex((p) => p === null);
    s.pieces[seat][slot] = { r, c };
    s.last = { seat, type: 'place', to: { r, c } };
    s.placeIndex++;
    s.moves++;
    if (s.placeIndex < s.placeOrder.length) {
      s.turn = s.placeOrder[s.placeIndex];
      // Skip a resigned player's remaining placements.
      while (s.placeIndex < s.placeOrder.length && s.resigned[s.placeOrder[s.placeIndex]]) {
        s.placeIndex++;
        s.turn = s.placeOrder[s.placeIndex];
      }
    }
    if (s.placeIndex >= s.placeOrder.length) {
      s.phase = 'move';
      s.turn = s.players - 1; // advance() moves on to seat 0 first
      advance(s);
    }
    return { ok: true, state: s };
  }

  if (action.type === 'move') {
    if (s.phase !== 'move') return fail('Place your pieces first');
    const { piece, to, wall } = action;
    if (!Number.isInteger(piece) || !s.pieces[seat][piece]) return fail('No such piece');
    if (!to || !Number.isInteger(to.r) || !Number.isInteger(to.c)) return fail('Bad destination');
    const dest = reachable(s, seat, piece).find((q) => q.r === to.r && q.c === to.c);
    if (!dest) return fail('That piece cannot reach that square (at most 2 steps, not through hedges or pieces)');
    if (!SIDES.includes(wall)) return fail('Pick a side for the hedge');
    if (hasWall(s, to.r, to.c, wall)) return fail('There is already a hedge (or the board edge) on that side');
    const from = s.pieces[seat][piece];
    const path = findPath(s, seat, piece, to);
    s.pieces[seat][piece] = { r: to.r, c: to.c };
    s.walls[edgeKey(s, to.r, to.c, wall)] = seat;
    s.last = { seat, type: 'move', piece, from, to: { r: to.r, c: to.c }, wall, path };
    s.moves++;
    advance(s);
    return { ok: true, state: s };
  }

  return fail('Unknown action');
}

function resign(state, seat) {
  if (state.phase === 'over') return fail('The game is over');
  if (state.resigned[seat]) return fail('Already resigned');
  const s = clone(state);
  s.resigned[seat] = true;
  s.last = { seat, type: 'resign' };
  if (s.phase === 'place') {
    // Unplaced pieces never appear; skip any of this seat's placements still to come.
    if (s.turn === seat) {
      while (s.placeIndex < s.placeOrder.length && s.resigned[s.placeOrder[s.placeIndex]]) s.placeIndex++;
      s.turn = s.placeOrder[s.placeIndex];
    }
    const active = s.resigned.filter((x) => !x).length;
    if (active <= 1) { finish(s, 'others-resigned'); return { ok: true, state: s }; }
    if (s.placeIndex >= s.placeOrder.length) { s.phase = 'move'; s.turn = s.players - 1; advance(s); }
    return { ok: true, state: s };
  }
  if (s.turn === seat) advance(s);
  else {
    const active = s.resigned.filter((x) => !x).length;
    if (active <= 1 || !regions(s).some((g) => g.owners.length > 1)) advance(s);
  }
  return { ok: true, state: s };
}
