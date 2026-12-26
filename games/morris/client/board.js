// Nine Men's Morris board UI. Tap a point to place; tap a piece then a marked point to move; tap a marked piece to remove.
import { POS, MILLS, ADJ, legalActions, onBoard, canFly } from '../rules.js';
import { createPlayer, isNextMove, motionOK, nextFrame } from '/anim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SIDE = ['Light', 'Dark'];
const C = 100;
const xy = (p) => [POS[p][1] * C + 50, POS[p][0] * C + 50];

// Board lines: every pair of adjacent points.
const LINES = [];
for (let p = 0; p < 24; p++) for (const q of ADJ[p]) if (q > p) LINES.push([p, q]);

export function mount(el, { act }) {
  el.innerHTML = `<div class="mm">
    <div class="mm-players"></div>
    <div class="mm-status"><span class="mm-msg"></span><button class="btn ghost small mm-cancel" type="button" hidden>Cancel</button></div>
    <div class="mm-wrap"><svg class="mm-board" viewBox="0 0 700 700" role="grid" aria-label="Morris board"></svg></div>
  </div>`;
  const svg = el.querySelector('.mm-board');
  let table = null;
  let sel = null;     // selected piece (moving phase)
  let key = null;
  let sending = false;
  const player = createPlayer();

  el.querySelector('.mm-cancel').addEventListener('click', () => { sel = null; draw(); });

  const send = async (action) => {
    sending = true;
    const res = await act(action);
    sending = false;
    if (!res?.ok) sel = null;
    draw();
  };

  svg.addEventListener('click', (e) => {
    const pt = e.target.closest('[data-p]');
    if (!pt || !table || sending) return;
    const s = table.view;
    const me = table.yourSeat;
    if (table.status !== 'playing' || s.turn !== me) return;
    if (player.busy) { player.stop(); draw(); }
    const p = Number(pt.dataset.p);
    const acts = legalActions(s, me);
    if (s.removing) {
      if (acts.some((a) => a.at === p)) send({ type: 'remove', at: p });
      else flash(s.board[p] === 2 - me ? 'That piece is in a mill: take one that is not.' : 'Tap one of the marked pieces to remove it.');
      return;
    }
    if (s.hand[me] > 0) {
      if (!s.board[p]) send({ type: 'place', to: p });
      return;
    }
    if (s.board[p] === me + 1) {
      sel = acts.some((a) => a.from === p) ? (sel === p ? null : p) : null;
      if (sel === null && !acts.some((a) => a.from === p)) flash('That piece has nowhere to go.');
      return draw();
    }
    if (sel !== null && acts.some((a) => a.from === sel && a.to === p)) send({ type: 'move', from: sel, to: p });
    else { sel = null; draw(); }
  });

  let flashMsg = null, flashTimer = null;
  function flash(m) { flashMsg = m; clearTimeout(flashTimer); flashTimer = setTimeout(() => { flashMsg = null; draw(); }, 2500); draw(); }

  function update(t) {
    const prev = table;
    table = t;
    const k = `${t.view?.moves}:${t.view?.turn}`;
    if (k !== key) { key = k; sel = null; }
    if (prev?.view && t.view.moves === prev.view.moves) { if (!player.busy) draw(); return; }
    if (isNextMove(prev, t) && motionOK() && ['move', 'place', 'remove'].includes(t.view.last.type)) animate(prev.view, t.view.last);
    else { player.stop(); draw(); }
  }

  // Slide a moved piece, drop a placed one, shrink a removed one away; then draw the real state.
  function animate(before, last) {
    player.play(async (wait) => {
      if (last.type === 'move' && last.seat !== table.yourSeat) {
        draw({ board: before.board, mover: last.from });
        await nextFrame();
        const g = svg.querySelector('.mm-piece.mover');
        if (g) { const [x, y] = xy(last.to); g.style.transform = `translate(${x}px, ${y}px)`; }
        await wait(260);
      } else if (last.type === 'remove') {
        draw({ board: before.board, pop: last.at });
        await wait(360);
      } else if (last.type === 'place') {
        draw({ board: table.view.board, drop: last.to });
        await wait(240);
      }
    }).then((done) => { if (done) draw(); });
  }

  // frame (optional, while animating): { board, mover: point, pop: point, drop: point }
  function draw(frame = null) {
    if (!table?.view) return;
    const s = table.view;
    const board = frame ? frame.board : s.board;
    const me = table.yourSeat;
    const myTurn = !frame && table.status === 'playing' && s.turn === me && me >= 0;
    const acts = myTurn ? legalActions(s, me) : [];
    const targets = new Set();
    const pickable = new Set();
    const removes = new Set();
    if (myTurn) {
      if (s.removing) acts.forEach((a) => removes.add(a.at));
      else if (s.hand[me] > 0) acts.forEach((a) => targets.add(a.to));
      else if (sel !== null) acts.filter((a) => a.from === sel).forEach((a) => targets.add(a.to));
      else acts.forEach((a) => pickable.add(a.from));
    }
    // Last move: for a removal, also show the move that made the mill.
    const lastMove = s.last?.type === 'remove' ? s.last.prev : (s.last?.type === 'move' || s.last?.type === 'place' ? s.last : null);
    const lastRemoved = s.last?.type === 'remove' ? s.last.at : null;
    const showLast = !frame || frame.drop != null;

    let out = '<rect class="mm-bg" x="0" y="0" width="700" height="700" rx="24"/>';
    for (const [a, b] of LINES) { const [x1, y1] = xy(a), [x2, y2] = xy(b); out += `<line class="mm-line" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`; }
    // Completed mills glow faintly.
    for (const m of MILLS) {
      const v = board[m[0]];
      if (v && m.every((q) => board[q] === v)) {
        const [x1, y1] = xy(m[0]), [x2, y2] = xy(m[2]);
        out += `<line class="mm-mill ${v === 1 ? 'light' : 'dark'}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
      }
    }
    if (showLast && lastMove?.type === 'move' && lastMove.from != null) {
      const [x1, y1] = xy(lastMove.from), [x2, y2] = xy(lastMove.to);
      out += `<line class="mm-trail" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><circle class="mm-from" cx="${x1}" cy="${y1}" r="14"/>`;
    }
    for (let p = 0; p < 24; p++) {
      const [x, y] = xy(p);
      const cls = ['mm-pt', targets.has(p) ? 'target' : ''].join(' ');
      out += `<g class="${cls}" data-p="${p}"><circle class="mm-hit" cx="${x}" cy="${y}" r="46"/><circle class="mm-dot" cx="${x}" cy="${y}" r="10"/>`;
      if (targets.has(p)) out += `<circle class="mm-hint" cx="${x}" cy="${y}" r="18"/>`;
      out += '</g>';
    }
    if (showLast && lastRemoved != null) {
      const [x, y] = xy(lastRemoved);
      out += `<path class="mm-taken" d="M${x - 16} ${y - 16} L${x + 16} ${y + 16} M${x + 16} ${y - 16} L${x - 16} ${y + 16}"/>`;
    }
    let moverSvg = '';
    for (let p = 0; p < 24; p++) {
      const v = board[p];
      if (!v) continue;
      const [x, y] = xy(p);
      const isLast = showLast && lastMove && lastMove.to === p;
      const cls = ['mm-piece', v === 1 ? 'light' : 'dark', pickable.has(p) ? 'can' : '', sel === p && !frame ? 'sel' : '',
        removes.has(p) ? 'rm' : '', frame?.mover === p ? 'mover' : '', frame?.pop === p ? 'pop' : '', frame?.drop === p ? 'drop' : ''].join(' ');
      const g = `<g class="${cls}" data-p="${p}" style="transform: translate(${x}px, ${y}px)">
        <circle class="mm-ring" r="44"/><circle class="mm-base" r="34"/><circle class="mm-top" r="24"/>
        ${isLast ? '<circle class="mm-lastmark" r="7"/>' : ''}</g>`;
      if (frame?.mover === p) moverSvg = g; else out += g;
    }
    svg.innerHTML = out + moverSvg;

    // Players: pieces in hand and on the board.
    el.querySelector('.mm-players').innerHTML = (table.seats || []).map((seat, i) => {
      const hand = s.hand[i];
      const on = onBoard(s.board, i);
      const dots = Array.from({ length: hand }, () => `<span class="mm-chip ${i === 0 ? 'light' : 'dark'} small"></span>`).join('');
      return `<div class="mm-player ${s.phase !== 'over' && s.turn === i ? 'turn' : ''}">
        <span class="mm-chip ${i === 0 ? 'light' : 'dark'}"></span>
        <span class="mm-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${seat.online === false ? ' <i class="off">offline</i>' : ''}</span>
        <span class="mm-count" title="on the board">${on}</span>
        <span class="mm-hand" title="${hand} still to place">${dots}</span></div>`;
    }).join('');

    const msg = el.querySelector('.mm-msg');
    el.querySelector('.mm-cancel').hidden = !(myTurn && sel !== null);
    const name = (i) => `<b>${esc(table.seats?.[i]?.name)}</b> (${SIDE[i]})`;
    const quietNote = s.opts?.drawMoves && s.hand[0] === 0 && s.hand[1] === 0 && s.quiet >= s.opts.drawMoves - 10
      ? ` <span class="muted">${s.opts.drawMoves - s.quiet} moves without a mill until a draw.</span>` : '';
    if (flashMsg) msg.textContent = flashMsg;
    else if (s.phase === 'over') {
      const r = s.result || {};
      const why = { pieces: 'down to two pieces', blocked: 'no legal move', resigned: 'resigned' }[r.reason];
      if (r.draw) msg.innerHTML = `Game over: a draw by ${r.reason === 'repetition' ? 'threefold repetition' : `${s.opts.drawMoves} moves without a mill`}.`;
      else msg.innerHTML = `Game over: ${name(r.winners[0])} wins${why ? ` (${name(1 - r.winners[0])} ${r.reason === 'resigned' ? 'resigned' : `has ${why}`})` : ''}.`;
    } else if (!myTurn) {
      const who = `${name(s.turn)} ${s.removing ? 'made a mill and is choosing a piece to remove…' : table.seats?.[s.turn]?.bot ? 'is thinking…' : 'to move…'}`;
      msg.innerHTML = `${who}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    } else if (s.removing) msg.innerHTML = '<b>Mill!</b> Tap a marked piece to remove it.';
    else if (s.hand[me] > 0) msg.innerHTML = `<b>Your turn</b> (${SIDE[me]}): tap an empty point to place a piece (${s.hand[me]} left).`;
    else if (sel !== null) msg.innerHTML = 'Tap a marked point to move there.';
    else msg.innerHTML = `<b>Your turn</b> (${SIDE[me]}): tap a piece to move${canFly(s.board, s.hand, me, s.opts?.fly) ? ' — <b>you can fly</b> to any empty point' : ''}.${quietNote}`;
  }

  return { update, get busy() { return player.busy; }, destroy() { player.stop(); clearTimeout(flashTimer); el.innerHTML = ''; } };
}
