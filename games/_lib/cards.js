// Playing cards as two-character strings: rank then suit, e.g. 'As', 'Td', '7h'.
export const RANKS = '23456789TJQKA';
export const SUITS = 'shdc'; // spades, hearts, diamonds, clubs

export const rankOf = (c) => c[0];
export const suitOf = (c) => c[1];
export const rankValue = (c) => RANKS.indexOf(c[0]) + 2; // 2..14 (ace high)
export const isRed = (c) => c[1] === 'h' || c[1] === 'd';

export function newDeck(decks = 1) {
  const out = [];
  for (let d = 0; d < decks; d++) for (const s of SUITS) for (const r of RANKS) out.push(r + s);
  return out;
}

export const SUIT_SYMBOL = { s: '♠', h: '♥', d: '♦', c: '♣' };
export const RANK_LABEL = { T: '10', J: 'J', Q: 'Q', K: 'K', A: 'A' };
export const cardLabel = (c) => (RANK_LABEL[c[0]] ?? c[0]) + SUIT_SYMBOL[c[1]];
