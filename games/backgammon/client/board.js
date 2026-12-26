// Backgammon board UI. Tap a checker (or the bar), then tap where it goes.
// Your home board is always drawn bottom right.
import { legalActions, pipCount } from '../rules.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PW = 56, BAR = 48, M = 10, TRAY = 64, H = 560, PH = 220, R = 23, STEP = 44;
const BW = M + 12 * PW + BAR + M + TRAY + M;
const TRAY_X = M + 12 * PW + BAR + M;
const COLOR = ['ivory', 'onyx'];
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };

export function mount(el, { act }) {
  el.innerHTML = `<div class="bg">
    <div class="bg-players"></div>
    <div class="bg-status"></div>
    <div class="bg-wrap"><svg class="bg-board" viewBox="0 0 ${BW} ${H}" aria-label="Backgammon board"></svg></div>
  </div>`;
  const svg = el.querySelector('.bg-board');
  let table = null, sel = null, sending = false, key = null;

  svg.addEventListener('click', async (e) => {
    const hit = e.target.closest('[data-at]');
    if (!table || sending || table.status !== 'playing') return;
    const me = table.yourSeat;
    if (table.view.turn !== me) return;
    const acts = legalActions(table.view, me);
    const at = hit ? (hit.dataset.at === 'bar' || hit.dataset.at === 'off' ? hit.dataset.at : Number(hit.dataset.at)) : null;
    if (sel !== null && at !== null) {
      const move = acts.find((a) => a.from === sel && a.to === at);
      if (move) {
        sending = true; sel = null; draw();
        const r = await act(move);
        sending = false;
        if (!r.ok) draw();
        return;
      }
    }
    sel = at !== null && acts.some((a) => a.from === at) ? at : null;
    draw();
  });

  function update(t) {
    table = t;
    const k = `${t.view?.moves}:${t.view?.turn}`;
    if (k !== key) { key = k; sel = null; }
    // With only one checker able to move, select it straight away.
    if (t.status === 'playing' && t.view.turn === t.yourSeat && sel === null) {
      const froms = new Set(legalActions(t.view, t.yourSeat).map((a) => a.from));
      if (froms.size === 1) sel = [...froms][0];
    }
    draw();
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view;
    const me = table.yourSeat;
    const vs = me === 1 ? 1 : 0; // whose home is drawn bottom right
    const myTurn = table.status === 'playing' && s.turn === me;
    const acts = myTurn ? legalActions(s, me) : [];
    const sources = new Set(acts.map((a) => a.from));
    const targets = new Set(sel === null ? [] : acts.filter((a) => a.from === sel).map((a) => a.to));
    const shown = s.turnSteps?.length ? s.turnSteps : s.prevSteps ?? [];
    const lastFrom = new Set(shown.map((x) => x.from)), lastTo = new Set(shown.map((x) => x.to));

    // Point index -> screen column (0..11) and top/bottom, from the viewer's side.
    const pnum = (i) => (vs === 0 ? i + 1 : 24 - i);
    const geo = (i) => {
      const p = pnum(i);
      let col, top;
      if (p <= 6) { col = 12 - p; top = false; }
      else if (p <= 12) { col = 12 - p; top = false; }
      else if (p <= 18) { col = p - 13; top = true; }
      else { col = p - 13; top = true; }
      const x = M + col * PW + (col >= 6 ? BAR : 0);
      return { x, top, p };
    };

    // Motion keys (see /motion.js): a checker is 'bg:<where>:<seat>:<k>'; the one that just moved slides from its old spot.
    const L = s.last?.type === 'move' ? s.last : null;
    const seatOf = L ? L.seat : null;
    const ckKey = (where, seat, k) => `bg:${where}:${seat}:${k}`;
    const fromKey = (where, seat) => {
      if (where === 'bar') return ckKey('bar', seat, Math.min(s.bar[seat], 3));
      const v = s.pts[where], n = v && (v > 0 ? 0 : 1) === seat ? Math.abs(v) : 0;
      return ckKey(where, seat, Math.min(n, 4));
    };
    const mkFrom = new Map(); // key of a checker now -> key it slides from
    if (L) {
      if (L.to === 'off') mkFrom.set(ckKey('off', seatOf, s.off[seatOf] - 1), fromKey(L.from, seatOf));
      else {
        const v = Math.abs(s.pts[L.to]);
        mkFrom.set(ckKey(L.to, seatOf, Math.min(v, 5) - 1), fromKey(L.from, seatOf));
        if (L.hit) mkFrom.set(ckKey('bar', 1 - seatOf, Math.min(s.bar[1 - seatOf], 4) - 1), ckKey(L.to, 1 - seatOf, 0));
      }
    }
    const mk = (key) => ` data-mk="${key}"${mkFrom.has(key) ? ` data-mk-from="${mkFrom.get(key)}"` : ''}`;

    let out = `<rect class="bg-frame" x="0" y="0" width="${BW}" height="${H}" rx="14"/>
      <rect class="bg-felt" x="${M}" y="${M}" width="${6 * PW}" height="${H - 2 * M}"/>
      <rect class="bg-felt" x="${M + 6 * PW + BAR}" y="${M}" width="${6 * PW}" height="${H - 2 * M}"/>
      <rect class="bg-bar ${targets.has('bar') ? 'tgt' : ''}" x="${M + 6 * PW}" y="${M}" width="${BAR}" height="${H - 2 * M}"/>
      <rect class="bg-tray ${targets.has('off') ? 'tgt' : ''}" ${targets.has('off') ? 'data-at="off"' : ''} x="${TRAY_X}" y="${M}" width="${TRAY}" height="${H - 2 * M}" rx="6"/>`;
    for (let i = 0; i < 24; i++) {
      const { x, top, p } = geo(i);
      const tipY = top ? M + PH : H - M - PH;
      const baseY = top ? M : H - M;
      const cls = ['bg-pt', p % 2 ? 'a' : 'b', targets.has(i) ? 'tgt' : '', lastTo.has(i) || lastFrom.has(i) ? 'last' : ''].join(' ');
      out += `<g data-at="${i}"><rect class="bg-hit" x="${x}" y="${top ? M : H - M - PH - 20}" width="${PW}" height="${PH + 20}"/>
        <path class="${cls}" d="M${x + 2} ${baseY} L${x + PW / 2} ${tipY} L${x + PW - 2} ${baseY} Z"/>
        <text class="bg-num" x="${x + PW / 2}" y="${top ? M + 6 + PH + 22 : H - M - PH - 12}">${p}</text>`;
      const v = s.pts[i], n = Math.abs(v);
      if (n) {
        const seat = v > 0 ? 0 : 1;
        const shownN = Math.min(n, 5);
        for (let k = 0; k < shownN; k++) {
          const cy = top ? M + R + 2 + k * STEP : H - M - R - 2 - k * STEP;
          const isTop = k === shownN - 1;
          const c = ['bg-ck', COLOR[seat], isTop && sources.has(i) ? 'can' : '', isTop && sel === i ? 'sel' : ''].join(' ');
          out += `<circle class="${c}"${mk(ckKey(i, seat, k))} cx="${x + PW / 2}" cy="${cy}" r="${R}"/>`;
          if (isTop && n > 5) out += `<text class="bg-more ${COLOR[seat]}" x="${x + PW / 2}" y="${cy + 6}">${n}</text>`;
        }
      }
      if (targets.has(i)) {
        const k = Math.min(n && (v > 0 ? 0 : 1) === me ? n : 0, 4);
        const cy = top ? M + R + 2 + k * STEP : H - M - R - 2 - k * STEP;
        out += `<circle class="bg-ghost" cx="${x + PW / 2}" cy="${cy}" r="${R - 4}"/>`;
      }
      out += '</g>';
    }
    // Bar: my checkers on the bottom half, the opponent's on the top half.
    const barX = M + 6 * PW + BAR / 2;
    out += `<g data-at="bar">`;
    for (const seat of [0, 1]) {
      const n = s.bar[seat];
      const mineSide = seat === vs;
      for (let k = 0; k < Math.min(n, 4); k++) {
        const cy = mineSide ? H / 2 + 40 + k * STEP : H / 2 - 40 - k * STEP;
        const c = ['bg-ck', COLOR[seat], mineSide && sources.has('bar') && k === Math.min(n, 4) - 1 ? 'can' : '', mineSide && sel === 'bar' ? 'sel' : ''].join(' ');
        out += `<circle class="${c}"${mk(ckKey('bar', seat, k))} cx="${barX}" cy="${cy}" r="${R - 2}"/>`;
      }
      if (n > 4) out += `<text class="bg-more ${COLOR[seat]}" x="${barX}" y="${(mineSide ? H / 2 + 40 + 3 * STEP : H / 2 - 40 - 3 * STEP) + 6}">${n}</text>`;
    }
    out += '</g>';
    // Borne-off checkers in the tray: mine at the bottom.
    for (const seat of [0, 1]) {
      const mineSide = seat === vs;
      for (let k = 0; k < s.off[seat]; k++) {
        const y = mineSide ? H - M - 8 - k * 12 : M + 4 + k * 12;
        out += `<rect class="bg-offck ${COLOR[seat]}"${mk(ckKey('off', seat, k))} x="${TRAY_X + 8}" y="${y}" width="${TRAY - 16}" height="9" rx="3"/>`;
      }
    }
    if (targets.has('off')) out += `<text class="bg-offlabel" x="${TRAY_X + TRAY / 2}" y="${H / 2 + 5}">OFF</text>`;
    // Dice, in the right half of the board.
    if (s.phase === 'play' && s.rolled?.length) {
      const doubles = s.rolled[0] === s.rolled[1];
      const all = doubles ? [s.rolled[0], s.rolled[0], s.rolled[0], s.rolled[0]] : s.rolled.slice();
      const left = s.dice.slice();
      const used = all.map((d) => { const j = left.indexOf(d); if (j >= 0) { left.splice(j, 1); return false; } return true; });
      const cx0 = M + 6 * PW + BAR + 3 * PW - (all.length * 52) / 2 + 26;
      all.forEach((d, k) => {
        const cx = cx0 + k * 52, cy = H / 2;
        out += `<g class="bg-die ${COLOR[s.turn]} ${used[k] ? 'used' : ''}" data-mk="bgd:${s.turn}:${s.rolled.join('')}:${k}" data-in="roll"><rect x="${cx - 21}" y="${cy - 21}" width="42" height="42" rx="8"/>
          ${PIPS[d].map(([a, b]) => `<circle cx="${cx + a * 11}" cy="${cy + b * 11}" r="4.2"/>`).join('')}</g>`;
      });
    }
    svg.innerHTML = out;

    el.querySelector('.bg-players').innerHTML = table.seats.map((seat, i) => `
      <div class="bg-player ${s.phase !== 'over' && s.turn === i ? 'turn' : ''}">
        <span class="bg-chip ${COLOR[i]}"></span>
        <span class="bg-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${!seat.online ? ' <i class="off">offline</i>' : ''}</span>
        <span class="bg-count" title="pip count / borne off">${pipCount(s, i)} pips · ${s.off[i]} off</span></div>`).join('');

    const name = (i) => `<b>${esc(table.seats[i]?.name)}</b>`;
    const prev = s.prevTurn && s.prevTurn.seat !== me && s.prevSteps?.length && !(s.passes ?? []).length
      ? `${name(s.prevTurn.seat)} rolled ${s.prevTurn.rolled.join('–')}. ` : '';
    const passes = prev + (s.passes ?? []).map((x) => `${name(x.seat)} rolled ${x.rolled.join('–')} and couldn't move.`).join(' ');
    let msg;
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn) {
      const opening = s.moves === 0 && s.opening ? `Opening roll ${s.opening[0]} vs ${s.opening[1]}: you start. ` : '';
      msg = `${passes} ${opening}<b>Your move</b>: ${s.bar[me] ? 'bring your checker in from the bar.' : sel === null ? 'tap a checker.' : 'tap where it goes (or another checker).'}`;
    } else msg = `${passes} ${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : 'to move…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.bg-status').innerHTML = msg;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
