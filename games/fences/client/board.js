// Fences board UI. Tap a highlighted square to move; tap a groove to preview a wall, then Rotate / Place wall.
// The board is turned so that your own pawn starts at the bottom.
import { wallGrid, pawnTargets, wallProblem, distances } from '../rules.js';
import { isNextMove, motionOK } from '/anim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const COLORS = ['#d24b3e', '#2f6fca', '#e0a224', '#3d9a5b'];
const COLOR_NAMES = ['Red', 'Blue', 'Gold', 'Green'];
const C = 40;       // cell
const G = 10;       // groove
const P = C + G;    // pitch
const PAD = 12;     // room for the goal stripes
const ROT = { N: 0, E: -90, S: 180, W: 90 }; // a pawn heading to this edge started on the opposite one

export function mount(el, { act }) {
  el.innerHTML = `<div class="fn">
    <div class="fn-players"></div>
    <div class="fn-status"><span class="fn-msg"></span></div>
    <div class="fn-wallbar" hidden>
      <button class="btn small fn-rotate" type="button">Rotate</button>
      <button class="btn small fn-place" type="button">Place wall</button>
      <button class="btn ghost small fn-cancel" type="button">Cancel</button>
    </div>
    <div class="fn-wrap"><svg class="fn-board" role="grid" aria-label="Fences board"></svg></div>
  </div>`;
  const svg = el.querySelector('.fn-board');
  let table = null;
  let preview = null; // { o, r, c } wall being considered
  let sending = false;
  let key = null;
  let pop = false;

  const myTurn = () => table && table.status === 'playing' && table.view.phase === 'play' && table.yourSeat >= 0 && table.view.turn === table.yourSeat;

  async function send(action) {
    if (sending) return;
    sending = true;
    const r = await act(action);
    sending = false;
    if (r?.ok) preview = null;
    draw();
  }

  el.querySelector('.fn-rotate').addEventListener('click', () => {
    if (!preview) return;
    preview = { ...preview, o: preview.o === 'h' ? 'v' : 'h' };
    draw();
  });
  el.querySelector('.fn-cancel').addEventListener('click', () => { preview = null; draw(); });
  el.querySelector('.fn-place').addEventListener('click', () => {
    if (preview && myTurn() && !wallProblem(table.view, preview.o, preview.r, preview.c)) send({ type: 'wall', ...preview });
  });

  svg.addEventListener('click', (e) => {
    if (!table || sending || !myTurn()) return;
    const s = table.view;
    const me = table.yourSeat;
    const g = svg.querySelector('.fn-rot');
    if (!g) return;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const ctm = g.getScreenCTM();
    if (!ctm) return;
    const { x, y } = pt.matrixTransform(ctm.inverse());
    const n = s.n;
    // A highlighted square: move there.
    const cc = Math.floor((x - PAD) / P), rr = Math.floor((y - PAD) / P);
    const inCell = cc >= 0 && rr >= 0 && cc < n && rr < n && (x - PAD) - cc * P <= C && (y - PAD) - rr * P <= C;
    if (inCell && pawnTargets(wallGrid(s), s.pawns, me).some((t) => t.r === rr && t.c === cc)) {
      preview = null;
      return send({ type: 'move', r: rr, c: cc });
    }
    if (!s.wallsLeft[me]) return;
    // Nearest groove crossing; the wall lies along whichever groove the tap is closer to.
    const k = (v) => Math.max(0, Math.min(n - 2, Math.round((v - PAD + G / 2) / P) - 1));
    const kx = k(x), ky = k(y);
    const gx = PAD + (kx + 1) * P - G / 2, gy = PAD + (ky + 1) * P - G / 2;
    const dx = Math.abs(x - gx), dy = Math.abs(y - gy);
    if (Math.min(dx, dy) > G / 2 + C * 0.3) { preview = null; return draw(); } // deep inside a square
    const o = dy <= dx ? 'h' : 'v';
    if (preview && preview.r === ky && preview.c === kx && preview.o === o) preview = { ...preview, o: o === 'h' ? 'v' : 'h' };
    else preview = { o, r: ky, c: kx };
    draw();
  });

  function update(t) {
    const prev = table;
    table = t;
    const k = `${t.view?.moves}`;
    if (k !== key) { key = k; preview = null; }
    pop = isNextMove(prev, t) && motionOK();
    draw();
    pop = false;
  }

  function wallRect(o, r, c, cls, extra = '') {
    const x = PAD + c * P, y = PAD + r * P;
    if (o === 'h') return `<rect class="${cls}" x="${x}" y="${y + C}" width="${2 * P - G}" height="${G}" rx="3" ${extra}/>`;
    return `<rect class="${cls}" x="${x + C}" y="${y}" width="${G}" height="${2 * P - G}" rx="3" ${extra}/>`;
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view;
    const n = s.n;
    const me = table.yourSeat;
    const mine = myTurn();
    const W = n * P - G + 2 * PAD;
    svg.setAttribute('viewBox', `0 0 ${W} ${W}`);
    const rot = me >= 0 && me < s.players ? ROT[s.goals[me]] : 0;

    let out = `<g class="fn-rot" transform="rotate(${rot} ${W / 2} ${W / 2})">`;
    out += `<rect class="fn-bg" x="0" y="0" width="${W}" height="${W}" rx="10"/>`;
    // Goal stripes: each player's target edge in their colour.
    for (let p = 0; p < s.players; p++) {
      if (s.resigned[p]) continue;
      const L = n * P - G, t = PAD - 5;
      const gl = s.goals[p];
      const [x, y, w, h] = gl === 'N' ? [PAD, 2, L, t] : gl === 'S' ? [PAD, W - 2 - t, L, t] : gl === 'W' ? [2, PAD, t, L] : [W - 2 - t, PAD, t, L];
      out += `<rect class="fn-goal" x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${COLORS[p]}"/>`;
    }
    const targets = mine ? pawnTargets(wallGrid(s), s.pawns, me) : [];
    const last = s.last;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const isT = targets.some((t) => t.r === r && t.c === c);
      const wasFrom = last?.type === 'move' && last.from.r === r && last.from.c === c;
      out += `<rect class="fn-cell ${isT ? 'target' : ''} ${wasFrom ? 'from' : ''}" x="${PAD + c * P}" y="${PAD + r * P}" width="${C}" height="${C}" rx="5"/>`;
      if (isT) out += `<circle class="fn-dot" cx="${PAD + c * P + C / 2}" cy="${PAD + r * P + C / 2}" r="6" fill="${COLORS[me]}"/>`;
    }
    for (const w of s.walls) {
      const isLast = last?.type === 'wall' && last.o === w.o && last.r === w.r && last.c === w.c;
      out += wallRect(w.o, w.r, w.c, `fn-wall ${isLast ? 'last' : ''} ${isLast && pop ? 'pop' : ''}`, `style="--wc:${COLORS[w.seat]}"`);
    }
    if (preview && mine) {
      const bad = wallProblem(s, preview.o, preview.r, preview.c);
      out += wallRect(preview.o, preview.r, preview.c, `fn-preview ${bad ? 'bad' : ''}`, `style="--wc:${COLORS[me]}"`);
    }
    s.pawns.forEach((p, i) => {
      if (!p) return;
      const isLast = last?.type === 'move' && last.seat === i;
      out += `<g class="fn-pawn ${s.turn === i ? 'turn' : ''} ${isLast && pop ? 'pop' : ''}" transform="translate(${PAD + p.c * P + C / 2} ${PAD + p.r * P + C / 2})">
        <circle r="${C * 0.36}" fill="${COLORS[i]}"/><circle class="fn-shine" r="${C * 0.14}" cx="-4" cy="-4"/></g>`;
    });
    out += '</g>';
    svg.innerHTML = out;

    const dist = distances(s);
    el.querySelector('.fn-players').innerHTML = (table.seats || []).map((seat, i) => `
      <div class="fn-player ${s.phase !== 'over' && s.turn === i ? 'turn' : ''} ${s.resigned[i] ? 'out' : ''}" style="--pc:${COLORS[i]}">
        <span class="fn-chip"></span>
        <span class="fn-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${seat.online === false ? ' <i class="off">offline</i>' : ''}</span>
        <span class="fn-stat" title="walls left">▮${s.wallsLeft[i]}</span>
        <span class="fn-stat" title="steps to goal">${s.resigned[i] ? '–' : `${dist[i]}↦`}</span></div>`).join('');

    const name = (i) => `<b style="color:${COLORS[i]}">${esc(table.seats?.[i]?.name ?? COLOR_NAMES[i])}</b>`;
    const bar = el.querySelector('.fn-wallbar');
    bar.hidden = !(mine && preview);
    let msg;
    if (s.phase === 'over') {
      const r = s.result || {};
      if (r.reason === 'goal') msg = `Game over: ${name(r.winners[0])} reached the far side.`;
      else if (r.reason === 'resigned') msg = `Game over: everyone else resigned, ${name(r.winners[0])} wins.`;
      else msg = `Game over after ${s.turns} turns: ${r.winners.map(name).join(' and ')} ${r.winners.length > 1 ? 'were' : 'was'} closest to the goal.`;
    } else if (mine) {
      if (preview) {
        const bad = wallProblem(s, preview.o, preview.r, preview.c);
        msg = bad ? `<span class="fn-bad">${esc(bad)}.</span> Tap another groove or Rotate.` : 'Place this wall? Tap <b>Rotate</b> to turn it, or tap another groove.';
        el.querySelector('.fn-place').disabled = !!bad;
      } else {
        msg = `<b>Your turn</b>: tap a highlighted square to move${s.wallsLeft[me] ? `, or tap a groove to place a wall (${s.wallsLeft[me]} left)` : ' (no walls left)'}.`;
      }
    } else {
      let lastTxt = '';
      if (last?.type === 'wall') lastTxt = `${name(last.seat)} placed a wall. `;
      else if (last?.type === 'resign') lastTxt = `${name(last.seat)} resigned. `;
      msg = `${lastTxt}${name(s.turn)} ${table.seats?.[s.turn]?.bot ? 'is thinking…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    }
    el.querySelector('.fn-msg').innerHTML = msg;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
