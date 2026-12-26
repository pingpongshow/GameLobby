// Mine Sweep computer player. It sees only its own board (the view), like a person.
//
// Solver: every open number is a constraint "this many mines among these hidden neighbours". Single-cell rules (all
// mines found -> the rest are safe; hidden == missing -> all mines) and the subset rule (if one constraint's cells lie
// inside another's, the difference holds the difference in mines) run until nothing changes. A known-safe cell is
// opened; with none, it guesses the hidden cell with the lowest estimated chance of a mine (corners first among ties).
// It never flags (it remembers nothing between moves, so it re-derives the mines each time), and does not chord.
//
// Pace: a race is only fun if the computer is not instant, so a bot sometimes sends { type: 'think' } instead of moving.
// The lobby runs one bot action every BOT_DELAY_MS (900 ms by default) and rotates through the seats it drives, so the
// chance of thinking is set from the number of such seats to give roughly one cell every ~2 s (Normal) or ~3 s (Easy)
// of wall time at the default delay. Easy also uses only the single-cell rules (so it has to guess sooner) and now and
// then opens a random hidden cell instead of a safe one.
import { HIDDEN, FLAG, neighbours } from './rules.js';

export const ASSUMED_DELAY_MS = 900;
const PACE_MS = { easy: 3000, normal: 2000 };
const SLIP = 0.03; // Easy: chance per move of a careless random reveal

// Deductions on a board: { safe: Set, mine: Set, prob: Map(cell -> estimated mine chance) }.
export function analyse(v, { subsets = true } = {}) {
  const { rows, cols } = v;
  const b = v.cells;
  const hidden = (i) => b[i] === HIDDEN || b[i] === FLAG; // flags are only hints: a person may be wrong
  const safe = new Set(), mine = new Set();
  const constraints = () => {
    const out = [];
    for (let i = 0; i < b.length; i++) {
      if (b[i] < 1) continue;
      const around = neighbours(rows, cols, i);
      const cells = around.filter((j) => hidden(j) && !safe.has(j) && !mine.has(j));
      if (!cells.length) continue;
      const need = b[i] - around.filter((j) => mine.has(j)).length;
      out.push({ cells, need });
    }
    return out;
  };
  for (let changed = true; changed;) {
    changed = false;
    const cs = constraints();
    for (const { cells, need } of cs) {
      if (need === 0) for (const j of cells) { safe.add(j); changed = true; }
      else if (need === cells.length) for (const j of cells) { mine.add(j); changed = true; }
    }
    if (changed || !subsets) continue;
    // Subset rule: A inside B -> B \ A holds need(B) - need(A) mines.
    const sets = cs.map((x) => ({ ...x, set: new Set(x.cells) }));
    for (const a of sets) {
      for (const bb of sets) {
        if (a === bb || a.cells.length >= bb.cells.length || !a.cells.every((j) => bb.set.has(j))) continue;
        const rest = bb.cells.filter((j) => !a.set.has(j));
        const diff = bb.need - a.need;
        if (diff === 0) for (const j of rest) { if (!safe.has(j)) { safe.add(j); changed = true; } }
        else if (diff === rest.length) for (const j of rest) { if (!mine.has(j)) { mine.add(j); changed = true; } }
      }
      if (changed) break;
    }
  }
  // Rough mine chances for guessing: on the frontier, the worst ratio among the cell's constraints; elsewhere, the
  // mines not yet accounted for spread over the cells no number touches.
  const prob = new Map();
  for (const { cells, need } of constraints()) for (const j of cells) prob.set(j, Math.max(prob.get(j) ?? 0, need / cells.length));
  const unknown = [];
  for (let i = 0; i < b.length; i++) if (hidden(i) && !safe.has(i) && !mine.has(i)) unknown.push(i);
  const interior = unknown.filter((i) => !prob.has(i));
  let frontierMines = 0;
  for (const [, p] of prob) frontierMines += p;
  const left = Math.max(0, v.mines - mine.size - frontierMines);
  const pInterior = interior.length ? Math.min(1, left / interior.length) : 1;
  for (const i of interior) prob.set(i, pInterior);
  return { safe, mine, prob, unknown };
}

const isCorner = (v, i) => { const r = Math.floor(i / v.cols), c = i % v.cols; return (r === 0 || r === v.rows - 1) && (c === 0 || c === v.cols - 1); };
const rc = (v, i) => ({ r: Math.floor(i / v.cols), c: i % v.cols });

// A sure move only (used for the turn timer): open a cell that is certainly safe, or null.
export function sureMove(v) {
  if (!v?.cells || v.phase !== 'play') return null;
  const opened = v.cells.some((x) => x >= 0);
  if (!opened) return null;
  const { safe } = analyse(v);
  for (const i of safe) if (v.cells[i] === HIDDEN) return { type: 'reveal', ...rc(v, i) };
  return null;
}

// How many seats the lobby is rotating through (the bot's own pace depends on it).
const pacers = (v) => Math.max(1, (v.progress ?? []).filter((p) => p.status === 'racing' && !p.free).length);

export function chooseAction(v, seat, level = 'normal', rnd = Math.random) {
  try {
    if (!v?.cells || v.phase !== 'play' || v.progress?.[seat]?.status !== 'racing') return { type: 'think' };
    const easy = level === 'easy';
    const pThink = v.players > 1 ? Math.max(0, 1 - (ASSUMED_DELAY_MS * pacers(v)) / PACE_MS[easy ? 'easy' : 'normal']) : 0;
    if (rnd() < pThink) return { type: 'think' };
    const b = v.cells;
    if (!b.some((x) => x >= 0)) { // solo, first move: the middle (always safe)
      return { type: 'reveal', r: Math.floor(v.rows / 2), c: Math.floor(v.cols / 2) };
    }
    const { safe, prob, unknown } = analyse(v, { subsets: !easy });
    const canOpen = (i) => b[i] === HIDDEN;
    if (easy && rnd() < SLIP) {
      const pool = unknown.filter(canOpen);
      if (pool.length) return { type: 'reveal', ...rc(v, pool[Math.floor(rnd() * pool.length)]) };
    }
    const sure = [...safe].filter(canOpen);
    if (sure.length) return { type: 'reveal', ...rc(v, easy ? sure[Math.floor(rnd() * sure.length)] : sure[0]) };
    // Stuck: guess. A safe cell under a (wrong) flag would need unflagging first; take the flag off.
    const flaggedSafe = [...safe].find((i) => b[i] === FLAG);
    if (flaggedSafe !== undefined) return { type: 'flag', ...rc(v, flaggedSafe) };
    let best = null, bestP = 2;
    for (const i of unknown) {
      if (!canOpen(i)) continue;
      const p = (prob.get(i) ?? 1) - (isCorner(v, i) ? 0.001 : 0) + (easy ? rnd() * 0.15 : 0);
      if (p < bestP) { bestP = p; best = i; }
    }
    if (best !== null) return { type: 'reveal', ...rc(v, best) };
    // Only flagged cells left hidden: lift one so play can go on.
    const anyFlag = b.findIndex((x) => x === FLAG);
    if (anyFlag >= 0) return { type: 'flag', ...rc(v, anyFlag) };
    return { type: 'think' };
  } catch {
    return { type: 'think' };
  }
}
