// Roulette table UI: the wheel result strip, the betting layout and your chip controls.
import { colorOf, betKey, WHEEL, MIN_CHIP } from '../rules.js';
import { motionOK } from '/anim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SEAT_COLORS = ['#f2c94c', '#56ccf2', '#eb5757', '#bb6bd9', '#6fcf97', '#f2994a'];
const CHIPS = [5, 25, 100, 500];
const OUTSIDE = [['low', '1–18'], ['even', 'Even'], ['red', 'Red'], ['black', 'Black'], ['odd', 'Odd'], ['high', '19–36']];
const POCKET = 54; // px per pocket in the wheel strip

export function mount(el, { act }) {
  el.innerHTML = `<div class="rl">
    <div class="rl-top">
      <div class="rl-strip"><div class="rl-reel"></div><div class="rl-pointer"></div></div>
      <div class="rl-history"></div>
    </div>
    <div class="rl-msg"></div>
    <div class="rl-layout"></div>
    <div class="rl-controls"></div>
    <div class="rl-players"></div>
    <div class="rl-last"></div>
  </div>`;
  const reel = el.querySelector('.rl-reel');
  reel.innerHTML = [0, 1, 2, 3, 4].flatMap(() => WHEEL).map((n) => `<span class="rl-pocket ${colorOf(n)}">${n}</span>`).join('');
  let table = null, chip = 25, sending = false, shownSpin = null, spinning = null;

  async function send(a) {
    if (sending) return;
    sending = true;
    await act(a);
    sending = false;
    draw();
  }

  el.addEventListener('click', (e) => {
    if (!table) return;
    const c = e.target.closest('[data-chip]');
    if (c) { chip = Number(c.dataset.chip); return draw(); }
    const b = e.target.closest('[data-bet]');
    const myTurn = table.status === 'playing' && table.view.turn === table.yourSeat;
    if (b && myTurn) {
      const [kind, n] = b.dataset.bet.split(':');
      const have = table.view.chips[table.yourSeat];
      const amount = Math.min(chip, have - (have % MIN_CHIP));
      if (amount < MIN_CHIP) return;
      return send({ type: 'bet', bet: n === undefined ? { kind } : { kind, n: Number(n) }, amount });
    }
    const a = e.target.closest('button[data-a]');
    if (a && myTurn) send({ type: a.dataset.a });
  });

  // Spin the reel so the winning pocket stops under the pointer.
  function showSpin(spin, animate) {
    // The reel starts at the centre line, so this holds whatever the strip's width.
    const at = (copy) => -((copy * WHEEL.length + WHEEL.indexOf(spin.number)) * POCKET + POCKET / 2);
    reel.style.transition = 'none';
    if (animate) {
      reel.style.transform = `translateX(${at(0)}px)`;
      void reel.offsetWidth;
      reel.style.transition = 'transform 2.6s cubic-bezier(.12,.6,.2,1)';
      reel.style.transform = `translateX(${at(3)}px)`;
      // Keep the result back until the reel stops.
      clearTimeout(spinning);
      spinning = setTimeout(() => { spinning = null; draw(); }, 2700);
    } else reel.style.transform = `translateX(${at(3)}px)`;
  }

  function update(t) {
    const prevRound = shownSpin;
    table = t;
    const spin = t.view.lastSpin;
    if (spin && spin.round !== prevRound) { shownSpin = spin.round; showSpin(spin, prevRound !== null && motionOK()); }
    else if (!spin && shownSpin === null) { shownSpin = 0; showSpin({ number: 0 }, false); }
    draw();
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view;
    const me = table.yourSeat;
    const myTurn = table.status === 'playing' && s.turn === me;
    const name = (i) => esc(table.seats[i]?.name);

    // Chips on each spot: mine as a numbered chip, other players' as coloured dots.
    const onSpot = new Map();
    s.bets.forEach((bets, seat) => bets.forEach((b) => {
      const k = betKey(b);
      if (!onSpot.has(k)) onSpot.set(k, []);
      onSpot.get(k).push({ seat, amount: b.amount });
    }));
    const lastN = spinning ? null : s.lastSpin?.number;
    const spot = (key, label, cls, style) => {
      const here = onSpot.get(key) ?? [];
      const mine = here.find((x) => x.seat === me);
      const others = here.filter((x) => x.seat !== me);
      return `<button class="rl-spot ${cls}" data-bet="${key}" style="${style}" ${myTurn ? '' : 'tabindex="-1"'}>
        <span class="rl-lab">${label}</span>
        ${mine ? `<span class="rl-mychip" style="--sc:${SEAT_COLORS[me % 6]}">${mine.amount}</span>` : ''}
        ${others.length ? `<span class="rl-dots">${others.map((o) => `<i style="background:${SEAT_COLORS[o.seat % 6]}" title="${name(o.seat)}: ${o.amount}"></i>`).join('')}</span>` : ''}
      </button>`;
    };
    let grid = spot('straight:0', '0', `green ${lastN === 0 ? 'hit' : ''}`, 'grid-row: 1 / span 3; grid-column: 1');
    for (let n = 1; n <= 36; n++) {
      const row = 3 - ((n - 1) % 3);
      const col = Math.ceil(n / 3) + 1;
      grid += spot(`straight:${n}`, String(n), `${colorOf(n)} ${lastN === n ? 'hit' : ''}`, `grid-row: ${row}; grid-column: ${col}`);
    }
    for (let c = 1; c <= 3; c++) grid += spot(`column:${c}`, '2:1', 'out', `grid-row: ${4 - c}; grid-column: 14`);
    for (let d = 1; d <= 3; d++) grid += spot(`dozen:${d}`, `${d === 1 ? '1st' : d === 2 ? '2nd' : '3rd'} 12`, 'out', `grid-row: 4; grid-column: ${2 + (d - 1) * 4} / span 4`);
    OUTSIDE.forEach(([k, label], i) => {
      grid += spot(k, label, `out ${k === 'red' || k === 'black' ? k + 'd' : ''}`, `grid-row: 5; grid-column: ${2 + i * 2} / span 2`);
    });
    const layout = el.querySelector('.rl-layout');
    layout.innerHTML = grid;
    layout.classList.toggle('live', myTurn);

    el.querySelector('.rl-history').innerHTML = (s.history ?? []).slice(spinning ? 1 : 0).map((n, i) => `<span class="rl-hist ${colorOf(n)} ${i ? '' : 'latest'}">${n}</span>`).join('');

    const mineTotal = me >= 0 ? (s.bets[me] ?? []).reduce((a, b) => a + b.amount, 0) : 0;
    let msg;
    if (s.phase === 'over') msg = 'Game over: the final chip counts are below.';
    else if (myTurn) msg = `<b>Your bets</b>${mineTotal ? ` (${mineTotal} on the table)` : ''}: tap the layout to place a ${chip} chip, then press Done.`;
    else msg = `Spin ${s.round} of ${s.rounds}: ${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is placing bets…' : 'is betting…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.rl-msg').innerHTML = msg;

    el.querySelector('.rl-controls').innerHTML = myTurn ? `
      <div class="rl-chipsel">${CHIPS.map((c) => `<button class="rl-chip c${c} ${c === chip ? 'on' : ''}" data-chip="${c}">${c}</button>`).join('')}</div>
      <div class="rl-btns"><button class="btn ghost" data-a="clear" ${mineTotal ? '' : 'disabled'}>Clear my bets</button>
      <button class="btn primary" data-a="spin" ${sending ? 'disabled' : ''}>${mineTotal ? 'Done' : 'Sit out this spin'}</button></div>` : '';

    el.querySelector('.rl-players').innerHTML = table.seats.map((seat, i) => {
      const staked = (s.bets[i] ?? []).reduce((a, b) => a + b.amount, 0);
      const st = s.resigned[i] ? 'left' : s.out[i] ? 'out of chips' : s.phase === 'over' ? '' : s.turn === i ? 'betting…' : s.done[i] ? 'done' : 'waiting';
      return `<div class="rl-player ${s.turn === i && s.phase !== 'over' ? 'turn' : ''}">
        <span class="rl-sc" style="background:${SEAT_COLORS[i % 6]}"></span>
        <span class="rl-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}</span>
        <span class="chips-badge">${s.chips[i]}</span>${staked ? `<span class="rl-staked">+${staked} bet</span>` : ''}<span class="rl-st">${st}</span></div>`;
    }).join('');

    const ls = s.lastSpin;
    if (spinning) { el.querySelector('.rl-last').innerHTML = '<div class="card rl-lr"><h3>Spinning…</h3></div>'; return; }
    const label = (b) => (b.kind === 'straight' ? `${b.n}` : b.kind === 'dozen' ? `dozen ${b.n}` : b.kind === 'column' ? `column ${b.n}` : b.kind);
    el.querySelector('.rl-last').innerHTML = ls ? `<div class="card rl-lr"><h3>Spin ${ls.round}: <span class="rl-hist ${ls.color} latest">${ls.number}</span> ${ls.color === 'green' ? 'zero' : ls.color}</h3>
      ${ls.results.filter((r) => r.bets.length).map((r) => `<div class="rl-lrrow"><b>${name(r.seat)}</b>
        <span class="rl-lrbets">${r.bets.map((b) => `<span class="${b.win ? 'won' : 'lost'}">${label(b)} ${b.amount}</span>`).join(' ')}</span>
        <span class="rl-net ${r.net > 0 ? 'up' : r.net < 0 ? 'down' : ''}">${r.net > 0 ? '+' : ''}${r.net}</span></div>`).join('') || '<p class="muted">Nobody bet on that spin.</p>'}</div>` : '';
  }

  return { update, get busy() { return !!spinning; }, destroy() { clearTimeout(spinning); el.innerHTML = ''; } };
}
