// Checkers board UI. Tap a piece, then each landing square; a full move is sent as one action.
import { legalMoves, owner, isKing, N, idx } from '../rules.js';
import { createPlayer, isNextMove, motionOK, nextFrame } from '/anim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SIDE = ['Dark', 'Light'];
const C = 100;
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

export function mount(el, { act }) {
  el.innerHTML = `<div class="ck">
    <div class="ck-players"></div>
    <div class="ck-status"><span class="ck-msg"></span><button class="btn ghost small ck-cancel" type="button" hidden>Cancel</button></div>
    <div class="ck-wrap"><svg class="ck-board" viewBox="0 0 ${N * C} ${N * C}" role="grid" aria-label="Checkers board"></svg></div>
  </div>`;
  const svg = el.querySelector('.ck-board');
  let table = null;
  let path = [];
  let key = null;
  let sending = false;

  el.querySelector('.ck-cancel').addEventListener('click', () => { path = []; draw(); });

  const flip = () => table.yourSeat === 1;            // your pieces at the bottom
  const toScreen = (r, c) => (flip() ? [7 - r, 7 - c] : [r, c]);

  svg.addEventListener('click', async (e) => {
    const sq = e.target.closest('[data-sq]');
    if (!sq || !table || sending) return;
    const s = table.view;
    const me = table.yourSeat;
    if (table.status !== 'playing' || s.turn !== me) return;
    if (player.busy) { player.stop(); draw(); } // a tap skips the animation
    const [r, c] = sq.dataset.sq.split(',').map(Number);
    const moves = legalMoves(s.board, me);
    const v = s.board[idx(r, c)];
    // Start (or restart) from one of your pieces that can move.
    if (path.length <= 1 && owner(v) === me) {
      path = moves.some((m) => same(m.path[0], [r, c])) ? [[r, c]] : [];
      if (!path.length) flash('That piece has no legal move' + (moves[0]?.captures.length ? ': a capture elsewhere is compulsory.' : '.'));
      return draw();
    }
    if (!path.length) return;
    const ext = [...path, [r, c]];
    const matching = moves.filter((m) => m.path.length >= ext.length && ext.every((p, i) => same(p, m.path[i])));
    if (!matching.length) { path = []; return draw(); }
    path = ext;
    const done = matching.find((m) => m.path.length === ext.length);
    if (done) {
      sending = true;
      draw();
      const res = await act({ type: 'move', path: done.path });
      sending = false;
      if (!res.ok) path = [];
      draw();
    } else draw();
  });

  let flashMsg = null, flashTimer = null;
  function flash(m) { flashMsg = m; clearTimeout(flashTimer); flashTimer = setTimeout(() => { flashMsg = null; draw(); }, 2500); }

  const player = createPlayer();
  const HOP_MS = 210;

  function update(t) {
    const prev = table;
    table = t;
    const k = `${t.view?.moves}:${t.view?.turn}`;
    if (k !== key) { key = k; path = []; }
    if (prev?.view && t.view.moves === prev.view.moves) { if (!player.busy) draw(); return; }
    if (isNextMove(prev, t) && t.view.last.type === 'move' && motionOK()) animate(prev.view, t.view.last);
    else { player.stop(); draw(); }
  }

  // Slide the piece hop by hop, popping each captured piece as it is jumped; crown with a flourish.
  // Your own move was already shown at its landing square while you entered it, so it only pops and crowns.
  function animate(before, last) {
    const dest = last.path.at(-1).join(',');
    const own = last.seat === table.yourSeat;
    player.play(async (wait) => {
      if (own) {
        const board = table.view.board.slice();
        for (const [r, c] of last.captures) board[idx(r, c)] = before.board[idx(r, c)];
        draw({ board, pop: last.captures.map(String), crown: last.crown ? dest : null });
        await wait(last.captures.length || last.crown ? 420 : 0);
        return;
      }
      draw({ board: before.board, mover: last.path[0].join(',') });
      await nextFrame();
      for (let i = 1; i < last.path.length; i++) {
        const mover = svg.querySelector('.ck-piece.mover');
        if (mover) mover.style.transform = place(...last.path[i]);
        await wait(HOP_MS);
        const cap = last.captures[i - 1];
        if (cap) svg.querySelector(`.ck-piece[data-at="${cap.join(',')}"]`)?.classList.add('pop');
      }
      if (last.crown) {
        draw({ board: table.view.board, crown: dest });
        await wait(450);
      } else if (last.captures.length) await wait(180);
    }).then((done) => { if (done) draw(); });
  }

  const place = (r, c) => { const [y, x] = toScreen(r, c); return `translate(${x * C + 50}px, ${y * C + 50}px)`; };

  // frame (optional, while animating): { board, mover: 'r,c', pop: ['r,c'], crown: 'r,c' }
  function draw(frame = null) {
    if (!table?.view) return;
    const s = frame ? { ...table.view, board: frame.board, last: null } : table.view;
    const me = table.yourSeat;
    const myTurn = !frame && table.status === 'playing' && s.turn === me;
    const moves = myTurn ? legalMoves(s.board, me) : [];
    const movable = new Set(moves.map((m) => m.path[0].join(',')));
    const next = new Set();
    const pendingCaps = [];
    if (path.length) {
      for (const m of moves) {
        if (m.path.length > path.length && path.every((p, i) => same(p, m.path[i]))) {
          next.add(m.path[path.length].join(','));
          if (path.length > 1) pendingCaps.push(...m.captures.slice(0, path.length - 1));
        }
      }
    }
    const last = s.last?.type === 'move' ? s.last : null;
    const lastSq = new Set(last ? [last.path[0].join(','), last.path.at(-1).join(',')] : []);

    let out = '';
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const [y, x] = toScreen(r, c);
      const dark = (r + c) % 2 === 1;
      const k = `${r},${c}`;
      const cls = ['ck-sq', dark ? 'd' : 'l', lastSq.has(k) ? 'last' : '', next.has(k) ? 'next' : ''].join(' ');
      out += `<g class="${cls}" ${dark ? `data-sq="${k}"` : ''}><rect x="${x * C}" y="${y * C}" width="${C}" height="${C}"/>`;
      if (next.has(k)) out += `<circle class="ck-dot" cx="${x * C + 50}" cy="${y * C + 50}" r="16"/>`;
      out += '</g>';
    }
    // Last move: a line along the path, crosses where pieces were taken.
    if (last) {
      const pts = last.path.map(([r, c]) => { const [y, x] = toScreen(r, c); return `${x * C + 50},${y * C + 50}`; }).join(' ');
      out += `<polyline class="ck-trail" points="${pts}"/>`;
      for (const [r, c] of last.captures) {
        const [y, x] = toScreen(r, c);
        out += `<g class="ck-taken" transform="translate(${x * C + 50} ${y * C + 50})"><path d="M-14 -14 L14 14 M14 -14 L-14 14"/></g>`;
      }
    }
    // Pieces (the one being moved is drawn at its current landing square).
    const moving = !frame && path.length ? path[0].join(',') : null;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const v = s.board[idx(r, c)];
      if (!v) continue;
      const k = `${r},${c}`;
      let [y, x] = toScreen(r, c);
      const isMoving = k === moving;
      if (isMoving && path.length > 1) [y, x] = toScreen(...path.at(-1));
      const taken = pendingCaps.some(([a, b]) => a === r && b === c);
      const cls = ['ck-piece', owner(v) === 0 ? 'dark' : 'light', isKing(v) ? 'king' : '', movable.has(k) && !path.length ? 'can' : '',
        isMoving ? 'sel' : '', taken ? 'taken' : '', frame?.mover === k ? 'mover' : '', frame?.pop?.includes(k) ? 'pop' : '',
        frame?.crown === k ? 'crowned' : ''].join(' ');
      out += `<g class="${cls}" data-at="${k}" data-sq="${isMoving && path.length > 1 ? path.at(-1).join(',') : k}" style="transform: translate(${x * C + 50}px, ${y * C + 50}px)">
        <circle class="ck-ring" r="44"/><circle class="ck-base" r="38"/><circle class="ck-top" r="30"/>
        ${isKing(v) ? '<path class="ck-crown" d="M-17 8 L-20 -10 L-9 -1 L0 -15 L9 -1 L20 -10 L17 8 Z"/>' : ''}</g>`;
    }
    svg.innerHTML = out;
    const mover = svg.querySelector('.ck-piece.mover');
    if (mover) svg.appendChild(mover); // keep the sliding piece above the others

    el.querySelector('.ck-players').innerHTML = table.seats.map((seat, i) => {
      const k = countOf(s.board, i);
      return `<div class="ck-player ${s.phase !== 'over' && s.turn === i ? 'turn' : ''}">
        <span class="ck-chip ${i === 0 ? 'dark' : 'light'}"></span>
        <span class="ck-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${!seat.online ? ' <i class="off">offline</i>' : ''}</span>
        <span class="ck-count">${k.men}${k.kings ? ` +${k.kings}♛` : ''}</span></div>`;
    }).join('');

    const msg = el.querySelector('.ck-msg');
    el.querySelector('.ck-cancel').hidden = !(myTurn && path.length);
    const name = (i) => `<b>${esc(table.seats[i]?.name)}</b> (${SIDE[i]})`;
    if (flashMsg) msg.textContent = flashMsg;
    else if (s.phase === 'over') msg.innerHTML = `Game over${s.result?.draw ? `: draw by ${s.result.reason === 'repetition' ? 'threefold repetition' : 'the 40-move rule'}` : '.'}`;
    else if (!myTurn) msg.innerHTML = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : 'to move…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    else if (path.length > 1) msg.innerHTML = 'Keep jumping: tap the next landing square.';
    else if (path.length === 1) msg.innerHTML = 'Tap where to move.';
    else msg.innerHTML = `<b>Your turn</b> (${SIDE[me]}): tap a piece${moves[0]?.captures.length ? '. <b>You must capture.</b>' : '.'}${s.quiet >= 40 ? ` <span class="muted">${80 - s.quiet} quiet moves until a draw.</span>` : ''}`;
  }

  return { update, get busy() { return player.busy; }, destroy() { player.stop(); el.innerHTML = ''; } };
}

function countOf(board, seat) {
  let men = 0, kings = 0;
  for (const v of board) if (owner(v) === seat) isKing(v) ? kings++ : men++;
  return { men, kings };
}
