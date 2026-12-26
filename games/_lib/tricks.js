// Rules shared by the trick-taking games (Hearts, Spades).
import { rankValue } from './cards.js';

export const suitOf = (c) => c[1];
// Cards that may be played to the current trick when following suit is compulsory.
export function followable(hand, trick) {
  if (!trick.length) return hand.slice();
  const led = suitOf(trick[0].card);
  const same = hand.filter((c) => suitOf(c) === led);
  return same.length ? same : hand.slice();
}
// Seat that wins a full trick: highest trump if any (trump may be null), else highest of the suit led.
export function trickWinner(trick, trump = null) {
  const led = suitOf(trick[0].card);
  let best = trick[0];
  for (const p of trick.slice(1)) {
    const bs = suitOf(best.card), ps = suitOf(p.card);
    if (ps === bs ? rankValue(p.card) > rankValue(best.card) : ps === trump && bs !== trump) best = p;
  }
  return best.seat;
}
export const removeCard = (hand, card) => { const i = hand.indexOf(card); if (i >= 0) hand.splice(i, 1); return i >= 0; };
