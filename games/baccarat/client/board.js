// Baccarat table UI: the bead road, the Player and Banker hands (revealed card by card), the betting areas and your chips.
import { handTotal, staked, LABELS, MIN_CHIP } from '../rules.js';
import { cardsHtml } from '../../_lib/cards-ui.js';
import { motionOK } from '/anim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SEAT_COLORS = ['#f2c94c', '#56ccf2', '#eb5757', '#bb6bd9', '#6fcf97', '#f2994a'];
const CHIPS = [5, 25, 100, 500];
const SPOTS = [
  ['ppair', 'Player Pair', '11:1'], ['tie', 'Tie', '8:1'], ['bpair', 'Banker Pair', '11:1'],
  ['player', 'Player', '1:1'], ['banker', 'Banker', '1:1 less 5%'],
];
const STEP_MS = 550;

export function mount(el, { act, toast }) {
  el.innerHTML = `<div class="bc">
    <div class="bc-roadwrap"><div class="bc-road"></div><div class="bc-tally"></div></div>
    <div class="bc-felt">
      <div class="bc-hands"></div>
      <div class="bc-msg"></div>
      <div class="bc-spots"></div>
    </div>
    <div class="bc-controls"></div>
    <div class="bc-players"></div>
    <div class="bc-last"></div>
  </div>`;
  let table = null, chip = 25, sending = false, shownRound = null, shown = null, timer = null;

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
    const myTurn = table.status === 'playing' && s.phase === 'bet' && s.turn === me;
    if (!myTurn) return;
    const b = e.target.closest('[data-bet]');
    if (b) {
      const have = s.chips[me];
      const amount = Math.min(chip, have - (have % MIN_CHIP));
      if (amount < MIN_CHIP) return toast?.('Not enough chips');
      return send({ type: 'bet', kind: b.dataset.bet, amount });
    }
    const a = e.target.closest('button[data-a]');
    if (a) send({ type: a.dataset.a });
  });

  // Deal the last coup card by card: Player, Banker, Player, Banker, then any third cards.
  function reveal(coup) {
    clearTimeout(timer);
    const order = [['player', 0], ['banker', 0], ['player', 1], ['banker', 1]];
    if (coup.player[2]) order.push(['player', 2]);
    if (coup.banker[2]) order.push(['banker', 2]);
    let k = 0;
    shown = { player: 0, banker: 0 };
    const step = () => {
      if (k >= order.length) { shown = null; timer = null; draw(); return; }
      const [side] = order[k++];
      shown[side]++;
      draw();
      timer = setTimeout(step, k === 4 && order.length > 4 ? STEP_MS * 1.6 : STEP_MS);
    };
    timer = setTimeout(step, 150);
  }

  function update(t) {
    const prev = shownRound;
    table = t;
    const c = t.view.lastCoup;
    if (c && c.round !== prev) {
      shownRound = c.round;
      if (prev !== null && motionOK()) reveal(c);
      else { clearTimeout(timer); timer = null; shown = null; }
    } else if (!c) shownRound = 0;
    draw();
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view;
    const me = table.yourSeat;
    const playing = table.status === 'playing' && s.phase !== 'over';
    const myTurn = playing && s.phase === 'bet' && s.turn === me;
    const name = (i) => esc(table.seats[i]?.name);
    const lc = s.lastCoup;
    const dealing = !!shown;

    // Road: one bead per coup, in columns of six; dots mark pairs.
    const roads = dealing ? s.roads.slice(0, -1) : s.roads;
    el.querySelector('.bc-road').innerHTML = roads.map((r, i) => `<span class="bc-bead ${r.w} ${i === roads.length - 1 ? 'latest' : ''}" title="Player ${r.p}, Banker ${r.b}">${r.w === 'B' ? r.b : r.p}${r.pp ? '<i class="pp"></i>' : ''}${r.bp ? '<i class="bp"></i>' : ''}</span>`).join('')
      || '<span class="bc-empty">The road fills in as coups are dealt.</span>';
    const tally = { P: 0, B: 0, T: 0 };
    for (const r of roads) tally[r.w]++;
    el.querySelector('.bc-tally').innerHTML = `<span class="bc-t P">Player ${tally.P}</span><span class="bc-t B">Banker ${tally.B}</span><span class="bc-t T">Tie ${tally.T}</span>
      <span class="bc-shoe">Round ${Math.min(s.round, s.rounds)} of ${s.rounds} · shoe ${s.shoeLeft}${s.reshuffled && s.phase === 'bet' ? ' · <b>new shoe</b>' : ''}</span>`;

    // Hands.
    const hand = (side) => {
      if (!lc) return `<div class="bc-hand ${side}"><div class="bc-hlab">${LABELS[side]}</div><div class="pc-row"><span class="bc-wait">waiting for bets</span></div></div>`;
      const cards = lc[side].slice(0, dealing ? shown[side] : 3);
      const done = !dealing;
      const won = done && lc.winner === side;
      return `<div class="bc-hand ${side} ${won ? 'won' : ''} ${done && lc.winner === 'tie' ? 'tied' : ''}">
        <div class="bc-hlab">${LABELS[side]} <b class="bc-tot">${cards.length ? handTotal(cards) : ''}</b>${won ? ' <span class="bc-win">wins</span>' : ''}</div>
        <div class="pc-row">${cardsHtml(cards)}</div></div>`;
    };
    el.querySelector('.bc-hands').innerHTML = `${hand('player')}<div class="bc-vs">${lc && !dealing ? (lc.winner === 'tie' ? '<b>Tie</b>' : lc.natural ? 'natural' : 'vs') : 'vs'}</div>${hand('banker')}`;

    // Betting areas with chips.
    el.querySelector('.bc-spots').innerHTML = SPOTS.map(([k, label, pay]) => {
      const others = s.bets.map((b, seat) => ({ seat, amount: b?.[k] ?? 0 })).filter((x) => x.amount && x.seat !== me);
      const mine = me >= 0 ? s.bets[me]?.[k] ?? 0 : 0;
      const hit = lc && !dealing && (k === lc.winner || (k === 'ppair' && lc.playerPair) || (k === 'bpair' && lc.bankerPair));
      return `<button class="bc-spot bc-${k} ${hit ? 'hit' : ''}" data-bet="${k}" ${myTurn ? '' : 'tabindex="-1"'}>
        <span class="bc-lab">${label}</span><span class="bc-pay">${pay}</span>
        ${mine ? `<span class="bc-mychip" style="--sc:${SEAT_COLORS[me % 6]}">${mine}</span>` : ''}
        ${others.length ? `<span class="bc-dots">${others.map((o) => `<i style="background:${SEAT_COLORS[o.seat % 6]}" title="${name(o.seat)}: ${o.amount}"></i>`).join('')}</span>` : ''}
      </button>`;
    }).join('');
    el.querySelector('.bc-spots').classList.toggle('live', myTurn);

    const mineTotal = me >= 0 ? staked(s.bets[me]) : 0;
    let msg;
    if (dealing) msg = 'Dealing…';
    else if (s.phase === 'over') msg = 'Game over: the final chip counts are below.';
    else if (myTurn) msg = `<b>Your bets</b>${mineTotal ? ` (${mineTotal} down)` : ''}: tap Player, Banker, Tie or a Pair to put down ${chip}, then press Done.`;
    else msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is placing bets…' : 'is betting…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.bc-msg').innerHTML = msg;

    el.querySelector('.bc-controls').innerHTML = myTurn ? `
      <div class="bc-chipsel">${CHIPS.map((c) => `<button class="bc-chip c${c} ${c === chip ? 'on' : ''}" data-chip="${c}">${c}</button>`).join('')}</div>
      <div class="bc-btns"><button class="btn ghost" data-a="clear" ${mineTotal && !sending ? '' : 'disabled'}>Clear</button>
      <button class="btn primary" data-a="deal" ${sending || dealing ? 'disabled' : ''}>${mineTotal ? 'Done' : 'Sit out, Done'}</button></div>` : '';

    el.querySelector('.bc-players').innerHTML = table.seats.map((seat, i) => {
      const st = staked(s.bets[i]);
      const status = s.resigned[i] ? 'left' : s.out[i] ? 'out of chips' : s.phase === 'over' ? '' : s.turn === i ? 'betting…' : s.done[i] ? 'done' : 'waiting';
      return `<div class="bc-player ${s.turn === i && s.phase !== 'over' ? 'turn' : ''}">
        <span class="bc-sc" style="background:${SEAT_COLORS[i % 6]}"></span>
        <span class="bc-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}</span>
        <span class="chips-badge">${s.chips[i]}</span>${st ? `<span class="bc-st">+${st} bet</span>` : ''}<span class="bc-st">${status}</span></div>`;
    }).join('');

    el.querySelector('.bc-last').innerHTML = dealing ? '' : lc ? `<div class="card bc-lr"><h3>Round ${lc.round}: ${lc.winner === 'tie' ? `Tie ${lc.playerTotal}–${lc.bankerTotal}` : `${LABELS[lc.winner]} wins ${Math.max(lc.playerTotal, lc.bankerTotal)}–${Math.min(lc.playerTotal, lc.bankerTotal)}`}${lc.natural ? ' (natural)' : ''}${lc.playerPair ? ' · Player pair' : ''}${lc.bankerPair ? ' · Banker pair' : ''}</h3>
      ${lc.results.filter((r) => r.lines.length).map((r) => `<div class="bc-lrrow"><b>${name(r.seat)}</b>
        <span class="bc-lrbets">${r.lines.map((l) => `<span class="${l.outcome}">${LABELS[l.kind]} ${l.amount}${l.outcome === 'push' ? ' returned' : ''}</span>`).join(' ')}</span>
        <span class="bc-net ${r.net > 0 ? 'up' : r.net < 0 ? 'down' : ''}">${r.net > 0 ? '+' : ''}${r.net}</span></div>`).join('') || '<p class="muted">Nobody bet on that coup.</p>'}</div>` : '';
  }

  return { update, get busy() { return !!shown; }, destroy() { clearTimeout(timer); el.innerHTML = ''; } };
}
