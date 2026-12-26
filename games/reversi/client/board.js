// Reversi board UI: tap a marked square to place a disc.
import { legalMoves, count, N, idx } from '../rules.js';
import { isNextMove, motionOK } from '/anim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SIDE = ['Black', 'White'];
const C = 100;

export function mount(el, { act }) {
  el.innerHTML = `<div class="rv">
    <div class="rv-players"></div>
    <div class="rv-status"></div>
    <div class="rv-wrap"><svg class="rv-board" viewBox="0 0 ${N * C} ${N * C}" role="grid" aria-label="Reversi board"></svg></div>
    <label class="rv-hints check"><input type="checkbox" checked> Show legal squares</label>
  </div>`;
  const svg = el.querySelector('.rv-board');
  const hintBox = el.querySelector('.rv-hints input');
  hintBox.addEventListener('change', () => draw(false));
  let table = null;
  let sending = false;

  svg.addEventListener('click', async (e) => {
    const sq = e.target.closest('[data-sq]');
    if (!sq || !table || sending) return;
    const s = table.view;
    if (table.status !== 'playing' || s.turn !== table.yourSeat) return;
    const [r, c] = sq.dataset.sq.split(',').map(Number);
    sending = true;
    await act({ type: 'place', r, c });
    sending = false;
  });

  function update(t) {
    const prev = table;
    table = t;
    draw(isNextMove(prev, t) && t.view.last?.type === 'place' && motionOK());
  }

  function draw(animate) {
    if (!table?.view) return;
    const s = table.view;
    const me = table.yourSeat;
    const myTurn = table.status === 'playing' && s.turn === me;
    const hints = new Set(myTurn && hintBox.checked ? legalMoves(s.board, me).map(([r, c]) => `${r},${c}`) : []);
    const last = s.last?.type === 'place' ? s.last : null;
    const flipped = new Set(animate && last ? last.flips.map(([r, c]) => `${r},${c}`) : []);
    let out = '';
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const k = `${r},${c}`;
      const v = s.board[idx(r, c)];
      const isLast = last && last.r === r && last.c === c;
      out += `<g class="rv-sq ${myTurn && !v ? '' : 'off'}" data-sq="${k}"><rect x="${c * C}" y="${r * C}" width="${C}" height="${C}"/>`;
      if (hints.has(k)) out += `<circle class="rv-hint" cx="${c * C + 50}" cy="${r * C + 50}" r="12"/>`;
      if (v) {
        const cls = ['rv-disc', v === 1 ? 'black' : 'white', flipped.has(k) ? 'flip' : '', animate && isLast ? 'drop' : ''].join(' ');
        out += `<g class="${cls}" style="transform: translate(${c * C + 50}px, ${r * C + 50}px)"><circle r="40"/></g>`;
        if (isLast) out += `<circle class="rv-lastmark" cx="${c * C + 50}" cy="${r * C + 50}" r="7"/>`;
      }
      out += '</g>';
    }
    for (const [r, c] of [[2, 2], [2, 6], [6, 2], [6, 6]]) out += `<circle class="rv-star" cx="${c * C}" cy="${r * C}" r="6"/>`;
    svg.innerHTML = out;

    el.querySelector('.rv-players').innerHTML = table.seats.map((seat, i) => `
      <div class="rv-player ${s.phase !== 'over' && s.turn === i ? 'turn' : ''}">
        <span class="rv-chip ${i === 0 ? 'black' : 'white'}"></span>
        <span class="rv-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${!seat.online ? ' <i class="off">offline</i>' : ''}</span>
        <span class="rv-count">${count(s.board, i)}</span></div>`).join('');

    const name = (i) => `<b>${esc(table.seats[i]?.name)}</b> (${SIDE[i]})`;
    const passNote = last?.passed != null ? `${name(last.passed)} had no legal square and passes. ` : '';
    let msg;
    if (s.phase === 'over') msg = s.result?.draw ? 'Game over: a draw.' : 'Game over.';
    else if (myTurn) msg = `${passNote}<b>Your turn</b> (${SIDE[me]}): tap a square that flips discs.`;
    else msg = `${passNote}${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : 'to move…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.rv-status').innerHTML = msg;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
