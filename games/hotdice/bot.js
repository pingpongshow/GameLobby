// Hot Dice computer players. Easy sets aside every scoring die and banks as soon as it has 300 (or enough to get on
// the board). Normal weighs keeping fewer dice to roll more, banks by how many dice are left, and chases the leader
// on its last turn.
import { keepOptions, canBank } from './rules.js';

// Chance that a roll of n dice scores nothing.
const BUST = [0, 2 / 3, 4 / 9, 0.278, 0.157, 0.077, 0.023];
// Rough value of rolling on with n dice (what a scoring roll tends to add, and more to come).
const GAIN = [0, 150, 110, 150, 220, 320, 450];
// Normal banks once the turn is worth this much, by dice left to roll.
const BANK_AT = [0, 300, 300, 400, 1000, 2000, 5000];

function normalBanks(v, seat, pts, left) {
  const mine = v.scores[seat];
  const others = v.scores.filter((_, i) => i !== seat && !v.resigned[i]);
  const leader = others.length ? Math.max(...others) : -1;
  if (v.finalFrom !== null && v.players > 1) return mine + pts > leader; // last turn: beat the leader, then stop
  if (mine + pts >= v.target) return true;
  let at = BANK_AT[left];
  // Someone is close to the end and we're well behind: take more risk.
  if (leader >= v.target * 0.75 && leader - mine > v.target * 0.25) at *= 1.5;
  return pts >= at;
}

const bankable = (v, seat, pts) => pts > 0 && (v.onBoard[seat] || pts >= v.entry);

export function chooseAction(v, seat, level = 'normal') {
  if (!v || v.phase === 'over' || v.turn !== seat) return null;
  if (v.phase === 'keep') {
    const opts = keepOptions(v.dice);
    if (!opts.length) return null;
    let best = null, bestV = -Infinity;
    for (const o of opts) {
      const pts = v.turnPts + o.score;
      let left = v.diceLeft - o.vals.length;
      if (left === 0) left = 6;
      let val;
      if (level === 'easy') val = o.score * 10 + o.vals.length; // all the points, most dice
      else {
        const roll = (1 - BUST[left]) * (pts + GAIN[left]);
        val = bankable(v, seat, pts) && normalBanks(v, seat, pts, left) ? Math.max(pts, roll) : roll;
      }
      if (val > bestV) { bestV = val; best = o; }
    }
    return { type: 'keep', dice: best.idx };
  }
  if (!canBank(v, seat)) return { type: 'roll' };
  if (level === 'easy') return v.turnPts >= 300 ? { type: 'bank' } : { type: 'roll' };
  return normalBanks(v, seat, v.turnPts, v.diceLeft) ? { type: 'bank' } : { type: 'roll' };
}
