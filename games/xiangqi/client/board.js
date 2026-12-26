// Chinese Chess board UI. Tap one of your pieces, then a marked point. Black sees the board from its own side.
import { legalMoves, sideOf, NAMES } from '../rules.js';
import { createPlayer, isNextMove, motionOK, nextFrame } from '/anim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SIDE = ['Red', 'Black'];
const S = 60, M = 40, W = 8 * S + 2 * M, HT = 9 * S + 2 * M;
const CN = { 1: '帥', 2: '仕', 3: '相', 4: '傌', 5: '俥', 6: '炮', 7: '兵', '-1': '將', '-2': '士', '-3': '象', '-4': '馬', '-5': '車', '-6': '砲', '-7': '卒' };
const WEST = ['', 'K', 'A', 'E', 'H', 'R', 'C', 'P'];
const START = { 1: 1, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 7: 5 };
const LABEL_KEY = 'gl.xiangqi.labels';

function westDefault() {
  try { return localStorage.getItem(LABEL_KEY) === 'west'; } catch { return false; }
}

export function mount(el, { act }) {
  el.innerHTML = `<div class="xq">
    <div class="xq-players"></div>
    <div class="xq-status"><span class="xq-msg"></span><button class="btn ghost small xq-cancel" type="button" hidden>Cancel</button></div>
    <div class="xq-wrap"><svg class="xq-board" viewBox="0 0 ${W} ${HT}" role="grid" aria-label="Chinese Chess board"></svg></div>
    <label class="xq-labels check"><input type="checkbox"> Show letters instead of Chinese characters</label>
  </div>`;
  const svg = el.querySelector('.xq-board');
  const westBox = el.querySelector('.xq-labels input');
  westBox.checked = westDefault();
  westBox.addEventListener('change', () => {
    try { localStorage.setItem(LABEL_KEY, westBox.checked ? 'west' : 'cn'); } catch { /* private mode */ }
    if (!player.busy) draw();
  });
  let table = null;
  let sel = null;
  let key = null;
  let sending = false;
  const player = createPlayer();

  el.querySelector('.xq-cancel').addEventListener('click', () => { sel = null; draw(); });

  const flip = () => table?.yourSeat === 1;
  const xy = (sq) => {
    let r = Math.floor(sq / 9), c = sq % 9;
    if (flip()) { r = 9 - r; c = 8 - c; }
    return [M + c * S, M + r * S];
  };
  const myTurn = () => table && table.status === 'playing' && table.view.phase === 'play' && table.view.turn === table.yourSeat && table.yourSeat >= 0;

  const send = async (action) => {
    sending = true;
    const res = await act(action);
    sending = false;
    if (!res?.ok) { sel = null; if (res?.error) flash(res.error); }
    draw();
  };

  svg.addEventListener('click', (e) => {
    const pt = e.target.closest('[data-p]');
    if (!pt || !table || sending || !myTurn()) return;
    if (player.busy) { player.stop(); draw(); }
    const p = Number(pt.dataset.p);
    const s = table.view;
    const side = sideOf(table.yourSeat);
    const moves = legalMoves(s.board, side);
    if (sel !== null && moves.some(([f, t]) => f === sel && t === p)) return send({ type: 'move', from: sel, to: p });
    if (s.board[p] * side > 0) {
      if (sel === p) sel = null;
      else if (moves.some(([f]) => f === p)) sel = p;
      else { sel = null; flash(s.check ? 'You are in check: that piece cannot help.' : `That ${NAMES[Math.abs(s.board[p])].toLowerCase()} has no legal move.`); return; }
      return draw();
    }
    if (sel !== null) { sel = null; draw(); }
  });

  let flashMsg = null, flashTimer = null;
  function flash(m) { flashMsg = m; clearTimeout(flashTimer); flashTimer = setTimeout(() => { flashMsg = null; draw(); }, 2500); draw(); }

  function update(t) {
    const prev = table;
    table = t;
    const k = `${t.view?.moves}:${t.view?.turn}`;
    if (k !== key) { key = k; sel = null; }
    if (prev?.view && t.view.moves === prev.view.moves) { if (!player.busy) draw(); return; }
    if (isNextMove(prev, t) && motionOK() && t.view.last.type === 'move' && t.view.last.seat !== t.yourSeat) animate(prev.view, t.view.last);
    else { player.stop(); draw(); }
  }

  // Slide the moved piece from its old point to its new one (over any piece it captures), then draw the real state.
  function animate(before, last) {
    player.play(async (wait) => {
      draw({ board: before.board, mover: last.from });
      await nextFrame();
      const g = svg.querySelector('.xq-piece.mover');
      if (g) { const [x, y] = xy(last.to); g.style.transform = `translate(${x}px, ${y}px)`; }
      await wait(280);
    }).then((done) => { if (done) draw(); });
  }

  function gridSvg() {
    let out = `<rect class="xq-bg" x="0" y="0" width="${W}" height="${HT}" rx="16"/>`;
    const X = (c) => M + c * S, Y = (r) => M + r * S;
    for (let r = 0; r < 10; r++) out += `<line class="xq-line" x1="${X(0)}" y1="${Y(r)}" x2="${X(8)}" y2="${Y(r)}"/>`;
    for (let c = 0; c < 9; c++) {
      if (c === 0 || c === 8) out += `<line class="xq-line" x1="${X(c)}" y1="${Y(0)}" x2="${X(c)}" y2="${Y(9)}"/>`;
      else out += `<line class="xq-line" x1="${X(c)}" y1="${Y(0)}" x2="${X(c)}" y2="${Y(4)}"/><line class="xq-line" x1="${X(c)}" y1="${Y(5)}" x2="${X(c)}" y2="${Y(9)}"/>`;
    }
    for (const r0 of [0, 7]) {
      out += `<line class="xq-line" x1="${X(3)}" y1="${Y(r0)}" x2="${X(5)}" y2="${Y(r0 + 2)}"/><line class="xq-line" x1="${X(5)}" y1="${Y(r0)}" x2="${X(3)}" y2="${Y(r0 + 2)}"/>`;
    }
    out += `<rect class="xq-frame" x="${X(0) - 8}" y="${Y(0) - 8}" width="${8 * S + 16}" height="${9 * S + 16}"/>`;
    const ry = (Y(4) + Y(5)) / 2;
    const west = westBox.checked;
    out += `<text class="xq-river" x="${X(2)}" y="${ry}">${west ? 'RIVER' : '楚 河'}</text><text class="xq-river" x="${X(6)}" y="${ry}">${west ? 'RIVER' : '漢 界'}</text>`;
    // Small corner marks on the soldiers' and cannons' starting points.
    const marks = [[2, 1], [2, 7], [7, 1], [7, 7], ...[0, 2, 4, 6, 8].flatMap((c) => [[3, c], [6, c]])];
    for (const [r, c] of marks) {
      const x = X(c), y = Y(r), d = 5, l = 10;
      for (const sx of [-1, 1]) {
        if ((c === 0 && sx < 0) || (c === 8 && sx > 0)) continue;
        for (const sy of [-1, 1]) out += `<path class="xq-mark" d="M${x + sx * d} ${y + sy * (d + l)}V${y + sy * d}H${x + sx * (d + l)}"/>`;
      }
    }
    return out;
  }

  function pieceSvg(v, sq, cls, isLast) {
    const [x, y] = xy(sq);
    const west = westBox.checked;
    const label = west ? WEST[Math.abs(v)] : CN[v];
    return `<g class="xq-piece ${v > 0 ? 'red' : 'black'} ${cls}" data-p="${sq}" style="transform: translate(${x}px, ${y}px)">
      <circle class="xq-hit" r="30"/><circle class="xq-disc" r="26"/><circle class="xq-ring" r="21"/>
      <text class="xq-ch ${west ? 'west' : ''}" y="${west ? 1 : 2}">${label}</text>${isLast ? '<circle class="xq-lastdot" cx="18" cy="-18" r="5"/>' : ''}</g>`;
  }

  // frame (optional, while animating): { board, mover }
  function draw(frame = null) {
    if (!table?.view) return;
    const s = table.view;
    const board = frame ? frame.board : s.board;
    const me = table.yourSeat;
    const mine = !frame && myTurn();
    const moves = mine ? legalMoves(s.board, sideOf(me)) : [];
    const targets = new Set(sel !== null ? moves.filter(([f]) => f === sel).map(([, t]) => t) : []);
    const movable = new Set(sel === null ? moves.map(([f]) => f) : []);
    const last = !frame && s.last?.type === 'move' ? s.last : null;

    let out = gridSvg();
    if (last) {
      const [fx, fy] = xy(last.from);
      out += `<rect class="xq-from" x="${fx - 14}" y="${fy - 14}" width="28" height="28" rx="6"/>`;
    }
    // Empty points are tap targets too.
    for (let p = 0; p < 90; p++) {
      if (board[p]) continue;
      const [x, y] = xy(p);
      out += `<g class="xq-pt ${targets.has(p) ? 'target' : ''}" data-p="${p}"><rect class="xq-hit" x="${x - S / 2}" y="${y - S / 2}" width="${S}" height="${S}"/>`;
      if (targets.has(p)) out += `<circle class="xq-hint" cx="${x}" cy="${y}" r="10"/>`;
      out += '</g>';
    }
    const checkedGeneral = !frame && s.phase === 'play' && s.check ? board.indexOf(s.turn === 0 ? 1 : -1) : -1;
    const mated = s.phase === 'over' && (s.result?.reason === 'checkmate' || s.result?.reason === 'stalemate')
      ? board.indexOf(s.result.winners[0] === 0 ? -1 : 1) : -1;
    let moverSvg = '';
    for (let p = 0; p < 90; p++) {
      const v = board[p];
      if (!v) continue;
      const cls = [movable.has(p) ? 'can' : '', sel === p && !frame ? 'sel' : '', targets.has(p) ? 'capt' : '',
        p === checkedGeneral || p === mated ? 'checked' : '', frame?.mover === p ? 'mover' : ''].join(' ');
      const g = pieceSvg(v, p, cls, last && last.to === p);
      if (frame?.mover === p) moverSvg = g; else out += g;
    }
    svg.innerHTML = out + moverSvg;

    // Players, with the pieces each has captured.
    const west = westBox.checked;
    el.querySelector('.xq-players').innerHTML = (table.seats || []).map((seat, i) => {
      const oppSide = i === 0 ? -1 : 1;
      let taken = '';
      for (const t of [5, 6, 4, 3, 2, 7]) {
        const left = board.filter((v) => v === oppSide * t).length;
        for (let k = left; k < START[t]; k++) taken += `<span class="xq-mini ${oppSide > 0 ? 'red' : 'black'}">${west ? WEST[t] : CN[oppSide * t]}</span>`;
      }
      return `<div class="xq-player ${s.phase !== 'over' && s.turn === i ? 'turn' : ''}">
        <span class="xq-chip ${i === 0 ? 'red' : 'black'}"></span>
        <span class="xq-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${seat.online === false ? ' <i class="off">offline</i>' : ''}</span>
        <span class="xq-taken" title="captured">${taken}</span></div>`;
    }).join('');

    el.querySelector('.xq-cancel').hidden = !(mine && sel !== null);
    const name = (i) => `<b>${esc(table.seats?.[i]?.name)}</b> (${SIDE[i]})`;
    const msg = el.querySelector('.xq-msg');
    const quietLeft = s.opts ? 2 * s.opts.drawMoves - s.quiet : 99;
    const quietNote = quietLeft <= 10 ? ` <span class="muted">${quietLeft} half-moves without a capture until a draw.</span>` : '';
    const repNote = s.repeats?.length ? ' <span class="muted">A repeated position: the next repeat is a draw.</span>' : '';
    if (flashMsg) msg.textContent = flashMsg;
    else if (s.phase === 'over') {
      const r = s.result || {};
      if (r.draw) msg.innerHTML = `Game over: a draw by ${r.reason === 'repetition' ? 'threefold repetition' : `${s.opts.drawMoves} moves each without a capture`}.`;
      else if (r.reason === 'resigned') msg.innerHTML = `Game over: ${name(1 - r.winners[0])} resigned. ${name(r.winners[0])} wins.`;
      else msg.innerHTML = `Game over: ${name(r.winners[0])} wins by ${r.reason === 'checkmate' ? '<b>checkmate</b>' : 'stalemate (no legal move loses)'}.`;
    } else if (!mine) {
      msg.innerHTML = `${name(s.turn)}${s.check ? ' is in <b>check</b> and' : ''} ${table.seats?.[s.turn]?.bot ? 'is thinking…' : 'to move…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    } else if (sel !== null) {
      msg.innerHTML = `Tap a marked point to move your ${NAMES[Math.abs(s.board[sel])].toLowerCase()}.`;
    } else {
      msg.innerHTML = `<b>Your turn</b> (${SIDE[me]})${s.check ? ' — <b class="xq-warn">Check!</b>' : ''}: tap a piece to move.${quietNote}${repNote}`;
    }
  }

  return { update, get busy() { return player.busy; }, destroy() { player.stop(); clearTimeout(flashTimer); el.innerHTML = ''; } };
}
