// The 48-card pinochle deck: two copies each of 9, J, Q, K, 10, A in four suits. Card ids carry a copy
// number so every card is unique: 'As1', 'As2', 'Th1' ... The first two characters are a normal card
// ('As', 'Th'), so cards-ui.js can draw them with face(card).
export const RANKS = ['A', 'T', 'K', 'Q', 'J', '9']; // high to low
export const SUITS = ['s', 'h', 'd', 'c'];
export const POWER = { A: 6, T: 5, K: 4, Q: 3, J: 2, 9: 1 };

export const rankOf = (c) => c[0];
export const suitOf = (c) => c[1];
export const face = (c) => c.slice(0, 2);
export const power = (c) => POWER[c[0]];
export const isCounter = (c) => c[0] === 'A' || c[0] === 'T' || c[0] === 'K';

export function newDeck() {
  const out = [];
  for (const copy of [1, 2]) for (const s of SUITS) for (const r of RANKS) out.push(r + s + copy);
  return out;
}

// Sort for display: by suit (alternating colours), then A 10 K Q J 9.
const SUIT_ORDER = { s: 0, h: 1, c: 2, d: 3 };
export const sortCards = (cards) => [...cards].sort((a, b) => SUIT_ORDER[a[1]] - SUIT_ORDER[b[1]] || power(b) - power(a) || a[2] - b[2]);

// Winner of a full trick: the highest trump, else the highest of the suit led. Of two identical cards
// the first played wins (a later card must be strictly higher).
export function trickWinner(trick, trump) {
  let best = trick[0];
  for (const p of trick.slice(1)) {
    const bs = suitOf(best.card), ps = suitOf(p.card);
    if (ps === bs ? power(p.card) > power(best.card) : ps === trump && bs !== trump) best = p;
  }
  return best.seat;
}

// Cards that may be played: follow suit, and beat the winning card if you can (unless the trick has been
// trumped and you're following a plain suit); if void, trump (over-trumping if you can); else anything.
export function legalCards(hand, trick, trump) {
  if (!trick.length) return hand.slice();
  const led = suitOf(trick[0].card);
  const winCard = trick.find((p) => p.seat === trickWinner(trick, trump)).card;
  const follow = hand.filter((c) => suitOf(c) === led);
  if (follow.length) {
    if (suitOf(winCard) !== led) return follow; // trumped: no need to head it
    const higher = follow.filter((c) => power(c) > power(winCard));
    return higher.length ? higher : follow;
  }
  const trumps = hand.filter((c) => suitOf(c) === trump);
  if (trumps.length) {
    if (suitOf(winCard) === trump) {
      const higher = trumps.filter((c) => power(c) > power(winCard));
      return higher.length ? higher : trumps;
    }
    return trumps;
  }
  return hand.slice();
}
