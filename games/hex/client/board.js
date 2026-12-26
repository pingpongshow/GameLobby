// Hex board UI. Tap an empty cell to place a stone (optionally tap again to confirm); Blue may swap after Red's first stone.
import { stones } from '../rules.js';
import { isNextMove, motionOK } from '/anim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SIDE = ['Red', 'Blue'];
const GOAL = ['top to bottom', 'left to right'];
const R = 20, W = Math.sqrt(3) * R;
const CONFIRM_KEY = 'gl.hex.confirm';

function confirmDefault() {
  try {
    const v = localStorage.getItem(CONFIRM_KEY);
    if (v) return v === 'on';
  } catch { /* private mode */ }
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

const hexPoints = (x, y, rad) => Array.from({ length: 6 }, (_, k) => {
  const a = Math.PI / 180 * (60 * k - 90);
  return `${(x + rad * Math.cos(a)).toFixed(2)},${(y + rad * Math.sin(a)).toFixed(2)}`;
}).join(' ');

export function mount(el, { act }) {
  el.innerHTML = `<div class="hx">
    <div class="hx-players"></div>
    <div class="hx-status"><span class="hx-msg"></span><button class="btn small hx-swap" type="button" hidden>Swap</button><button class="btn small hx-ok" type="button" hidden>Place</button></div>
    <div class="hx-wrap"><svg class="hx-board" role="grid" aria-label="Hex board"></svg></div>
    <label class="hx-confirm check"><input type="checkbox"> Tap twice to place (avoids mis-taps)</label>
  </div>`;
  const svg = el.querySelector('.hx-board');
  const confirmBox = el.querySelector('.hx-confirm input');
  confirmBox.checked = confirmDefault();
  confirmBox.addEventListener('change', () => {
    try { localStorage.setItem(CONFIRM_KEY, confirmBox.checked ? 'on' : 'off'); } catch { /* ignore */ }
    pending = null;
    draw(false);
  });
  el.querySelector('.hx-ok').addEventListener('click', () => { if (pending) send({ type: 'place', r: pending[0], c: pending[1] }); });
  el.querySelector('.hx-swap').addEventListener('click', () => send({ type: 'swap' }));
  let table = null;
  let pending = null; // [r, c] awaiting a second tap
  let sending = false;
  let key = null;

  const myTurn = () => table && table.status === 'playing' && table.view.phase === 'play' && table.view.turn === table.yourSeat && table.yourSeat >= 0;

  async function send(action) {
    if (sending) return;
    sending = true;
    pending = null;
    draw(false);
    await act(action);
    sending = false;
    draw(false);
  }

  svg.addEventListener('click', (e) => {
    const cell = e.target.closest('[data-p]');
    if (!cell || !table || sending || !myTurn()) return;
    const [r, c] = cell.dataset.p.split(',').map(Number);
    const s = table.view;
    if (s.board[r * s.size + c]) return;
    if (!confirmBox.checked || (pending && pending[0] === r && pending[1] === c)) send({ type: 'place', r, c });
    else { pending = [r, c]; draw(false); }
  });

  function update(t) {
    const prev = table;
    table = t;
    const k = `${t.view?.moves}`;
    if (k !== key) { key = k; pending = null; }
    draw(isNextMove(prev, t) && ['place', 'swap'].includes(t.view.last?.type) && motionOK());
  }

  function draw(animate) {
    if (!table?.view) return;
    const s = table.view;
    const n = s.size;
    const me = table.yourSeat;
    const mine = myTurn();
    const P = (r, c) => [W * (c + r / 2), 1.5 * R * r];
    // The coloured frame: a rhombus a little larger than the board, cut into four triangles from the centre.
    const k = 1.05;
    const TL = P(-k, -k), TR = P(-k, n - 1 + k), BR = P(n - 1 + k, n - 1 + k), BL = P(n - 1 + k, -k), CT = P((n - 1) / 2, (n - 1) / 2);
    const xs = [TL[0], TR[0], BR[0], BL[0]], ys = [TL[1], BL[1]];
    const pad = 4;
    const minX = Math.min(...xs) - pad, maxX = Math.max(...xs) + pad, minY = Math.min(...ys) - pad, maxY = Math.max(...ys) + pad;
    svg.setAttribute('viewBox', `${minX.toFixed(1)} ${minY.toFixed(1)} ${(maxX - minX).toFixed(1)} ${(maxY - minY).toFixed(1)}`);
    const pts = (...a) => a.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    let out = `<polygon class="hx-edge red" points="${pts(TL, TR, CT)}"/><polygon class="hx-edge blue" points="${pts(TR, BR, CT)}"/>
      <polygon class="hx-edge red" points="${pts(BR, BL, CT)}"/><polygon class="hx-edge blue" points="${pts(BL, TL, CT)}"/>`;

    const last = s.last && (s.last.type === 'place' || s.last.type === 'swap') ? s.last : null;
    const onPath = new Set(s.path || []);
    const myClass = me === 0 ? 'red' : 'blue';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const v = s.board[r * n + c];
      const [x, y] = P(r, c);
      const isLast = last && last.r === r && last.c === c;
      const cls = ['hx-cell', v === 1 ? 'red' : v === 2 ? 'blue' : 'empty', !v && mine ? 'can' : '',
        pending && pending[0] === r && pending[1] === c ? `pending ${myClass}` : '', onPath.has(r * n + c) ? 'win' : '',
        animate && isLast ? 'drop' : ''].join(' ');
      out += `<g class="${cls}" data-p="${r},${c}"><polygon points="${hexPoints(x, y, R - 0.6)}"/>`;
      if (!v && mine) out += `<circle class="hx-ghost ${myClass}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${R * 0.55}"/>`;
      if (isLast) out += `<circle class="hx-last" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${R * 0.22}"/>`;
      out += '</g>';
    }
    if (last?.type === 'swap' && last.from) {
      const [x1, y1] = P(last.from.r, last.from.c), [x2, y2] = P(last.r, last.c);
      out += `<line class="hx-swapline" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>
        <circle class="hx-swapfrom" cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="${R * 0.4}"/>`;
    }
    if (s.path?.length) {
      out += `<polyline class="hx-winline" points="${s.path.map((i) => pts(P(Math.floor(i / n), i % n))).join(' ')}"/>`;
    }
    svg.innerHTML = out;

    el.querySelector('.hx-players').innerHTML = (table.seats || []).map((seat, i) => `
      <div class="hx-player ${s.phase !== 'over' && s.turn === i ? 'turn' : ''}">
        <span class="hx-chip ${i === 0 ? 'red' : 'blue'}"></span>
        <span class="hx-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${seat.online === false ? ' <i class="off">offline</i>' : ''}</span>
        <span class="hx-count" title="stones on the board">${stones(s.board, i)}</span>
        <span class="hx-goal">${GOAL[i]}</span></div>`).join('');

    const name = (i) => `<b>${esc(table.seats?.[i]?.name)}</b> (${SIDE[i]})`;
    el.querySelector('.hx-ok').hidden = !(mine && pending);
    el.querySelector('.hx-swap').hidden = !(mine && s.canSwap);
    let msg;
    if (s.phase === 'over') {
      const r = s.result || {};
      if (r.reason === 'resigned') msg = `Game over: ${name(1 - r.winners[0])} resigned. ${name(r.winners[0])} wins.`;
      else msg = `Game over: ${name(r.winners[0])} joined ${GOAL[r.winners[0]]} and wins.`;
    } else if (mine) {
      if (pending) msg = 'Tap the same cell again (or <b>Place</b>) to put your stone there.';
      else if (s.canSwap) msg = `<b>Your turn</b> (Blue): place a stone, or <b>Swap</b> to take over Red's opening stone (mirrored).`;
      else msg = `<b>Your turn</b> (${SIDE[me]}): join ${GOAL[me]}.${s.last?.type === 'swap' ? ' <span class="muted">Blue swapped: the marked stone moved to its mirror cell.</span>' : ''}`;
    } else {
      const swapNote = s.last?.type === 'swap' ? ' <span class="muted">Blue swapped.</span>' : '';
      msg = `${name(s.turn)} ${table.seats?.[s.turn]?.bot ? 'is thinking…' : 'to move…'}${swapNote}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    }
    el.querySelector('.hx-msg').innerHTML = msg;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
