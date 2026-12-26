// Card faces for the browser. Boards add /games/_lib/cards.css with @import.
import { SUIT_SYMBOL, RANK_LABEL, isRed } from './cards.js';

// card: 'As' etc., or null/'??' for a face-down card. opts: { cls, attrs, mk, from }
// Face-up cards carry data-mk (the card) so the hub can slide them when they move (see /motion.js);
// mini cards don't unless mk is true. mk: false turns it off, or gives another key. from: how a new card appears (data-in).
export function cardHtml(card, { cls = '', attrs = '', mk, from = '' } = {}) {
  const inAttr = from ? ` data-in="${from}"` : '';
  if (!card || card === '??') return `<span class="pc back ${cls}" ${attrs} aria-label="face-down card"></span>`;
  const key = mk === true ? card : mk === undefined ? (/\bmini\b/.test(cls) ? null : card) : mk || null;
  const mkAttr = key ? ` data-mk="c:${key}"${inAttr}` : '';
  const r = RANK_LABEL[card[0]] ?? card[0];
  const s = SUIT_SYMBOL[card[1]];
  return `<span class="pc ${isRed(card) ? 'red' : 'black'} ${cls}" ${attrs}${mkAttr} aria-label="${r}${s}"><b>${r}</b><i>${s}</i><em>${s}</em></span>`;
}

export const cardsHtml = (cards, opts) => (cards ?? []).map((c) => cardHtml(c, opts)).join('');
