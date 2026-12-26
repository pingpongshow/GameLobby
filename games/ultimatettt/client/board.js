// Nine-Board Noughts and Crosses board UI. Tap a square in a highlighted board to play there.
import { openBoards, claimed, MARK } from '../rules.js';
import { isNextMove, motionOK } from '/anim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const C = 40;     // cell
const GAP = 12;   // between small boards
const PAD = 6;
const B = 3 * C;  // small board
const W = 2 * PAD + 3 * B + 2 * GAP;
const bx = (b) => PAD + (b % 3) * (B + GAP);
const by = (b) => PAD + Math.floor(b / 3) * (B + GAP);

// An X or O centred at (x, y) with half-size h.
function mark(v, x, y, h, cls = '') {
  if (v === 1) return `<g class="ut-x ${cls}"><line x1="${x - h}" y1="${y - h}" x2="${x + h}" y2="${y + h}"/><line x1="${x + h}" y1="${y - h}" x2="${x - h}" y2="${y + h}"/></g>`;
  return `<circle class="ut-o ${cls}" cx="${x}" cy="${y}" r="${h}"/>`;
}

export function mount(el, { act }) {
  el.innerHTML = `<div class="ut">
    <div class="ut-players"></div>
    <div class="ut-status"><span class="ut-msg"></span></div>
    <div class="ut-wrap"><svg class="ut-board" viewBox="0 0 ${W} ${W}" role="grid" aria-label="Nine-Board Noughts and Crosses"></svg></div>
  </div>`;
  const svg = el.querySelector('.ut-board');
  let table = null;
  let sending = false;
  let pop = false;

  const myTurn = () => table && table.status === 'playing' && table.view.phase === 'play' && table.yourSeat >= 0 && table.view.turn === table.yourSeat;

  svg.addEventListener('click', async (e) => {
    const cell = e.target.closest('[data-i]');
    if (!cell || !table || sending || !myTurn()) return;
    const i = Number(cell.dataset.i);
    const b = Math.floor(i / 9), c = i % 9;
    const s = table.view;
    if (s.board[i] || !openBoards(s).includes(b)) return;
    sending = true;
    await act({ type: 'place', b, c });
    sending = false;
    draw();
  });

  function update(t) {
    const prev = table;
    table = t;
    pop = isNextMove(prev, t) && t.view.last?.type === 'place' && motionOK();
    draw();
    pop = false;
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view;
    const me = table.yourSeat;
    const mine = myTurn();
    const live = s.phase === 'play' ? openBoards(s) : [];
    const last = s.last?.type === 'place' ? s.last : null;
    let out = `<rect class="ut-bg" x="0" y="0" width="${W}" height="${W}" rx="12"/>`;
    for (let b = 0; b < 9; b++) {
      const x0 = bx(b), y0 = by(b);
      const st = s.boards[b];
      const isLive = live.includes(b);
      out += `<rect class="ut-small ${isLive ? `live p${s.turn}` : ''} ${st ? 'done' : ''}" x="${x0 - 3}" y="${y0 - 3}" width="${B + 6}" height="${B + 6}" rx="8"/>`;
      for (let c = 0; c < 9; c++) {
        const i = b * 9 + c, v = s.board[i];
        const x = x0 + (c % 3) * C, y = y0 + Math.floor(c / 3) * C;
        const can = mine && isLive && !v;
        const isLast = last && last.b === b && last.c === c;
        out += `<g class="ut-cell ${can ? 'can' : ''}" data-i="${i}"><rect class="ut-sq ${isLast ? 'last' : ''}" x="${x + 2}" y="${y + 2}" width="${C - 4}" height="${C - 4}" rx="5"/>`;
        if (v) out += mark(v, x + C / 2, y + C / 2, C * 0.26, isLast && pop ? 'pop' : '');
        else if (can) out += mark(me + 1, x + C / 2, y + C / 2, C * 0.22, 'ghost');
        out += '</g>';
      }
      if (st === 1 || st === 2) {
        out += `<rect class="ut-claim" x="${x0 - 3}" y="${y0 - 3}" width="${B + 6}" height="${B + 6}" rx="8"/>`;
        out += mark(st, x0 + B / 2, y0 + B / 2, B * 0.34, `big ${last?.b === b && pop ? 'pop' : ''}`);
      } else if (st === 3) out += `<rect class="ut-full" x="${x0 - 3}" y="${y0 - 3}" width="${B + 6}" height="${B + 6}" rx="8"/>`;
    }
    if (s.line) {
      const cx = (b) => bx(b) + B / 2, cy = (b) => by(b) + B / 2;
      const [a, z] = [s.line[0], s.line[2]];
      out += `<line class="ut-win" x1="${cx(a)}" y1="${cy(a)}" x2="${cx(z)}" y2="${cy(z)}"/>`;
    }
    svg.innerHTML = out;

    el.querySelector('.ut-players').innerHTML = (table.seats || []).map((seat, i) => `
      <div class="ut-player ${s.phase !== 'over' && s.turn === i ? 'turn' : ''}">
        <span class="ut-chip p${i}">${MARK[i]}</span>
        <span class="ut-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${seat.online === false ? ' <i class="off">offline</i>' : ''}</span>
        <span class="ut-count" title="boards claimed">${claimed(s, i)}</span></div>`).join('');

    const name = (i) => `<b>${esc(table.seats?.[i]?.name)}</b> (${MARK[i]})`;
    const where = live.length === 1 ? 'in the highlighted board' : 'in any open board';
    let msg;
    if (s.phase === 'over') {
      const r = s.result || {};
      if (r.reason === 'resigned') msg = `Game over: ${name(1 - r.winners[0])} resigned.`;
      else if (r.reason === 'line') msg = `Game over: ${name(r.winners[0])} claimed three boards in a row.`;
      else if (r.reason === 'count') msg = `Game over: no line, ${name(r.winners[0])} wins on boards claimed (${r.scores.join('–')}).`;
      else msg = `Game over: a draw${s.countBoards ? ` (${r.scores.join('–')} boards)` : ''}.`;
    } else if (mine) {
      const lastTxt = last ? (live.length === 1 ? ' ' : ` <span class="muted">(the board they sent you to is ${s.boards[last.c] === 3 ? 'full' : 'claimed'})</span> `) : ' ';
      msg = `<b>Your turn</b> (${MARK[me]}): play ${where}.${last ? lastTxt : ''}`;
    } else {
      msg = `${name(s.turn)} ${table.seats?.[s.turn]?.bot ? 'is thinking…' : 'to play'} ${where}.${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    }
    el.querySelector('.ut-msg').innerHTML = msg;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
