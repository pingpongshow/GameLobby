// Pachisi board UI: a 15 x 15 cross. Tap Roll (or the die), then tap a highlighted pawn to move it.
// The board is turned so that your own yard is bottom left.
import { legalPawns, startSquare, SAFE, HOME, LAST_TRACK, homeCount } from '../rules.js';

export const COLORS = ['#d64541', '#2e9e57', '#e6b422', '#2f6fd6']; // by quarter: left, top, right, bottom
const COLOR_NAMES = ['Red', 'Green', 'Yellow', 'Blue'];
const C = 40, N = 15, SIZE = C * N;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };

// Track squares (row, col) clockwise from (6,0); square 1 is quarter 0's start.
const LOOP = [];
for (let c = 0; c <= 5; c++) LOOP.push([6, c]);
for (let r = 5; r >= 0; r--) LOOP.push([r, 6]);
LOOP.push([0, 7]);
for (let r = 0; r <= 5; r++) LOOP.push([r, 8]);
for (let c = 9; c <= 14; c++) LOOP.push([6, c]);
LOOP.push([7, 14]);
for (let c = 14; c >= 9; c--) LOOP.push([8, c]);
for (let r = 9; r <= 14; r++) LOOP.push([r, 8]);
LOOP.push([14, 7]);
for (let r = 14; r >= 9; r--) LOOP.push([r, 6]);
for (let c = 5; c >= 0; c--) LOOP.push([8, c]);
LOOP.push([7, 0]);

// Quarter-turn clockwise of a point (y = row, x = col, continuous grid units).
const turn1 = ([y, x]) => [x, N - y];
const turnN = (p, k) => { for (let i = 0; i < k; i++) p = turn1(p); return p; };
const cellCentre = ([r, c]) => [r + 0.5, c + 0.5];

// Board positions (cell centres, unrotated) for quarter 0, turned for the others.
const Q0 = {
  column: [1, 2, 3, 4, 5].map((c) => [7.5, c + 0.5]),       // progress 51..55
  home: [7.5, 6.45],                                          // progress 56
  yard: [[2, 2], [2, 4], [4, 2], [4, 4]].map(([y, x]) => [y - 0.0, x - 0.0]),
};

export function mount(el, { act }) {
  el.innerHTML = `<div class="pz">
    <div class="pz-players"></div>
    <div class="pz-status"><span class="pz-die"></span><span class="pz-msg"></span><button class="btn primary pz-roll" type="button" hidden>Roll</button></div>
    <div class="pz-wrap"><svg class="pz-board" viewBox="0 0 ${SIZE} ${SIZE}" aria-label="Pachisi board"></svg></div>
  </div>`;
  const svg = el.querySelector('.pz-board');
  let table = null, sending = false;

  async function send(action) {
    if (sending) return;
    sending = true; draw();
    await act(action);
    sending = false;
    draw();
  }
  const canRoll = () => table && table.status === 'playing' && table.view.phase === 'roll' && table.view.turn === table.yourSeat;
  el.querySelector('.pz-roll').addEventListener('click', () => { if (canRoll()) send({ type: 'roll' }); });
  svg.addEventListener('click', (e) => {
    if (!table || sending) return;
    if (e.target.closest('.pz-bigdie') && canRoll()) return send({ type: 'roll' });
    const hit = e.target.closest('[data-pawn]');
    if (!hit) return;
    const s = table.view, me = table.yourSeat;
    if (table.status !== 'playing' || s.phase !== 'move' || s.turn !== me) return;
    const pawn = Number(hit.dataset.pawn);
    if (legalPawns(s, me).includes(pawn)) send({ type: 'move', pawn });
  });

  function update(t) { table = t; draw(); }

  function draw() {
    if (!table?.view) return;
    const s = table.view;
    const me = table.yourSeat;
    const mine = me >= 0 && me < s.players;
    const myTurn = table.status === 'playing' && s.turn === me && s.phase !== 'over';
    const spin = mine ? (3 - s.quarter[me] + 4) % 4 : 0;
    const P = (pt) => turnN(pt, spin);           // unrotated grid point -> screen grid point
    const xy = (pt) => { const [y, x] = P(pt); return [x * C, y * C]; };
    const rect = (r, c, cls, extra = '') => { const [y0, x0] = P([r, c]), [y1, x1] = P([r + 1, c + 1]);
      return `<rect class="${cls}" x="${Math.min(x0, x1) * C}" y="${Math.min(y0, y1) * C}" width="${C}" height="${C}" ${extra}/>`; };
    const quarterOf = (q) => (pt) => turnN(pt, q);
    const seatOfQuarter = {};
    s.quarter.forEach((q, seat) => { seatOfQuarter[q] = seat; });

    let out = `<rect class="pz-bg" x="0" y="0" width="${SIZE}" height="${SIZE}" rx="12"/>`;
    // Yards.
    for (let q = 0; q < 4; q++) {
      const [ya, xa] = P(quarterOf(q)([0, 0])), [yb, xb] = P(quarterOf(q)([6, 6]));
      const x = Math.min(xa, xb) * C, y = Math.min(ya, yb) * C;
      const used = seatOfQuarter[q] !== undefined;
      out += `<rect class="pz-yard${used ? '' : ' unused'}" x="${x + 4}" y="${y + 4}" width="${6 * C - 8}" height="${6 * C - 8}" rx="14" fill="${COLORS[q]}"/>
        <rect class="pz-yardin" x="${x + C}" y="${y + C}" width="${4 * C}" height="${4 * C}" rx="10"/>`;
      for (const spot of Q0.yard) { const [cx, cy] = xy(quarterOf(q)(spot)); out += `<circle class="pz-spot" cx="${cx}" cy="${cy}" r="15" stroke="${COLORS[q]}"/>`; }
    }
    // Track, safe squares and start squares.
    const starts = new Map([0, 1, 2, 3].map((q) => [startSquare(q), q]));
    LOOP.forEach(([r, c], sq) => {
      const q = starts.get(sq);
      out += rect(r, c, 'pz-sq', q !== undefined ? `fill="${COLORS[q]}"` : '');
      if (SAFE.has(sq) && q === undefined) { const [cx, cy] = xy(cellCentre([r, c])); out += `<circle class="pz-safe" cx="${cx}" cy="${cy}" r="12"/>`; }
    });
    // Home columns and the centre.
    for (let q = 0; q < 4; q++) {
      for (const [y, x] of Q0.column) { const [r, c] = quarterOf(q)([y, x]).map((v) => Math.floor(v)); out += rect(r, c, 'pz-col', `fill="${COLORS[q]}"`); }
      // The column's entrance square on the track (quarter 0: row 7, col 0) gets an arrow.
      const [ax, ay] = xy(quarterOf(q)([7.5, 0.5])), [bx, by] = xy(quarterOf(q)([7.5, 1.3]));
      out += `<line class="pz-arrow" x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="${COLORS[q]}"/>`;
      const tri = [[6, 6], [9, 6], [7.5, 7.5]].map((p) => xy(quarterOf(q)(p)).join(',')).join(' ');
      out += `<polygon class="pz-centre" points="${tri}" fill="${COLORS[q]}"/>`;
    }
    // Where each pawn is drawn.
    const posOf = (seat, i, p) => {
      const qt = quarterOf(s.quarter[seat]);
      if (p === -1) return qt(Q0.yard[i]);
      if (p === HOME) return qt(Q0.home);
      if (p > LAST_TRACK) return qt(Q0.column[p - LAST_TRACK - 1]);
      return cellCentre(LOOP[(startSquare(s.quarter[seat]) + p) % 52]);
    };
    const movable = new Set(myTurn && s.phase === 'move' && !sending ? legalPawns(s, me) : []);
    const groups = new Map();
    s.pawns.forEach((list, seat) => {
      if (s.resigned[seat]) return;
      list.forEach((p, i) => {
        const pt = posOf(seat, i, p);
        const k = pt.join(',');
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push({ seat, i, p, pt });
      });
    });
    // Last move marker.
    const last = s.last?.type === 'move' ? s.last : null;
    if (last && last.from >= 0) { const [cx, cy] = xy(posOf(last.seat, last.pawn, last.from)); out += `<circle class="pz-from" cx="${cx}" cy="${cy}" r="14" stroke="${COLORS[s.quarter[last.seat]]}"/>`; }
    for (const list of groups.values()) {
      const offs = list.length === 1 ? [[0, 0]] : list.map((_, k) => { const a = (k / list.length) * 2 * Math.PI; return [Math.cos(a) * 8, Math.sin(a) * 8]; });
      list.forEach(({ seat, i, p, pt }, k) => {
        const [cx, cy] = xy(pt);
        const col = COLORS[s.quarter[seat]];
        const can = seat === me && movable.has(i);
        const isLast = last && last.seat === seat && last.pawn === i;
        const r = list.length > 2 ? 10 : list.length === 2 ? 12 : 14;
        out += `<g class="pz-pawn${can ? ' can' : ''}${isLast ? ' lastmoved' : ''}" data-mk="pz:${seat}:${i}" data-in="none"${can ? ` data-pawn="${i}"` : ''}>
          ${can ? `<circle class="pz-halo" cx="${cx + offs[k][0]}" cy="${cy + offs[k][1]}" r="${r + 7}"/>` : ''}
          <circle class="pz-body" cx="${cx + offs[k][0]}" cy="${cy + offs[k][1]}" r="${r}" fill="${col}"/>
          <circle class="pz-dot" cx="${cx + offs[k][0]}" cy="${cy + offs[k][1]}" r="${r * 0.35}"/>
          ${p === HOME ? '' : `<title>${COLOR_NAMES[s.quarter[seat]]} pawn</title>`}</g>`;
      });
    }
    // A big die in the centre when it is your turn to roll.
    if (myTurn && s.phase === 'roll' && !sending) {
      const [cx, cy] = [SIZE / 2, SIZE / 2];
      out += `<g class="pz-bigdie"><rect x="${cx - 26}" y="${cy - 26}" width="52" height="52" rx="10"/><text x="${cx}" y="${cy + 6}">Roll</text></g>`;
    }
    svg.innerHTML = out;

    // Players.
    el.querySelector('.pz-players').innerHTML = table.seats.slice(0, s.players).map((seat, i) => {
      const t = s.phase !== 'over' && s.turn === i;
      return `<div class="pz-player${t ? ' turn' : ''}${s.resigned[i] ? ' resigned' : ''}" style="--pz:${COLORS[s.quarter[i]]}">
        <span class="pz-chip" title="${COLOR_NAMES[s.quarter[i]]}"></span>
        <span class="pz-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${seat.online === false && !seat.bot ? ' <i class="off">offline</i>' : ''}</span>
        <span class="pz-score">${s.resigned[i] ? 'resigned' : `${homeCount(s, i)}/${s.pawns[i].length} <small>home</small>`}</span></div>`;
    }).join('');

    // Die and message.
    const shownDie = s.die ?? s.skipped?.die ?? (s.last?.type === 'move' || s.last?.type === 'roll' ? s.last.die : null);
    const dieSeat = s.die ? s.turn : s.skipped ? s.skipped.seat : s.last?.seat;
    // Motion keys (see /motion.js): the die tumbles when rolled; pawns ('pz:seat:i') slide when they move.
    const rollNo = s.last?.type === 'move' ? s.moves - 1 : s.moves;
    el.querySelector('.pz-die').innerHTML = shownDie ? `<span class="pz-dieroll" data-mk="pzd:${rollNo}:${shownDie}" data-in="roll">${dieSvg(shownDie, COLORS[s.quarter[dieSeat] ?? 0])}</span>` : '';
    const name = (i) => `<b style="color:${COLORS[s.quarter[i]]}">${esc(table.seats[i]?.name)}</b>`;
    let msg = '';
    if (s.last?.type === 'move') {
      const L = s.last;
      msg += `${L.seat === me ? 'You' : name(L.seat)} ${L.entered ? 'brought a pawn out' : L.home ? 'got a pawn home' : `moved ${L.die}`}`;
      if (L.captured.length) msg += `, sending ${L.captured.map((c) => (c.seat === me ? 'your' : `${name(c.seat)}'s`)).join(' and ')} pawn back to the yard`;
      msg += '. ';
    } else if (s.last?.type === 'resign') msg += `${name(s.last.seat)} resigned. `;
    if (s.skipped) msg += `${s.skipped.seat === me ? 'You' : name(s.skipped.seat)} rolled ${s.skipped.die}: ${s.skipped.why === 'three sixes' ? 'a third 6, turn over' : 'no move'}. `;
    if (s.phase === 'over') msg += 'Game over.';
    else if (myTurn) {
      if (s.phase === 'roll') msg += `<b>Your turn:</b> roll the die${s.sixes ? ' again (you rolled a 6)' : ''}.`;
      else msg += `<b>You rolled ${s.die}:</b> tap a highlighted pawn.`;
    } else {
      msg += `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : s.phase === 'roll' ? 'to roll…' : `rolled ${s.die}, moving…`}`;
      if (me < 0 || !mine) msg += ' <span class="muted">(watching)</span>';
    }
    el.querySelector('.pz-msg').innerHTML = msg;
    const btn = el.querySelector('.pz-roll');
    btn.hidden = !(myTurn && s.phase === 'roll');
    btn.disabled = sending;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}

function dieSvg(n, col) {
  return `<svg viewBox="-20 -20 40 40" width="34" height="34" aria-label="die showing ${n}"><rect x="-17" y="-17" width="34" height="34" rx="7" fill="#fffdf8" stroke="${col}" stroke-width="3"/>
    ${PIPS[n].map(([a, b]) => `<circle cx="${a * 9}" cy="${b * 9}" r="3.4" fill="#222"/>`).join('')}</svg>`;
}
