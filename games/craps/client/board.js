// Craps table UI: dice and puck on top, a simple betting layout, chip controls and the last roll's payouts.
import { betKey, betProblem, oddsRoom, staked, locked, POINTS, MIN_CHIP } from '../rules.js';
import { motionOK } from '/anim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SEAT_COLORS = ['#f2c94c', '#56ccf2', '#eb5757', '#bb6bd9', '#6fcf97', '#f2994a'];
const CHIPS = [5, 25, 100, 500];
const PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const die = (v, cls = '') => `<span class="cr-die ${cls}" aria-label="${v}">${[...Array(9).keys()].map((i) => `<i class="${PIPS[v].includes(i) ? 'on' : ''}"></i>`).join('')}</span>`;
const PLACE_PAY = { 4: '9:5', 10: '9:5', 5: '7:5', 9: '7:5', 6: '7:6', 8: '7:6' };
const OUTCOME = { win: 'won', lose: 'lost', push: 'push', moved: 'moved' };

export function mount(el, { act, toast }) {
  el.innerHTML = `<div class="cr">
    <div class="cr-top">
      <div class="cr-dice"></div>
      <div class="cr-puckbox"></div>
    </div>
    <div class="cr-history"></div>
    <div class="cr-msg"></div>
    <div class="cr-table"></div>
    <div class="cr-controls"></div>
    <div class="cr-players"></div>
    <div class="cr-last"></div>
  </div>`;
  let table = null, chip = 25, sending = false, shownRoll = null, rolling = null, tumble = null;

  async function send(a) {
    if (sending) return;
    sending = true;
    draw();
    const r = await act(a);
    sending = false;
    if (r && !r.ok && r.error) toast?.(r.error);
    draw();
  }

  el.addEventListener('click', (e) => {
    if (!table) return;
    const c = e.target.closest('[data-chip]');
    if (c) { chip = Number(c.dataset.chip); return draw(); }
    const s = table.view;
    const me = table.yourSeat;
    const myBetTurn = table.status === 'playing' && s.phase === 'bet' && s.turn === me;
    const b = e.target.closest('[data-bet]');
    if (b && myBetTurn) {
      const [kind, n] = b.dataset.bet.split(':');
      const bet = n === undefined ? { kind } : { kind, n: Number(n) };
      const why = betProblem(s, me, bet);
      if (why) return toast?.(why);
      const have = s.chips[me];
      let amount = Math.min(chip, have - (have % MIN_CHIP));
      if (kind === 'odds') {
        const room = oddsRoom(s, me, bet.n);
        amount = Math.min(amount, room - (room % MIN_CHIP));
        if (amount < MIN_CHIP) return toast?.('Your odds are at the limit');
      }
      if (amount < MIN_CHIP) return toast?.('Not enough chips');
      return send({ type: 'bet', bet, amount });
    }
    const a = e.target.closest('button[data-a]');
    if (a && table.status === 'playing') send({ type: a.dataset.a });
  });

  function showRoll(r) {
    const box = el.querySelector('.cr-dice');
    clearInterval(tumble);
    clearTimeout(rolling);
    let k = 0;
    tumble = setInterval(() => {
      k++;
      box.innerHTML = die(1 + Math.floor(Math.random() * 6), `tumble t${k % 2}`) + die(1 + Math.floor(Math.random() * 6), `tumble t${(k + 1) % 2}`);
    }, 90);
    rolling = setTimeout(() => { clearInterval(tumble); tumble = null; rolling = null; draw(); }, 850);
  }

  function update(t) {
    const prev = shownRoll;
    table = t;
    const r = t.view.lastRoll;
    if (r && r.roll !== prev) {
      shownRoll = r.roll;
      if (prev !== null && motionOK()) { showRoll(r); }
    } else if (!r) shownRoll = 0;
    draw();
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view;
    const me = table.yourSeat;
    const playing = table.status === 'playing' && s.phase !== 'over';
    const myBetTurn = playing && s.phase === 'bet' && s.turn === me;
    const iRoll = playing && s.phase === 'roll' && s.turn === me;
    const name = (i) => esc(table.seats[i]?.name);
    const lr = rolling ? null : s.lastRoll;
    const pointShown = rolling ? s.lastRoll?.pointBefore ?? null : s.point;

    // Dice, puck and history.
    if (!rolling) {
      el.querySelector('.cr-dice').innerHTML = lr
        ? `${die(lr.dice[0])}${die(lr.dice[1])}<div class="cr-total"><b>${lr.total}</b><span>${esc(lr.text)}</span></div>`
        : `${die(3, 'idle')}${die(4, 'idle')}<div class="cr-total"><span>No rolls yet</span></div>`;
    }
    el.querySelector('.cr-puckbox').innerHTML = `<span class="cr-puck ${pointShown ? 'on' : ''}">${pointShown ? `ON<b>${pointShown}</b>` : 'OFF'}</span>
      <span class="cr-roundinfo">Roll ${Math.min(s.rollsDone + 1, s.rolls)} of ${s.rolls}<br>Shooter: <b>${name(s.shooter)}</b></span>`;
    el.querySelector('.cr-history').innerHTML = (s.history ?? []).slice(rolling ? 1 : 0).map((h, i) =>
      `<span class="cr-hist ${h.total === 7 ? 'seven' : ''} ${h.sevenOut ? 'out' : ''} ${i ? '' : 'latest'}" title="${h.dice.join('+')}">${h.total}</span>`).join('');

    // Chips on the layout.
    const onSpot = new Map();
    const put = (key, seat, amount, tag = '') => {
      if (!onSpot.has(key)) onSpot.set(key, []);
      onSpot.get(key).push({ seat, amount, tag });
    };
    s.bets.forEach((bets, seat) => bets.forEach((b) => {
      if ((b.kind === 'come' || b.kind === 'dontcome') && b.n !== undefined) {
        put(`num:${b.n}`, seat, b.amount, b.kind === 'come' ? 'C' : 'DC');
        if (b.odds) put(`odds:${b.n}`, seat, b.odds);
      } else {
        put(betKey(b), seat, b.amount, b.kind === 'place' ? 'P' : '');
        if (b.kind === 'pass' && b.odds) put('odds:0', seat, b.odds);
      }
    }));
    const chipsHtml = (keys) => {
      const here = keys.flatMap((k) => onSpot.get(k) ?? []);
      const mine = here.filter((x) => x.seat === me);
      const others = here.filter((x) => x.seat !== me);
      return `${mine.length ? `<span class="cr-mine">${mine.map((m) => `<span class="cr-mychip" style="--sc:${SEAT_COLORS[me % 6]}">${m.tag ? `<small>${m.tag}</small>` : ''}${m.amount}</span>`).join('')}</span>` : ''}
        ${others.length ? `<span class="cr-dots">${others.map((o) => `<i style="background:${SEAT_COLORS[o.seat % 6]}" title="${name(o.seat)}: ${o.tag ? o.tag + ' ' : ''}${o.amount}"></i>`).join('')}</span>` : ''}`;
    };
    const open = (bet) => myBetTurn && !betProblem(s, me, bet) && (bet.kind !== 'odds' || oddsRoom(s, me, bet.n) >= MIN_CHIP);
    const spot = (bet, label, sub, cls = '', keys = [betKey(bet)]) =>
      `<button class="cr-spot ${cls} ${open(bet) ? 'open' : 'shut'}" data-bet="${betKey(bet)}" ${myBetTurn ? '' : 'tabindex="-1"'}>
        <span class="cr-lab">${label}</span>${sub ? `<span class="cr-sub">${sub}</span>` : ''}${chipsHtml(keys)}</button>`;

    const hit = lr?.total;
    let html = '<div class="cr-nums">';
    for (const n of POINTS) {
      const myCome = me >= 0 && s.bets[me]?.some((b) => b.kind === 'come' && b.n === n);
      html += `<div class="cr-num ${pointShown === n ? 'point' : ''} ${hit === n ? 'hit' : ''}">
        ${pointShown === n ? '<span class="cr-minipuck">ON</span>' : ''}
        ${spot({ kind: 'place', n }, String(n), `place ${PLACE_PAY[n]}`, 'cr-numspot', [`place:${n}`, `num:${n}`])}
        ${myCome || onSpot.has(`odds:${n}`) ? spot({ kind: 'odds', n }, 'odds', '', 'cr-oddsspot') : ''}
      </div>`;
    }
    html += '</div>';
    html += `<div class="cr-row cr-r2">${spot({ kind: 'come' }, 'Come', '1:1', 'cr-come')}${spot({ kind: 'dontcome' }, "Don't Come", 'bar 12', 'cr-dc')}</div>`;
    html += spot({ kind: 'field' }, 'Field', '3 · 4 · 9 · 10 · 11 pay 1:1 &nbsp; 2 · 12 pay 2:1', `cr-field ${hit && [2, 3, 4, 9, 10, 11, 12].includes(hit) ? 'hit' : ''}`);
    html += `<div class="cr-row cr-r4">${spot({ kind: 'dontpass' }, "Don't Pass", 'bar 12', 'cr-dp')}${spot({ kind: 'pass' }, 'Pass Line', '1:1', 'cr-pass')}${
      pointShown ? spot({ kind: 'odds', n: 0 }, 'Pass odds', `up to ${({ 4: 3, 10: 3, 5: 4, 9: 4, 6: 5, 8: 5 })[pointShown]}×`, 'cr-podds') : ''}</div>`;
    html += `<div class="cr-row cr-r5">${spot({ kind: 'any7' }, 'Any 7', '4:1 one roll', `cr-prop ${hit === 7 ? 'hit' : ''}`)}${spot({ kind: 'anycraps' }, 'Any Craps', '2 · 3 · 12 7:1', `cr-prop ${[2, 3, 12].includes(hit) ? 'hit' : ''}`)}</div>`;
    const tbl = el.querySelector('.cr-table');
    tbl.innerHTML = html;
    tbl.classList.toggle('live', myBetTurn);

    // Message.
    const mine = me >= 0 ? s.bets[me] ?? [] : [];
    const mineTotal = staked(mine);
    let msg;
    if (s.phase === 'over') msg = 'Game over: the final chip counts are below.';
    else if (myBetTurn) {
      msg = s.point === null
        ? '<b>Come-out roll.</b> Pass Line or Don\'t Pass are open; place bets are off this roll.'
        : `<b>Point is ${s.point}.</b> Back your Pass Line with odds, or bet Come, Don't Come, place numbers, Field or props.`;
      msg += ` Tap the layout to put down ${chip}, then press Done.`;
    } else if (iRoll) msg = '<b>You are the shooter.</b> Press Roll!';
    else if (s.phase === 'roll') msg = `Bets are down. ${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is rolling…' : 'to roll…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    else msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is placing bets…' : 'is betting…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.cr-msg').innerHTML = msg;

    // Controls.
    const removable = mine.some((b) => !locked(s, b) || b.odds);
    el.querySelector('.cr-controls').innerHTML = myBetTurn ? `
      <div class="cr-chipsel">${CHIPS.map((c) => `<button class="cr-chip c${c} ${c === chip ? 'on' : ''}" data-chip="${c}">${c}</button>`).join('')}</div>
      <div class="cr-btns"><button class="btn ghost" data-a="clear" ${removable && !sending ? '' : 'disabled'}>Clear</button>
      <button class="btn primary" data-a="done" ${sending ? 'disabled' : ''}>${mineTotal ? 'Done' : 'No bet, Done'}</button></div>`
      : iRoll ? `<div class="cr-btns cr-rollbtn"><button class="btn primary" data-a="roll" ${sending || rolling ? 'disabled' : ''}>🎲 Roll</button></div>` : '';

    // Players.
    el.querySelector('.cr-players').innerHTML = table.seats.map((seat, i) => {
      const st = staked(s.bets[i] ?? []);
      const status = s.resigned[i] ? 'left' : s.out[i] ? 'out of chips' : s.phase === 'over' ? '' : s.turn === i ? (s.phase === 'roll' ? 'rolling…' : 'betting…') : s.phase === 'bet' && s.done[i] ? 'done' : '';
      return `<div class="cr-player ${s.turn === i && s.phase !== 'over' ? 'turn' : ''}">
        <span class="cr-sc" style="background:${SEAT_COLORS[i % 6]}"></span>
        <span class="cr-pname">${s.shooter === i && s.phase !== 'over' ? '🎲 ' : ''}${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}</span>
        <span class="chips-badge">${s.chips[i]}</span>${st ? `<span class="cr-st">+${st} bet</span>` : ''}<span class="cr-st">${status}</span></div>`;
    }).join('');

    // Last roll's payouts.
    el.querySelector('.cr-last').innerHTML = rolling ? '<div class="card cr-lr"><h3>Rolling…</h3></div>' : lr ? `<div class="card cr-lr">
      <h3>Roll ${lr.roll}: ${lr.dice.join(' + ')} = ${lr.total} <span class="cr-what">${esc(lr.text)}</span></h3>
      ${lr.results.filter((r) => r.lines.length).map((r) => `<div class="cr-lrrow"><b>${name(r.seat)}</b>
        <span class="cr-lrbets">${r.lines.map((l) => `<span class="${l.outcome}">${esc(l.label)} ${l.amount} ${OUTCOME[l.outcome]}${l.net > 0 ? ` +${l.net}` : ''}</span>`).join(' ')}</span>
        <span class="cr-net ${r.net > 0 ? 'up' : r.net < 0 ? 'down' : ''}">${r.net > 0 ? '+' : ''}${r.net}</span></div>`).join('') || '<p class="muted">No bets were decided on that roll.</p>'}</div>` : '';
  }

  return { update, get busy() { return !!rolling; }, destroy() { clearInterval(tumble); clearTimeout(rolling); el.innerHTML = ''; } };
}
