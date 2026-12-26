// Mancala board UI: your pits along the bottom, your store on the right.
import { ownPits, STORE, legalActions } from '../rules.js';
import { createPlayer, isNextMove, motionOK } from '/anim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = ['#e2b04a', '#7fb3c9'];

// Seeds drawn as dots at fixed pseudo-random spots, with the count always shown.
function seeds(n, big) {
  const shown = Math.min(n, big ? 30 : 15);
  let dots = '';
  for (let i = 0; i < shown; i++) {
    const a = i * 2.399963; // golden angle spiral
    const rad = 0.17 * Math.sqrt(i + 0.5) * (big ? 0.75 : 1);
    const x = 50 + Math.cos(a) * rad * 100;
    const y = 50 + Math.sin(a) * rad * (big ? 220 : 100);
    dots += `<i style="left:${x.toFixed(1)}%;top:${Math.min(92, Math.max(8, y)).toFixed(1)}%;--h:${(i * 47) % 360}"></i>`;
  }
  return `<span class="mc-seeds">${dots}</span><b class="mc-count">${n}</b>`;
}

export function mount(el, { act }) {
  el.innerHTML = `<div class="mc">
    <div class="mc-players"></div>
    <div class="mc-status"></div>
    <div class="mc-board"></div>
  </div>`;
  const board = el.querySelector('.mc-board');
  let table = null;
  let sending = false;

  board.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pit]');
    if (!b || sending || !table) return;
    const pit = Number(b.dataset.pit);
    const mine = table.status === 'playing' && table.view.turn === table.yourSeat;
    // A tap during an animation skips it, so your move is never held up.
    if (player.busy && mine) { player.stop(); draw(); }
    if (!mine || !legalActions(table.view, table.yourSeat).some((a) => a.pit === pit)) return;
    sending = true;
    board.querySelector(`[data-pit="${pit}"]`)?.classList.add('pressed');
    await act({ type: 'sow', pit });
    sending = false;
  });

  const player = createPlayer();

  function update(t) {
    const prev = table;
    table = t;
    if (prev && prev.view && t.view.moves === prev.view.moves) { if (!player.busy) draw(); return; }
    if (isNextMove(prev, t) && t.view.last.type === 'sow' && motionOK()) animate(prev.view, t.view.last);
    else { player.stop(); draw(); }
  }

  // Sow one pit at a time, then sweep captures and leftovers into the stores.
  function animate(before, last) {
    const pits = before.pits.slice();
    const n = last.sown.length;
    const per = Math.max(55, Math.min(160, Math.floor(850 / n))); // long sowings play faster
    player.play(async (wait) => {
      pits[last.pit] = 0;
      draw({ pits, hand: last.pit, last: null });
      await wait(per);
      for (const i of last.sown) {
        pits[i]++;
        draw({ pits, hot: i, last: null });
        await wait(per);
      }
      if (last.capture) {
        const { pit, from } = last.capture;
        draw({ pits, grab: [pit, from], last: null });
        await wait(260);
        pits[STORE[last.seat]] += pits[pit] + pits[from];
        pits[pit] = 0; pits[from] = 0;
        draw({ pits, hot: STORE[last.seat], last: null });
        await wait(260);
      }
      if (last.swept) {
        const grab = [...ownPits(0), ...ownPits(1)].filter((i) => pits[i] > 0);
        if (grab.length) {
          draw({ pits, grab, last: null });
          await wait(300);
          for (const seat of [0, 1]) for (const i of ownPits(seat)) { pits[STORE[seat]] += pits[i]; pits[i] = 0; }
          draw({ pits, hot: -1, last: null });
          await wait(300);
        }
      }
    }).then((done) => { if (done) draw(); });
  }

  // frame (optional, while animating): { pits, hot, hand, grab, last }
  function draw(frame = null) {
    const s = frame ? { ...table.view, pits: frame.pits, last: frame.last } : table.view;
    const me = table.yourSeat >= 0 ? table.yourSeat : 0;
    const other = 1 - me;
    const myTurn = table.status === 'playing' && s.turn === table.yourSeat;
    const can = new Set(myTurn ? legalActions(s, me).map((a) => a.pit) : []);
    const last = s.last?.type === 'sow' ? s.last : null;
    const got = new Set(last?.sown ?? []);

    const grab = new Set(frame?.grab ?? []);
    const pit = (i) => {
      const cls = ['mc-pit', frame?.hot === i ? 'hot' : '', frame?.hand === i ? 'hand' : '', grab.has(i) ? 'grab' : '', can.has(i) && !frame ? 'can' : '', last?.pit === i ? 'from' : '', got.has(i) ? 'got' : '', last?.end === i ? 'end' : '',
        last?.capture && (last.capture.from === i) ? 'captured' : ''].join(' ');
      return `<button type="button" class="${cls}" data-pit="${i}" ${can.has(i) ? '' : 'tabindex="-1"'} aria-label="Pit with ${s.pits[i]} seeds">${seeds(s.pits[i])}</button>`;
    };
    const store = (seat, side) => `<div class="mc-store ${side} ${last?.end === STORE[seat] ? 'end' : ''} ${frame?.hot === STORE[seat] || (frame?.hot === -1) ? 'hot' : ''}" style="--pc:${COLORS[seat]}">
      ${seeds(s.pits[STORE[seat]], true)}<span class="mc-label">${esc(table.seats[seat]?.name)}</span></div>`;

    board.innerHTML = `${store(other, 'left')}
      <div class="mc-row top">${ownPits(other).slice().reverse().map(pit).join('')}</div>
      <div class="mc-row bottom">${ownPits(me).map(pit).join('')}</div>
      ${store(me, 'right')}`;

    el.querySelector('.mc-players').innerHTML = table.seats.map((seat, i) => `
      <div class="mc-player ${s.phase !== 'over' && s.turn === i ? 'turn' : ''}" style="--pc:${COLORS[i]}">
        <span class="mc-dot"></span><span class="mc-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === table.yourSeat ? ' <i>(you)</i>' : ''}${!seat.online ? ' <i class="off">offline</i>' : ''}</span>
        <b>${s.pits[STORE[i]]}</b>
      </div>`).join('');

    const name = (i) => `<b style="color:${COLORS[i]}">${esc(table.seats[i]?.name)}</b>`;
    let msg = '';
    if (last) {
      const who = last.seat === table.yourSeat ? 'You' : name(last.seat);
      if (last.capture) msg += `${who} captured ${last.capture.seeds} seeds. `;
      if (last.extra && s.phase !== 'over') msg += `${who} landed in the store: extra turn! `;
      if (last.swept && s.phase === 'over') msg += `Leftover seeds went to their owners (${last.swept[0]} and ${last.swept[1]}). `;
    }
    if (s.phase === 'over') msg += 'Game over.';
    else if (myTurn) msg += '<b>Your turn:</b> tap one of your pits.';
    else msg += `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : 'to move…'}${table.yourSeat < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.mc-status').innerHTML = msg;
  }

  return { update, get busy() { return player.busy; }, destroy() { player.stop(); el.innerHTML = ''; } };
}
