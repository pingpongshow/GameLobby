// Domino tile faces for the browser. Boards add /games/_lib/dominoes.css with @import.
// Size tiles with --dw (the short side) on any ancestor.
import { pips } from './dominoes.js';

// Pip positions in a unit square, for 0-12 pips.
const L = 0.22, C = 0.5, R = 0.78;
const col = (x, ys) => ys.map((y) => [x, y]);
const LAYOUT = {
  0: [],
  1: [[C, C]],
  2: [[L, L], [R, R]],
  3: [[L, L], [C, C], [R, R]],
  4: [[L, L], [R, L], [L, R], [R, R]],
  5: [[L, L], [R, L], [C, C], [L, R], [R, R]],
  6: [...col(L, [L, C, R]), ...col(R, [L, C, R])],
  7: [...col(L, [L, C, R]), [C, C], ...col(R, [L, C, R])],
  8: [...col(L, [L, C, R]), [C, L], [C, R], ...col(R, [L, C, R])],
  9: [...col(L, [L, C, R]), ...col(C, [L, C, R]), ...col(R, [L, C, R])],
  10: [...col(0.2, [0.17, 0.39, 0.61, 0.83]), ...col(C, [0.39, 0.61]), ...col(0.8, [0.17, 0.39, 0.61, 0.83])],
  11: [...col(0.2, [0.17, 0.39, 0.61, 0.83]), ...col(C, [0.28, C, 0.72]), ...col(0.8, [0.17, 0.39, 0.61, 0.83])],
  12: [...col(0.2, [0.17, 0.39, 0.61, 0.83]), ...col(C, [0.17, 0.39, 0.61, 0.83]), ...col(0.8, [0.17, 0.39, 0.61, 0.83])],
};
// Each number gets its own pip colour, which makes big sets easier to read.
export const PIP_COLOURS = ['#000', '#2a7ab0', '#2f8a4f', '#c2232f', '#7a3fa0', '#1d1d22', '#b0622a', '#3b9c9c', '#a0307a', '#4a5a20', '#8a6d00', '#2d4f8a', '#6b2d2d'];

function half(n, ox, oy) {
  const r = n > 9 ? 0.075 : n > 6 ? 0.085 : 0.1;
  return (LAYOUT[n] ?? []).map(([x, y]) => `<circle cx="${(ox + x) * 100}" cy="${(oy + y) * 100}" r="${r * 100}" fill="${PIP_COLOURS[n] ?? '#1d1d22'}"/>`).join('');
}

// t: '3-5' (or null for a face-down tile). opts: { dir: 'h' | 'v', flip: show the high half first
// (left or top), cls, attrs }. The low half is drawn first unless flip is set.
// Face-up tiles carry data-mk so the hub slides them when they move (see /motion.js); mk: false turns it off.
export function tileHtml(t, { dir = 'h', flip = false, cls = '', attrs = '', mk } = {}) {
  if (!t) return `<span class="dm-tile ${dir} back ${cls}" ${attrs} aria-label="face-down tile"></span>`;
  let [a, b] = pips(t);
  if (flip) [a, b] = [b, a];
  const h = dir === 'h';
  const svg = `<svg viewBox="0 0 ${h ? 200 : 100} ${h ? 100 : 200}" aria-hidden="true">
    ${h ? '<line x1="100" y1="12" x2="100" y2="88"/>' : '<line x1="12" y1="100" x2="88" y2="100"/>'}
    ${half(a, 0, 0)}${h ? half(b, 1, 0) : half(b, 0, 1)}</svg>`;
  const key = mk === undefined ? t : mk;
  return `<span class="dm-tile ${dir} ${a === b ? 'double' : ''} ${cls}" ${attrs}${key ? ` data-mk="d:${key}"` : ''} aria-label="${a}-${b}">${svg}</span>`;
}

// Tiles in a row (face up), each horizontal or vertical.
export const tilesHtml = (tiles, opts) => (tiles ?? []).map((t) => tileHtml(t, opts)).join('');
// n face-down tiles, for an opponent's hand.
export const tileBacksHtml = (n, max = 12) => `<span class="dm-backs">${Array.from({ length: Math.min(n, max) }, () => tileHtml(null, { dir: 'v' })).join('')}</span>`;
