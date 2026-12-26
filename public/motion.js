// Automatic move animation for any board, driven by data attributes.
//
// The hub calls capture() just before a board's update() and play() just after it. Elements are
// matched between the two by their data-mk key:
// - data-mk="key"        the same key in a new place slides there from its old place;
// - data-mk-from="key"   a new element slides in from where element "key" was (e.g. a marble from its old hole);
// - data-in="..."        how a new element appears: pop (default), fade, roll (dice), none,
//                        or top / bottom / left / right (slides in from that side, e.g. the seat that played it).
// Animation is decoration only: if the board isn't tagged, nothing happens.
import { motionOK } from './anim.js';

const SLIDE_MS = 320, IN_MS = 260;

function keyed(root) {
  const seen = new Map(), out = [];
  for (const el of root.querySelectorAll('[data-mk]')) {
    // The same card can be shown twice (double decks): number the repeats.
    const k = el.dataset.mk, n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    out.push([n ? `${k}#${n}` : k, el]);
  }
  return out;
}

function visible(r) { return r.width > 0 && r.height > 0; }

// SVG shapes move in the drawing's own units, which a viewBox scales: convert screen pixels.
function svgUnits(el) {
  if (typeof SVGElement === 'undefined' || !(el instanceof SVGElement) || el instanceof SVGSVGElement) return null;
  const m = el.parentNode?.getScreenCTM?.();
  if (!m || !m.a || !m.d) return null;
  el.style.transformBox = 'fill-box';
  el.style.transformOrigin = 'center';
  return [m.a, m.d];
}
const shift = (el, dx, dy) => {
  const u = svgUnits(el);
  return u ? `${dx / u[0]}px ${dy / u[1]}px` : `${dx}px ${dy}px`;
};

export function createMotion(root) {
  let before = null;
  const anims = new Set();
  const run = (el, frames, opts) => {
    const a = el.animate(frames, { fill: 'none', ...opts });
    anims.add(a);
    a.finished.catch(() => {}).finally(() => anims.delete(a));
  };
  return {
    get busy() { return anims.size > 0; },
    capture() {
      for (const a of [...anims]) a.finish(); // measure where things really are
      if (!motionOK() || typeof root.animate !== 'function') { before = null; return; }
      const o = root.getBoundingClientRect();
      before = new Map();
      for (const [k, el] of keyed(root)) {
        const r = el.getBoundingClientRect();
        if (visible(r)) before.set(k, { x: r.left + r.width / 2 - o.left, y: r.top + r.height / 2 - o.top, w: r.width, h: r.height });
      }
    },
    play() {
      const prev = before;
      before = null;
      if (!prev || !prev.size || !motionOK()) return;
      const o = root.getBoundingClientRect();
      for (const [k, el] of keyed(root)) {
        const r = el.getBoundingClientRect();
        if (!visible(r)) continue;
        const x = r.left + r.width / 2 - o.left, y = r.top + r.height / 2 - o.top; // centres
        const old = prev.get(k) ?? (el.dataset.mkFrom ? prev.get(el.dataset.mkFrom) : null);
        if (old && prev.has(k)) {
          const dx = old.x - x, dy = old.y - y;
          // Ignore small straight-down/up shifts: that's text above wrapping, not a move.
          if (Math.abs(dx) < 2 && Math.abs(dy) < 48) continue;
          if (Math.abs(dx) < 2 && Math.abs(dy) < 2) continue;
          // Grow or shrink along the way when the size changed but not the shape (a hand card to a smaller trick card).
          const sameShape = Math.abs(old.w / old.h - r.width / r.height) < 0.15;
          const s = sameShape ? old.w / r.width : 1;
          run(el, [{ translate: shift(el, dx, dy), scale: `${s}` }, { translate: '0 0', scale: '1' }], { duration: SLIDE_MS, easing: 'cubic-bezier(.2,.7,.3,1)' });
          continue;
        }
        if (old) { // a new element arriving from another element's old place
          run(el, [{ translate: shift(el, old.x - x, old.y - y) }, { translate: '0 0' }], { duration: SLIDE_MS, easing: 'cubic-bezier(.2,.7,.3,1)' });
          continue;
        }
        const how = el.dataset.in || 'pop';
        if (how === 'none') continue;
        svgUnits(el); // SVG shapes: turn and grow about their own centre
        const side = { top: [0, -60], bottom: [0, 60], left: [-60, 0], right: [60, 0] }[how];
        if (side) run(el, [{ translate: shift(el, ...side), opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: SLIDE_MS, easing: 'ease-out' });
        else if (how === 'roll') run(el, [{ rotate: '-200deg', scale: '.5', opacity: 0 }, { rotate: '15deg', scale: '1.1', opacity: 1, offset: .75 }, { rotate: '0deg', scale: '1' }], { duration: 450, easing: 'ease-out' });
        else if (how === 'fade') run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: IN_MS });
        else run(el, [{ scale: '.6', opacity: 0 }, { scale: '1.06', opacity: 1, offset: .7 }, { scale: '1' }], { duration: IN_MS, easing: 'ease-out' });
      }
    },
    stop() { for (const a of [...anims]) a.cancel(); },
  };
}
