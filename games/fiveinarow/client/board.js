// Five in a Row board UI. Tap an empty intersection to place a stone (optionally tap again to confirm).
import { stones } from '../rules.js';
import { isNextMove, motionOK } from '/anim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SIDE = ['Black', 'White'];
const C = 40;
const STARS = { 15: [3, 7, 11], 19: [3, 9, 15] };
const CONFIRM_KEY = 'gl.fiveinarow.confirm';

function confirmDefault() {
  try {
    const v = localStorage.getItem(CONFIRM_KEY);
    if (v) return v === 'on';
  } catch { /* private mode */ }
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

export function mount(el, { act }) {
  el.innerHTML = `<div class="fr">
    <div class="fr-players"></div>
    <div class="fr-status"><span class="fr-msg"></span><button class="btn small fr-ok" type="button" hidden>Place</button></div>
    <div class="fr-wrap"><svg class="fr-board" role="grid" aria-label="Five in a Row board"></svg></div>
    <label class="fr-confirm check"><input type="checkbox"> Tap twice to place (avoids mis-taps)</label>
  </div>`;
  const svg = el.querySelector('.fr-board');
  const confirmBox = el.querySelector('.fr-confirm input');
  confirmBox.checked = confirmDefault();
  confirmBox.addEventListener('change', () => {
    try { localStorage.setItem(CONFIRM_KEY, confirmBox.checked ? 'on' : 'off'); } catch { /* ignore */ }
    pending = null;
    draw(false);
  });
  el.querySelector('.fr-ok').addEventListener('click', () => { if (pending) send(pending); });
  let table = null;
  let pending = null; // [r, c] awaiting a second tap
  let sending = false;
  let key = null;

  const myTurn = () => table && table.status === 'playing' && table.view.phase === 'play' && table.view.turn === table.yourSeat && table.yourSeat >= 0;

  async function send([r, c]) {
    if (sending) return;
    sending = true;
    pending = null;
    draw(false);
    await act({ type: 'place', r, c });
    sending = false;
    draw(false);
  }

  svg.addEventListener('click', (e) => {
    const pt = e.target.closest('[data-p]');
    if (!pt || !table || sending || !myTurn()) return;
    const [r, c] = pt.dataset.p.split(',').map(Number);
    const s = table.view;
    if (s.board[r * s.size + c]) return;
    if (!confirmBox.checked || (pending && pending[0] === r && pending[1] === c)) send([r, c]);
    else { pending = [r, c]; draw(false); }
  });

  function update(t) {
    const prev = table;
    table = t;
    const k = `${t.view?.moves}`;
    if (k !== key) { key = k; pending = null; }
    draw(isNextMove(prev, t) && t.view.last?.type === 'place' && motionOK());
  }

  function draw(animate) {
    if (!table?.view) return;
    const s = table.view;
    const n = s.size;
    const me = table.yourSeat;
    const mine = myTurn();
    const W = (n + 1) * C;
    svg.setAttribute('viewBox', `0 0 ${W} ${W}`);
    const X = (c) => (c + 1) * C;

    let out = `<rect class="fr-bg" x="0" y="0" width="${W}" height="${W}" rx="10"/>`;
    for (let i = 0; i < n; i++) {
      out += `<line class="fr-grid" x1="${X(0)}" y1="${X(i)}" x2="${X(n - 1)}" y2="${X(i)}"/>`;
      out += `<line class="fr-grid" x1="${X(i)}" y1="${X(0)}" x2="${X(i)}" y2="${X(n - 1)}"/>`;
    }
    out += `<rect class="fr-edge" x="${X(0)}" y="${X(0)}" width="${X(n - 1) - X(0)}" height="${X(n - 1) - X(0)}"/>`;
    for (const r of STARS[n] || []) for (const c of STARS[n] || []) out += `<circle class="fr-star" cx="${X(c)}" cy="${X(r)}" r="4"/>`;

    const last = s.last?.type === 'place' ? s.last : null;
    const myColour = me === 0 ? 'black' : 'white';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const v = s.board[r * n + c];
      const x = X(c), y = X(r);
      if (!v) {
        const isPending = pending && pending[0] === r && pending[1] === c;
        out += `<g class="fr-pt ${mine ? 'can' : ''}" data-p="${r},${c}"><rect x="${x - C / 2}" y="${y - C / 2}" width="${C}" height="${C}"/>`;
        if (mine) out += `<circle class="fr-ghost ${myColour} ${isPending ? 'pending' : ''}" cx="${x}" cy="${y}" r="${C * 0.44}"/>`;
        out += '</g>';
        continue;
      }
      const isLast = last && last.r === r && last.c === c;
      out += `<g class="fr-stone ${v === 1 ? 'black' : 'white'} ${animate && isLast ? 'drop' : ''}" style="transform: translate(${x}px, ${y}px)">
        <circle r="${C * 0.45}"/>${isLast ? `<circle class="fr-last" r="${C * 0.12}"/>` : ''}</g>`;
    }
    if (s.line?.length) {
      const [a, b] = [s.line[0], s.line.at(-1)];
      out += `<line class="fr-win" x1="${X(a[1])}" y1="${X(a[0])}" x2="${X(b[1])}" y2="${X(b[0])}"/>`;
      for (const [r, c] of s.line) out += `<circle class="fr-winring" cx="${X(c)}" cy="${X(r)}" r="${C * 0.47}"/>`;
    }
    svg.innerHTML = out;

    el.querySelector('.fr-players').innerHTML = (table.seats || []).map((seat, i) => `
      <div class="fr-player ${s.phase !== 'over' && s.turn === i ? 'turn' : ''}">
        <span class="fr-chip ${i === 0 ? 'black' : 'white'}"></span>
        <span class="fr-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${seat.online === false ? ' <i class="off">offline</i>' : ''}</span>
        <span class="fr-count" title="stones on the board">${stones(s.board, i)}</span></div>`).join('');

    const name = (i) => `<b>${esc(table.seats?.[i]?.name)}</b> (${SIDE[i]})`;
    const okBtn = el.querySelector('.fr-ok');
    okBtn.hidden = !(mine && pending);
    let msg;
    if (s.phase === 'over') {
      const r = s.result || {};
      if (r.draw) msg = 'Game over: the board is full, a draw.';
      else if (r.reason === 'resigned') msg = `Game over: ${name(1 - r.winners[0])} resigned.`;
      else msg = `Game over: ${name(r.winners[0])} made ${s.line?.length > 5 ? `${s.line.length} in a row` : 'five in a row'}.`;
    } else if (mine) {
      msg = pending ? 'Tap the same point again (or <b>Place</b>) to put your stone there.'
        : `<b>Your turn</b> (${SIDE[me]}): tap an empty point.${s.exact ? ' <span class="muted">Exactly five wins.</span>' : ''}`;
    } else msg = `${name(s.turn)} ${table.seats?.[s.turn]?.bot ? 'is thinking…' : 'to move…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.fr-msg').innerHTML = msg;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
