// Pachisi computer player. Works on the public view (no seed needed).
// Normal scores each legal pawn move: capturing (more for a well-advanced victim), bringing a pawn out, finishing,
// reaching the home column or a safe square, escaping an opponent who could hit it, and not stopping where one could;
// progress breaks ties. Easy moves a random legal pawn.
import { legalPawns, target, squareOf, SAFE, LAST_TRACK, HOME, TRACK, startSquare } from './rules.js';

// How many opponent pawns could land on track square sq with one roll (1..6) from behind.
function threats(s, seat, sq) {
  if (sq === null || SAFE.has(sq)) return 0;
  let n = 0;
  s.pawns.forEach((list, o) => {
    if (o === seat || s.resigned[o]) return;
    list.forEach((p) => {
      if (p < 0 || p > LAST_TRACK) return;
      const at = (startSquare(s.quarter[o]) + p) % TRACK;
      const d = (sq - at + TRACK) % TRACK;
      if (d >= 1 && d <= 6 && p + d <= LAST_TRACK) n++;
    });
  });
  return n;
}

export function scoreMove(s, seat, i) {
  const from = s.pawns[seat][i];
  const to = target(s, seat, i, s.die);
  const sqTo = squareOf(s, seat, to);
  let v = to * 0.1;
  if (from === -1) v += 60;
  if (to === HOME) v += 70;
  else if (to > LAST_TRACK && from <= LAST_TRACK) v += 35;          // into the home column: safe for good
  if (sqTo !== null && !SAFE.has(sqTo)) {
    // A capture: a single opponent pawn on the landing square.
    const per = {};
    s.pawns.forEach((list, o) => {
      if (o === seat || s.resigned[o]) return;
      list.forEach((p) => { if (squareOf(s, o, p) === sqTo) per[o] = (per[o] ?? []).concat(p); });
    });
    for (const list of Object.values(per)) if (list.length === 1) v += 80 + list[0];
  }
  if (sqTo !== null && SAFE.has(sqTo)) v += 15;
  const before = from >= 0 ? threats(s, seat, squareOf(s, seat, from)) : 0;
  const after = threats(s, seat, sqTo);
  if (before && !after) v += 30 + from * 0.3;                         // escaping danger
  v -= after * (18 + Math.max(to, 0) * 0.3);
  // Leaving a pawn of your own behind alone where it was a block.
  if (from >= 0 && from <= LAST_TRACK && s.pawns[seat].filter((p) => p === from).length === 2) v -= 8;
  if (sqTo !== null && s.pawns[seat].some((p, k) => k !== i && p === to)) v += 10; // forming a block
  return v;
}

export function chooseAction(view, seat, level = 'normal', rnd = Math.random) {
  if (!view || view.phase === 'over' || view.turn !== seat) return null;
  if (view.phase === 'roll') return { type: 'roll' };
  const pawns = legalPawns(view, seat);
  if (!pawns.length) return null;
  if (level === 'easy') return { type: 'move', pawn: pawns[Math.floor(rnd() * pawns.length)] };
  let best = pawns[0], bv = -Infinity;
  for (const i of pawns) {
    const v = scoreMove(view, seat, i) + rnd() * 0.01;
    if (v > bv) { bv = v; best = i; }
  }
  return { type: 'move', pawn: best };
}
