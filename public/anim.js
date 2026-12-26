// Small helpers for board animations. Boards import this from '/anim.js'.
//
// Animation is decoration only: the server state is the truth. A board shows the
// previous state, plays the last move, then draws the real state. If anything new
// arrives meanwhile, the running animation is abandoned and the board jumps ahead.

const KEY = 'gl.anim';

export function motionSetting() {
  try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
}
export function setMotionSetting(on) {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode */ }
}
export function reducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
// Animate only when allowed and the page is visible (hidden tabs throttle timers).
export function motionOK() {
  return motionSetting() && !reducedMotion() && !document.hidden;
}

// True when `next` is exactly one move after `prev` at the same table, so the
// last-move info describes the change between them.
export function isNextMove(prev, next) {
  return !!(prev?.view && next?.view && prev.id === next.id && next.view.moves === prev.view.moves + 1 && next.view.last);
}

class Cancelled extends Error {}

// Runs one animation at a time. play(fn) calls fn(wait); wait(ms) resolves after
// ms, or throws once the animation has been superseded so fn stops drawing.
export function createPlayer() {
  let current = null;
  return {
    get busy() { return !!current; },
    stop() {
      if (!current) return;
      current.cancelled = true;
      current.wake?.();
      current = null;
    },
    async play(fn) {
      this.stop();
      const run = { cancelled: false, wake: null };
      current = run;
      const wait = (ms) => new Promise((resolve, reject) => {
        if (run.cancelled) return reject(new Cancelled());
        const h = setTimeout(() => (run.cancelled ? reject(new Cancelled()) : resolve()), ms);
        run.wake = () => { clearTimeout(h); reject(new Cancelled()); };
      });
      try {
        await fn(wait);
        return true;
      } catch (e) {
        if (e instanceof Cancelled) return false;
        throw e;
      } finally {
        if (current === run) current = null;
      }
    },
  };
}

// Wait for the browser to paint the current DOM so a following style change transitions.
// Falls back to a timer, because a page that isn't being painted never fires animation frames.
export const nextFrame = () => new Promise((r) => {
  const h = setTimeout(r, 60);
  requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(h); r(); }));
});
