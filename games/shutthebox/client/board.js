// Shut the Box board: the current player's row of tiles, the dice, and the score sheet.
import { sum, combos, oneDieAllowed, boxSum } from '../rules.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const die = (v) => `<span class="sb-die" aria-label="${v}">${[...Array(9).keys()].map((i) => `<i class="${PIPS[v].includes(i) ? 'on' : ''}"></i>`).join('')}</span>`;

export function mount(el, { act }) {
  el.innerHTML = `<div class="sb">
    <div class="sb-status"></div>
    <div class="sb-box">
      <div class="sb-tiles"></div>
      <div class="sb-tray"><div class="sb-dice"></div><div class="sb-sum"></div></div>
    </div>
    <div class="sb-btns"></div>
    <div class="sb-sheet"></div>
    <ul class="sb-log"></ul>
  </div>`;
  let table = null, sel = new Set(), key = null, sending = false;

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    await act(a);
    sending = false; sel = new Set(); draw();
  }

  el.addEventListener('click', (e) => {
    if (!table || sending) return;
    const s = table.view;
    const myTurn = table.status === 'playing' && s.turn === table.yourSeat;
    if (!myTurn) return;
    const t = e.target.closest('[data-tile]');
    if (t && s.phase === 'shut') {
      const n = Number(t.dataset.tile);
      sel.has(n) ? sel.delete(n) : sel.add(n);
      return draw();
    }
    const b = e.target.closest('button[data-a]');
    if (!b) return;
    if (b.dataset.a === 'roll2') send({ type: 'roll', dice: 2 });
    else if (b.dataset.a === 'roll1') send({ type: 'roll', dice: 1 });
    else if (b.dataset.a === 'shut') send({ type: 'shut', tiles: [...sel].sort((x, y) => x - y) });
    else if (b.dataset.a === 'clear') { sel = new Set(); draw(); }
  });

  function update(t) {
    table = t;
    const k = `${t.view?.moves}`;
    if (k !== key) { key = k; sel = new Set(); }
    draw();
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat;
    const myTurn = table.status === 'playing' && s.turn === me && s.phase !== 'over';
    const name = (i) => `<b>${esc(table.seats[i]?.name)}</b>`;
    const roll = sum(s.dice);
    const options = s.phase === 'shut' ? combos(s.open, roll) : [];
    // Tiles that appear in some set matching the roll (a hint for what can be shut).
    const usable = new Set(options.flat());

    const open = new Set(s.open);
    el.querySelector('.sb-tiles').innerHTML = Array.from({ length: s.max }, (_, i) => i + 1).map((n) => {
      const isOpen = open.has(n);
      const can = myTurn && s.phase === 'shut' && isOpen && !sending;
      const cls = ['sb-tile', isOpen ? 'up' : 'down', sel.has(n) ? 'sel' : '', can && usable.has(n) ? 'hint' : '', can ? 'tap' : ''].join(' ');
      return `<span class="${cls}" ${can ? `data-tile="${n}" role="button"` : ''}>${n}</span>`;
    }).join('');
    el.querySelector('.sb-tiles').style.setProperty('--n', s.max);

    el.querySelector('.sb-dice').innerHTML = s.dice.map(die).join('');
    const selSum = sum([...sel]);
    el.querySelector('.sb-sum').innerHTML = s.dice.length
      ? `Roll <b>${roll}</b>${myTurn && s.phase === 'shut' ? ` &middot; chosen <b class="${selSum === roll ? 'good' : selSum > roll ? 'bad' : ''}">${selSum}</b>` : ''}`
      : s.phase === 'over' ? '' : `Open: <b>${sum(s.open)}</b>`;

    let btns = '';
    if (myTurn && !sending) {
      if (s.phase === 'roll') {
        btns = `<button class="btn primary" data-a="roll2">Roll two dice</button>
          ${oneDieAllowed(s.open) ? '<button class="btn" data-a="roll1">Roll one die</button>' : ''}`;
      } else {
        btns = `<button class="btn ghost" data-a="clear" ${sel.size ? '' : 'disabled'}>Clear</button>
          <button class="btn primary" data-a="shut" ${selSum === roll ? '' : 'disabled'}>Shut ${sel.size ? [...sel].sort((a, b) => a - b).join(' + ') : 'tiles'}</button>`;
      }
    }
    el.querySelector('.sb-btns').innerHTML = btns;

    let msg;
    const rd = s.rounds > 1 ? `Round ${s.round} of ${s.rounds}. ` : '';
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn) {
      msg = s.phase === 'roll'
        ? `${rd}<b>Your turn:</b> roll${oneDieAllowed(s.open) ? ' one or two dice' : ' the dice'}.`
        : `${rd}<b>Your turn:</b> tap open tiles adding up to ${roll}, then press Shut.`;
    } else msg = `${rd}${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is playing…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.sb-status').innerHTML = msg;

    // Score sheet: one row per player, one column per round played so far.
    const cols = s.scores.length;
    el.querySelector('.sb-sheet').innerHTML = `<table><thead><tr><th>Player</th>${s.rounds > 1 ? s.scores.map((_, r) => `<th>R${r + 1}</th>`).join('') : ''}<th>Total</th></tr></thead><tbody>
      ${table.seats.map((seat, i) => `<tr class="${s.phase !== 'over' && s.turn === i ? 'turn' : ''} ${s.resigned[i] ? 'gone' : ''}">
        <td class="sb-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${!seat.online ? ' <i class="off">offline</i>' : ''}${s.resigned[i] ? ' <i>left</i>' : ''}</td>
        ${s.rounds > 1 ? s.scores.map((row, r) => `<td>${row[i] === null ? (r === cols - 1 && s.turn === i ? '…' : '') : row[i] === 0 ? '<b class="good">0</b>' : row[i]}</td>`).join('') : ''}
        <td><b>${s.rounds > 1 ? s.totals[i] : s.scores[0][i] ?? (s.turn === i ? '…' : '')}</b></td></tr>`).join('')}
      </tbody></table>`;

    const line = (e) => {
      if (e.type === 'stuck') return `${name(e.seat)} rolled ${e.dice.join(' + ')} = ${sum(e.dice)} and was stuck with ${e.open.join(', ')} open: <b>${e.score}</b>.`;
      if (e.type === 'shutBox') return `${name(e.seat)} <b>shut the box!</b>${s.players > 1 ? ' Round over.' : ''}`;
      if (e.type === 'resign') return `${name(e.seat)} left the game.`;
      return '';
    };
    const lastShut = s.last?.type === 'shut' && !s.last.shutBox ? `<li class="latest">${name(s.last.seat)} rolled ${s.last.dice.join(' + ')} and shut ${s.last.tiles.join(' + ')}.</li>` : '';
    el.querySelector('.sb-log').innerHTML = lastShut + (s.log ?? []).map((e, i) => `<li class="${i || lastShut ? '' : 'latest'}">${line(e)}</li>`).join('')
      + `<li class="sb-full">A full box is ${boxSum(s.max)}.</li>`;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
