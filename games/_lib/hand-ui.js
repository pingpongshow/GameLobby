// Browser helpers shared by the card-table games (Hearts, Spades, Crazy Eights, Cribbage).
import { cardHtml } from './cards-ui.js';
import { rankValue } from './cards.js';

const SUIT_ORDER = { c: 0, d: 1, s: 2, h: 3 };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Sort a hand by suit (alternating colours), then rank. lowAce puts aces below twos.
export function sortHand(cards, { lowAce = false } = {}) {
  const r = (c) => (lowAce && c[0] === 'A' ? 1 : rankValue(c));
  return [...cards].sort((a, b) => SUIT_ORDER[a[1]] - SUIT_ORDER[b[1]] || r(a) - r(b));
}

// Your hand as tappable cards. playable: Set of cards you may play now (others dimmed when given);
// selected: Set of cards picked (raised).
export function handHtml(cards, { playable = null, selected = null, lowAce = false } = {}) {
  return `<div class="hand-fan">${sortHand(cards, { lowAce }).map((c) => {
    const can = !playable || playable.has(c);
    const cls = [selected?.has(c) ? 'picked' : '', playable && !can ? 'dim' : '', playable && can ? 'can' : ''].join(' ');
    return `<button class="hand-card ${cls}" data-card="${c}" ${playable && !can ? 'tabindex="-1"' : ''}>${cardHtml(c)}</button>`;
  }).join('')}</div>`;
}

// Where each seat sits on screen, with you at the bottom: 'bottom' | 'left' | 'top' | 'right'
// (for 2 players: bottom and top; for 3: bottom, left, right; 5-6: extra seats share the top).
export function seatSpots(n, me) {
  const base = me >= 0 ? me : 0;
  const layouts = { 1: ['bottom'], 2: ['bottom', 'top'], 3: ['bottom', 'left', 'right'], 4: ['bottom', 'left', 'top', 'right'],
    5: ['bottom', 'left', 'top', 'top', 'right'], 6: ['bottom', 'left', 'top', 'top', 'top', 'right'] };
  const l = layouts[n] ?? layouts[4];
  return Array.from({ length: n }, (_, i) => l[(i - base + n) % n]);
}

// A name plate for a seat.
export function plateHtml(table, i, extra = '') {
  const seat = table.seats[i];
  return `<div class="plate ${table.currentSeat === i && table.status === 'playing' ? 'turn' : ''} ${i === table.yourSeat ? 'me' : ''}">
    <b>${seat?.bot ? '🤖 ' : ''}${esc(seat?.name)}</b>${i === table.yourSeat ? ' <i>(you)</i>' : ''}${seat && !seat.online ? ' <i class="off">offline</i>' : ''}${extra}</div>`;
}

// Face-down cards for an opponent's hand.
export const backsHtml = (n) => `<div class="backs">${Array.from({ length: Math.min(n, 13) }, () => cardHtml(null)).join('')}</div>`;

// A trick-taking table: opponents around a centre where the current trick (or, between tricks,
// the last one, with its winner outlined) is shown. opts: { trick, lastTrick, handCounts, seatExtra(i), info }
export function trickTableHtml(table, { trick = [], lastTrick = null, handCounts = [], seatExtra = () => '', info = '' }) {
  const n = table.seats.length;
  const spots = seatSpots(n, table.yourSeat);
  const showing = trick.length ? trick : lastTrick?.cards ?? [];
  const winner = trick.length ? null : lastTrick?.winner;
  const seatHtml = (i) => `<div class="tt-seat">${i === table.yourSeat ? '' : backsHtml(handCounts[i] ?? 0)}${plateHtml(table, i, seatExtra(i))}</div>`;
  const at = (where) => [...Array(n).keys()].filter((i) => spots[i] === where);
  return `<div class="tt felt">
    <div class="tt-top">${at('top').map(seatHtml).join('')}</div>
    <div class="tt-left">${at('left').map(seatHtml).join('')}</div>
    <div class="tt-mid"><div class="tt-trick ${trick.length ? '' : 'old'}">${showing.map((p) => cardHtml(p.card, { cls: `at-${spots[p.seat]} ${p.seat === winner ? 'win' : ''}`, from: spots[p.seat] })).join('')}</div>
      <div class="tt-info">${info}</div></div>
    <div class="tt-right">${at('right').map(seatHtml).join('')}</div>
    <div class="tt-bottom">${at('bottom').map(seatHtml).join('')}</div>
  </div>`;
}
