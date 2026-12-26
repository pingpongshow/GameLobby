// Star Hop computer player.
// Normal: greedy with one move of look-ahead. Each marble costs its distance to the tip of the target point, plus a small
// squared term so stragglers are not left behind; a move is worth what it saves now plus the best saving of this
// player's following move (opponents are ignored). Easy: often any forward move at random, otherwise one-ply greedy.
import { legalMoves, destinations, TO_TIP, hasWon } from './rules.js';

const cost = (d) => d + 0.04 * d * d;

function bestFollowUp(s, seat, tgt) {
  let best = -Infinity;
  s.board.forEach((v, from) => {
    if (v !== seat) return;
    for (const to of destinations(s, from).keys()) {
      const g = cost(TO_TIP[tgt][from]) - cost(TO_TIP[tgt][to]);
      if (g > best) best = g;
    }
  });
  return best === -Infinity ? 0 : best;
}

export function chooseAction(view, seat, level = 'normal', rnd = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== seat) return null;
  const moves = legalMoves(view, seat);
  if (!moves.length) return null;
  const tgt = view.target[seat];
  const gain = (m) => cost(TO_TIP[tgt][m.from]) - cost(TO_TIP[tgt][m.to]);
  const after = (m) => { const b = view.board.slice(); b[m.from] = -1; b[m.to] = seat; return { ...view, board: b }; };
  const pick = (m) => ({ type: 'move', from: m.from, to: m.to });

  for (const m of moves) if (hasWon(after(m), seat)) return pick(m);

  if (level === 'easy') {
    const forward = moves.filter((m) => gain(m) > 0);
    if (forward.length && rnd() < 0.55) return pick(forward[Math.floor(rnd() * forward.length)]);
    let best = moves[0], bv = -Infinity;
    for (const m of moves) { const v = gain(m) + rnd() * 1.5; if (v > bv) { bv = v; best = m; } }
    return pick(best);
  }

  // Normal: look ahead from the most promising moves only.
  const ranked = moves.map((m) => ({ m, g: gain(m) + rnd() * 1e-3 })).sort((a, b) => b.g - a.g).slice(0, 16);
  let best = ranked[0].m, bv = -Infinity;
  for (const { m, g } of ranked) {
    const v = g + 0.9 * bestFollowUp(after(m), seat, tgt);
    if (v > bv) { bv = v; best = m; }
  }
  return pick(best);
}
