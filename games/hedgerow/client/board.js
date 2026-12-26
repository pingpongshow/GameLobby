// Hedgerow board UI. The core app calls mount(el, { act, toast }) once and
// then update(table) whenever the server sends new table state.
import { regions, reachable, openSides, pieceAt, isContested } from '../rules.js';
import { createPlayer, isNextMove, motionOK, nextFrame } from '/anim.js';

export const COLORS = ['#d9653b', '#3f6fd8', '#e0a91b', '#8e4bb5'];
const COLOR_NAMES = ['Rust', 'Sky', 'Sun', 'Plum'];
const CELL = 100;
const PAD = 14;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function mount(el, { act }) {
  el.innerHTML = `<div class="hr">
    <div class="hr-players"></div>
    <div class="hr-status"><span class="hr-msg"></span><button class="btn ghost small hr-cancel" type="button" hidden>Cancel</button></div>
    <div class="hr-boardwrap"><svg class="hr-board" role="grid" aria-label="Hedgerow board"></svg></div>
  </div>`;
  const svg = el.querySelector('.hr-board');
  const ui = { piece: null, dest: null, key: null, sending: false };
  let table = null;

  const reset = () => { ui.piece = null; ui.dest = null; };
  el.querySelector('.hr-cancel').addEventListener('click', () => { reset(); draw(); });

  svg.addEventListener('click', async (e) => {
    if (!table || ui.sending) return;
    const s = table.view;
    const me = table.yourSeat;
    if (s.phase === 'over' || s.turn !== me || table.status !== 'playing') return;
    if (player.busy) { player.stop(); draw(); } // a tap skips the animation
    const sideEl = e.target.closest('[data-side]');
    const cellEl = e.target.closest('[data-cell]');
    if (sideEl && ui.dest) {
      return send({ type: 'move', piece: ui.piece, to: ui.dest, wall: sideEl.dataset.side });
    }
    if (!cellEl) return;
    const [r, c] = cellEl.dataset.cell.split(',').map(Number);
    if (s.phase === 'place') {
      if (!pieceAt(s, r, c)) send({ type: 'place', r, c });
      return;
    }
    const pc = pieceAt(s, r, c);
    // Tapping one of your gardeners selects it (tapping the selected one again means "stay here").
    if (pc && pc.seat === me && !(ui.piece === pc.index && !ui.dest)) {
      ui.piece = pc.index; ui.dest = null; return draw();
    }
    if (ui.piece !== null) {
      const ok = reachable(s, me, ui.piece).some((q) => q.r === r && q.c === c);
      if (ok && openSides(s, r, c).length) { ui.dest = { r, c }; return draw(); }
      if (ok) return; // no free side on that square
    }
    reset(); draw();
  });

  async function send(action) {
    ui.sending = true;
    const r = await act(action);
    ui.sending = false;
    if (r.ok) reset();
    draw();
  }

  const player = createPlayer();
  const STEP_MS = 190;

  function update(t) {
    const prevKey = ui.key;
    const prev = table;
    table = t;
    ui.key = `${t.view?.moves}:${t.view?.turn}`;
    if (prevKey !== ui.key) reset();
    if (prev?.view && t.view.moves === prev.view.moves) { if (!player.busy) draw(); return; }
    if (isNextMove(prev, t) && ['move', 'place'].includes(t.view.last.type) && motionOK()) animate(prev.view, t.view);
    else { player.stop(); draw(); }
  }

  const ownedCells = (s) => {
    const o = new Map();
    if (s.phase !== 'place') for (const g of regions(s)) if (g.owners.length === 1) for (const [r, c] of g.cells) o.set(`${r},${c}`, g.owners[0]);
    return o;
  };

  // Walk the gardener along its path, grow the new hedge, then fill any garden that just got sealed.
  // Your own move was already shown at its destination while you chose the hedge, so it skips the walk.
  function animate(before, after) {
    const last = after.last;
    player.play(async (wait) => {
      if (last.type === 'place') {
        draw({ drop: `${last.to.r},${last.to.c}` });
        await wait(320);
        return;
      }
      const own = last.seat === table.yourSeat;
      if (!own && last.path?.length > 1) {
        draw({ view: before, mover: [last.seat, last.piece] });
        await nextFrame();
        for (const [r, c] of last.path.slice(1)) {
          const m = svg.querySelector('.hr-piece.mover');
          if (m) m.style.transform = place(r, c);
          await wait(STEP_MS);
        }
      }
      const was = ownedCells(before);
      const newOwn = new Set([...ownedCells(after).keys()].filter((k) => !was.has(k)));
      draw({ grow: true, newOwn });
      await wait(newOwn.size ? 700 : 380);
    }).then((done) => { if (done) draw(); });
  }

  const place = (r, c) => `translate(${PAD + c * CELL + CELL / 2}px, ${PAD + r * CELL + CELL / 2}px)`;

  // frame (optional, while animating): { view, mover: [seat, piece], drop: 'r,c', grow, newOwn: Set }
  function draw(frame = null) {
    if (!table?.view) return;
    drawPlayers(frame);
    drawStatus();
    drawBoard(frame);
  }

  function drawPlayers(frame) {
    const s = frame?.view ?? table.view;
    const regs = regions(s);
    const sealed = Array(s.players).fill(0);
    for (const g of regs) if (g.owners.length === 1) sealed[g.owners[0]] += g.cells.length;
    el.querySelector('.hr-players').innerHTML = table.seats.map((seat, i) => {
      const done = s.phase !== 'place' && !s.resigned[i] && !isContested(s, i, regs);
      const turn = s.phase !== 'over' && s.turn === i;
      return `<div class="hr-player ${turn ? 'turn' : ''} ${s.resigned[i] ? 'resigned' : ''}" style="--pc:${COLORS[i]}">
        <span class="hr-swatch">${pieceSvg(i, 22)}</span>
        <span class="hr-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === table.yourSeat ? ' <i>(you)</i>' : ''}${!seat.online ? ' <i class="off">offline</i>' : ''}</span>
        <span class="hr-pscore" title="Squares sealed off so far">${s.resigned[i] ? 'resigned' : `${sealed[i]}<small> sq</small>${done ? ' ✓' : ''}`}</span>
      </div>`;
    }).join('');
  }

  function drawStatus() {
    const s = table.view;
    const me = table.yourSeat;
    const msg = el.querySelector('.hr-msg');
    const cancel = el.querySelector('.hr-cancel');
    cancel.hidden = !(ui.piece !== null && s.turn === me);
    const who = (i) => `<b style="color:${COLORS[i]}">${esc(table.seats[i]?.name)}</b>`;
    if (s.phase === 'over') { msg.innerHTML = 'Game over: every gardener is fenced in.'; return; }
    if (s.turn !== me || table.status !== 'playing') {
      const bot = table.seats[s.turn]?.bot;
      msg.innerHTML = `${who(s.turn)} ${bot ? 'is thinking…' : `is ${s.phase === 'place' ? 'placing a gardener' : 'moving'}…`}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
      return;
    }
    if (s.phase === 'place') {
      const left = s.pieces[me].filter((p) => !p).length;
      msg.innerHTML = `<b>Your turn:</b> tap an empty square to place a gardener (${left} left).`;
    } else if (ui.piece === null) msg.innerHTML = '<b>Your turn:</b> tap one of your gardeners.';
    else if (!ui.dest) msg.innerHTML = 'Tap a highlighted square (up to 2 steps) or the gardener again to stay.';
    else msg.innerHTML = 'Now tap a side of that square to plant a hedge.';
  }

  function drawBoard(frame) {
    const s = frame?.view ?? table.view;
    const me = table.yourSeat;
    const n = s.size;
    const W = n * CELL + PAD * 2;
    svg.setAttribute('viewBox', `0 0 ${W} ${W}`);
    const myTurn = !frame?.view && s.phase !== 'over' && s.turn === me && table.status === 'playing';
    const X = (c) => PAD + c * CELL;
    const Y = (r) => PAD + r * CELL;
    let out = `<rect class="hr-rim" x="0" y="0" width="${W}" height="${W}" rx="18"/>`;

    // Lawn with sealed territory tinted in the owner's colour.
    const owner = {};
    if (s.phase !== 'place') for (const g of regions(s)) if (g.owners.length === 1) for (const [r, c] of g.cells) owner[`${r},${c}`] = g.owners[0];
    const reach = myTurn && s.phase === 'move' && ui.piece !== null && !ui.dest
      ? new Set(reachable(s, me, ui.piece).filter((q) => openSides(s, q.r, q.c).length).map((q) => `${q.r},${q.c}`)) : new Set();
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const k = `${r},${c}`;
      const empty = !pieceAt(s, r, c);
      const cls = ['hr-cell', (r + c) % 2 ? 'b' : 'a'];
      if (myTurn && s.phase === 'place' && empty) cls.push('pick');
      if (reach.has(k)) cls.push('reach');
      out += `<g data-cell="${k}" class="${cls.join(' ')}"><rect x="${X(c)}" y="${Y(r)}" width="${CELL}" height="${CELL}"/>`;
      if (owner[k] !== undefined) out += `<rect class="hr-own${frame?.newOwn?.has(k) ? ' newown' : ''}" x="${X(c)}" y="${Y(r)}" width="${CELL}" height="${CELL}" fill="${COLORS[owner[k]]}"/>`;
      if (reach.has(k)) out += `<circle class="hr-dot" cx="${X(c) + CELL / 2}" cy="${Y(r) + CELL / 2}" r="12"/>`;
      out += '</g>';
    }

    // Hedges.
    const last = !frame?.view && s.last?.type === 'move' ? s.last : null;
    const lastKey = last && edgeKeyFor(s, last.to.r, last.to.c, last.wall);
    for (const [k, seat] of Object.entries(s.walls)) {
      const [r, c, side] = k.split(',');
      out += hedge(+r, +c, side, `hr-hedge${k === lastKey ? ' fresh' : ''}${k === lastKey && frame?.grow ? ` grow ${side}` : ''}`, COLORS[seat]);
    }

    // Last move trail.
    if (last && (last.from.r !== last.to.r || last.from.c !== last.to.c)) {
      out += `<circle class="hr-from" cx="${X(last.from.c) + CELL / 2}" cy="${Y(last.from.r) + CELL / 2}" r="14" stroke="${COLORS[last.seat]}"/>`;
    }

    // Gardeners.
    for (let p = 0; p < s.players; p++) s.pieces[p].forEach((q, i) => {
      if (!q) return;
      let { r, c } = q;
      const moving = myTurn && p === me && ui.piece === i;
      if (moving && ui.dest) {
        out += `<g class="hr-ghost" style="transform: ${place(r, c)}">${pieceShape(p)}</g>`;
        ({ r, c } = ui.dest);
      }
      const mover = frame?.mover && frame.mover[0] === p && frame.mover[1] === i;
      const cls = ['hr-piece', moving ? 'sel' : '', myTurn && p === me && s.phase === 'move' ? 'mine' : '', s.resigned[p] ? 'resigned' : '',
        !frame?.view && s.last?.to && s.last.to.r === r && s.last.to.c === c && s.last.seat === p ? 'lastmoved' : '',
        mover ? 'mover' : '', frame?.drop === `${r},${c}` ? 'dropin' : ''].join(' ');
      out += `<g class="${cls}" data-cell="${r},${c}" style="transform: ${place(r, c)}">
        <circle class="hr-halo" r="44"/>${pieceShape(p)}</g>`;
    });

    // Side picker on the chosen square: four triangles, one per side.
    if (myTurn && ui.dest) {
      const { r, c } = ui.dest;
      const x = X(c), y = Y(r), m = CELL / 2;
      const tri = { N: [[0, 0], [CELL, 0], [m, m]], E: [[CELL, 0], [CELL, CELL], [m, m]], S: [[CELL, CELL], [0, CELL], [m, m]], W: [[0, CELL], [0, 0], [m, m]] };
      for (const side of openSides(s, r, c)) {
        const pts = tri[side].map(([a, b]) => `${x + a},${y + b}`).join(' ');
        const [er, ec, es] = edgeKeyFor(s, r, c, side).split(',');
        out += `<g class="hr-side" data-side="${side}"><polygon points="${pts}"/>${hedge(+er, +ec, es, 'hr-hedge preview', COLORS[me])}</g>`;
      }
    }
    svg.innerHTML = out;
    const mover = svg.querySelector('.hr-piece.mover');
    if (mover) svg.appendChild(mover); // the walking gardener stays on top

    function hedge(r, c, side, cls, tint) {
      const t = 22;
      const x = side === 'E' ? X(c + 1) - t / 2 : X(c) - 4;
      const y = side === 'E' ? Y(r) - 4 : Y(r + 1) - t / 2;
      const w = side === 'E' ? t : CELL + 8;
      const h = side === 'E' ? CELL + 8 : t;
      return `<g class="${cls}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${t / 2}"/>
        <rect class="hr-tint" x="${x + (side === 'E' ? t / 2 - 2 : 10)}" y="${y + (side === 'E' ? 10 : t / 2 - 2)}" width="${side === 'E' ? 4 : w - 20}" height="${side === 'E' ? h - 20 : 4}" rx="2" fill="${tint}"/></g>`;
    }
  }

  return { update, get busy() { return player.busy; }, destroy() { player.stop(); el.innerHTML = ''; } };
}

function edgeKeyFor(s, r, c, side) {
  if (side === 'N') return `${r - 1},${c},S`;
  if (side === 'W') return `${r},${c - 1},E`;
  return `${r},${c},${side}`;
}

// A gardener: round body with a wide-brimmed hat, in the player's colour.
function pieceShape(p) {
  const col = COLORS[p];
  return `<circle r="30" fill="${col}" class="hr-body"/>
    <ellipse cx="0" cy="-8" rx="26" ry="8" fill="#2b2418" opacity=".85"/>
    <path d="M-14 -10 Q-12 -30 0 -30 Q12 -30 14 -10 Z" fill="#2b2418" opacity=".85"/>
    <circle cx="-8" cy="8" r="3.2" fill="#fff"/><circle cx="8" cy="8" r="3.2" fill="#fff"/>
    <title>${COLOR_NAMES[p]}</title>`;
}

function pieceSvg(p, size) {
  return `<svg viewBox="-36 -36 72 72" width="${size}" height="${size}" aria-hidden="true">${pieceShape(p)}</svg>`;
}

