// Star Hop board UI. Tap one of your marbles, then a highlighted hole; the server finds the step or hop chain.
// The board is turned so that your own start point is at the bottom.
import { CELLS, POINT_CELLS, TIPS, destinations, legalMoves, inTarget, distanceLeft, MARBLES } from '../rules.js';

export const COLORS = ['#d6453d', '#2f6fd6', '#2f9e5b', '#e3a922', '#8a4fc0', '#17a2b8'];
const COLOR_NAMES = ['Red', 'Blue', 'Green', 'Amber', 'Violet', 'Teal'];
const D = 40; // distance between neighbouring holes
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function mount(el, { act }) {
  el.innerHTML = `<div class="sh">
    <div class="sh-players"></div>
    <div class="sh-status"><span class="sh-msg"></span><button class="btn ghost small sh-cancel" type="button" hidden>Cancel</button></div>
    <div class="sh-wrap"><svg class="sh-board" aria-label="Star Hop board"></svg></div>
  </div>`;
  const svg = el.querySelector('.sh-board');
  let table = null, sel = null, sending = false, key = null;

  el.querySelector('.sh-cancel').addEventListener('click', () => { sel = null; draw(); });

  svg.addEventListener('click', async (e) => {
    const hit = e.target.closest('[data-i]');
    if (!table || sending || !hit) return;
    const s = table.view, me = table.yourSeat;
    if (table.status !== 'playing' || s.phase !== 'play' || s.turn !== me) return;
    const i = Number(hit.dataset.i);
    if (sel !== null && i !== sel && destinations(s, sel).has(i)) {
      const action = { type: 'move', from: sel, to: i };
      sending = true; sel = null; draw();
      await act(action);
      sending = false;
      draw();
      return;
    }
    sel = s.board[i] === me && destinations(s, i).size && sel !== i ? i : null;
    draw();
  });

  function update(t) {
    table = t;
    const k = `${t.view?.moves}:${t.view?.turn}`;
    if (k !== key) { key = k; sel = null; }
    draw();
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view;
    const me = table.yourSeat;
    const myTurn = table.status === 'playing' && s.phase === 'play' && s.turn === me;
    // Turn the board so the viewer's start point is at the bottom.
    const homePt = me >= 0 && me < s.players ? s.home[me] : 0;
    const th = (-homePt * Math.PI) / 3, cos = Math.cos(th), sin = Math.sin(th);
    const P = CELLS.map((c) => ({ x: (c.x * cos - c.y * sin) * D, y: (c.x * sin + c.y * cos) * D }));
    const W = 6.7 * D, H = 7.6 * D;
    svg.setAttribute('viewBox', `${-W} ${-H} ${2 * W} ${2 * H}`);

    const movable = new Set(myTurn ? legalMoves(s, me).map((m) => m.from) : []);
    const dests = myTurn && sel !== null ? destinations(s, sel) : new Map();
    const homeOf = {}, targetOf = {};
    s.home.forEach((k, seat) => { if (!s.resigned[seat]) homeOf[k] = seat; });
    s.target.forEach((k, seat) => { if (!s.resigned[seat]) targetOf[k] = seat; });

    // Star background: two big triangles through the tips.
    const tip = (k, grow) => { const p = P[TIPS[k]], len = Math.hypot(p.x, p.y); return `${p.x * (1 + grow / len)},${p.y * (1 + grow / len)}`; };
    let out = `<polygon class="sh-star" points="${[0, 2, 4].map((k) => tip(k, D * 1.15)).join(' ')}"/>
      <polygon class="sh-star" points="${[1, 3, 5].map((k) => tip(k, D * 1.15)).join(' ')}"/>`;
    // Each point is tinted with the colour of the player who starts there, and outlined in the colour of the player heading there.
    for (let k = 0; k < 6; k++) {
      const list = POINT_CELLS[k];
      const cx = list.reduce((a, i) => a + P[i].x, 0) / list.length, cy = list.reduce((a, i) => a + P[i].y, 0) / list.length;
      // The three corners: the tip and the two holes furthest from it.
      const t = P[TIPS[k]];
      const far = list.map((i) => P[i]).sort((a, b) => Math.hypot(b.x - t.x, b.y - t.y) - Math.hypot(a.x - t.x, a.y - t.y)).slice(0, 2);
      const pts = [t, ...far].map((p) => { const dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy); return `${p.x + (dx / l) * D * 0.75},${p.y + (dy / l) * D * 0.75}`; }).join(' ');
      if (homeOf[k] !== undefined) out += `<polygon class="sh-pt" points="${pts}" fill="${COLORS[homeOf[k]]}"/>`;
      if (targetOf[k] !== undefined) out += `<polygon class="sh-goal${targetOf[k] === me ? ' mine' : ''}" points="${pts}" stroke="${COLORS[targetOf[k]]}"/>`;
    }
    // Last move: the route it took.
    const last = s.last?.type === 'move' ? s.last : null;
    if (last) {
      out += `<polyline class="sh-trail" points="${last.path.map((i) => `${P[i].x},${P[i].y}`).join(' ')}" stroke="${COLORS[last.seat]}"/>`;
      out += `<circle class="sh-from" cx="${P[last.from].x}" cy="${P[last.from].y}" r="${D * 0.42}" stroke="${COLORS[last.seat]}"/>`;
    }
    // Holes and marbles.
    CELLS.forEach((c, i) => {
      const { x, y } = P[i];
      const v = s.board[i];
      const dest = dests.has(i);
      out += `<g data-i="${i}" class="sh-hole${dest ? ' dest' : ''}${movable.has(i) ? ' can' : ''}">
        <circle class="sh-hit" cx="${x}" cy="${y}" r="${D * 0.5}"/>
        <circle class="sh-pit" cx="${x}" cy="${y}" r="${D * 0.3}"/>`;
      if (v >= 0) {
        const cls = ['sh-marble', movable.has(i) ? 'can' : '', sel === i ? 'sel' : '', last && last.to === i ? 'lastmoved' : ''].join(' ');
        // Motion key (see /motion.js): the marble that just moved slides from its old hole.
        const from = last && last.to === i ? ` data-mk-from="sh:${last.from}:${v}"` : '';
        out += `<g data-mk="sh:${i}:${v}"${from}><circle class="${cls}" cx="${x}" cy="${y}" r="${D * 0.4}" fill="${COLORS[v]}"/>
          <circle class="sh-shine" cx="${x - D * 0.12}" cy="${y - D * 0.13}" r="${D * 0.12}"/></g>`;
      }
      if (dest) out += `<circle class="sh-dot" cx="${x}" cy="${y}" r="${D * 0.2}" fill="${COLORS[me]}"/>`;
      out += '</g>';
    });
    // Preview of where the selected marble could go: faint routes are too busy, so just the holes are marked.
    svg.innerHTML = out;

    el.querySelector('.sh-cancel').hidden = sel === null;
    el.querySelector('.sh-players').innerHTML = table.seats.slice(0, s.players).map((seat, i) => {
      const turn = s.phase !== 'over' && s.turn === i;
      return `<div class="sh-player${turn ? ' turn' : ''}${s.resigned[i] ? ' resigned' : ''}" style="--pc:${COLORS[i]}">
        <span class="sh-chip" title="${COLOR_NAMES[i]}"></span>
        <span class="sh-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${seat.online === false && !seat.bot ? ' <i class="off">offline</i>' : ''}</span>
        <span class="sh-score" title="marbles in the target point · steps still to go">${s.resigned[i] ? 'resigned' : `${inTarget(s, i)}/${MARBLES} <small>· ${distanceLeft(s, i)} to go</small>`}</span>
      </div>`;
    }).join('');

    const name = (i) => `<b style="color:${COLORS[i]}">${esc(table.seats[i]?.name)}</b>`;
    let msg = '';
    if (last && last.seat !== me) {
      const hops = last.hop ? last.path.length - 1 : 0;
      msg += `${name(last.seat)} ${hops ? `hopped ${hops === 1 ? 'once' : `${hops} times`}` : 'stepped'}. `;
    } else if (s.last?.type === 'resign') msg += `${name(s.last.seat)} resigned. `;
    if (s.passes?.length) msg += s.passes.map((i) => `${name(i)} had no move.`).join(' ') + ' ';
    const round = Math.min(s.maxRounds, Math.floor(s.turns / s.players) + 1);
    if (s.phase === 'over') msg += 'Game over.';
    else if (myTurn) msg += `<b>Your move</b> (round ${round} of ${s.maxRounds}): ${sel === null ? 'tap one of your marbles.' : dests.size ? 'tap a highlighted hole, or another marble.' : 'that marble cannot move.'}`;
    else msg += `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : 'to move…'} <span class="muted">Round ${round} of ${s.maxRounds}.</span>${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.sh-msg').innerHTML = msg;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
