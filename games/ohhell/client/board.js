// Oh Hell table UI: up to 7 players around the felt, the trick in the middle (each card labelled with who
// played it), the trump card, bid buttons (the dealer's barred bid is crossed out) and your hand below.
import { playable, hookedBid, allowedBids } from '../rules.js';
import { handHtml, plateHtml, backsHtml, esc } from '../../_lib/hand-ui.js';
import { cardHtml } from '../../_lib/cards-ui.js';
import { cardLabel, SUIT_SYMBOL } from '../../_lib/cards.js';

// Screen spots for each seat, you at the bottom, the others clockwise: left column, top row, right column.
function spots(n, me) {
  const base = me >= 0 ? me : 0;
  const m = n - 1;
  const side = m >= 6 ? 2 : 1;
  const top = Math.max(0, m - 2 * side);
  const out = Array(n);
  out[base] = 'bottom';
  for (let k = 1; k <= m; k++) {
    const i = (base + k) % n;
    out[i] = k <= side ? 'left' : k <= side + top ? 'top' : 'right';
  }
  return out;
}

export function mount(el, { act }) {
  el.innerHTML = `<div class="ct oh"><div class="ct-table"></div><div class="ct-msg"></div><div class="ct-hand"></div><div class="ct-controls"></div><div class="ct-scores"></div></div>`;
  let table = null, sending = false;

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    await act(a);
    sending = false; draw();
  }

  el.addEventListener('click', (e) => {
    if (!table || table.status !== 'playing') return;
    const s = table.view, me = table.yourSeat;
    if (s.turn !== me) return;
    const bid = e.target.closest('[data-bid]');
    if (bid && !bid.disabled) return send({ type: 'bid', n: Number(bid.dataset.bid) });
    const b = e.target.closest('[data-card]');
    if (b && s.phase === 'play' && playable(s, me).includes(b.dataset.card)) send({ type: 'play', card: b.dataset.card });
  });

  function update(t) { table = t; draw(); }

  function tableHtml(s) {
    const n = s.players, me = table.yourSeat;
    const sp = spots(n, me);
    const counts = s.hands.map((h) => (Array.isArray(h) ? h.length : h));
    const extra = (i) => `${i === s.dealer ? ' · dealer' : ''} · ${s.bids[i] === null ? 'no bid' : `bid ${s.bids[i]}`}${s.phase !== 'bid' || s.bids[i] !== null ? ` · won ${s.tricksWon[i]}` : ''}${s.resigned[i] ? ' · auto' : ''}`;
    const seatHtml = (i) => `<div class="tt-seat">${i === me ? '' : backsHtml(counts[i] ?? 0)}${plateHtml(table, i, extra(i))}</div>`;
    const at = (where) => {
      const list = [...Array(n).keys()].filter((i) => sp[i] === where);
      // Seats are numbered clockwise from you: the left column reads upwards, the right column downwards.
      const order = (i) => (i - (me >= 0 ? me : 0) + n) % n;
      list.sort((a, b) => order(a) - order(b));
      return (where === 'left' ? list.reverse() : list).map(seatHtml).join('');
    };
    const trick = s.trick.length ? s.trick : s.lastTrick?.cards ?? [];
    const winner = s.trick.length ? null : s.lastTrick?.winner;
    const name = (i) => esc(table.seats[i]?.name);
    const trickHtml = trick.map((p) => `<div class="oh-play ${p.seat === winner ? 'win' : ''}">${cardHtml(p.card)}<span>${name(p.seat)}</span></div>`).join('');
    const bidSum = s.bids.reduce((a, b) => a + (b ?? 0), 0);
    const info = s.phase === 'over' ? 'Game over'
      : `Round ${s.round} of ${s.rounds.length} · ${s.cards} card${s.cards > 1 ? 's' : ''}`
        + (s.phase === 'play' ? ` · bids ${bidSum} for ${s.cards} (${bidSum > s.cards ? 'over' : 'under'})` : '');
    return `<div class="tt felt oh-tt">
      <div class="tt-top">${at('top')}</div>
      <div class="tt-left oh-col">${at('left')}</div>
      <div class="tt-mid"><div class="oh-trump">${s.trumpCard ? `Trumps ${cardHtml(s.trumpCard)}` : 'No trumps'}</div>
        <div class="oh-trick ${s.trick.length ? '' : 'old'}">${trickHtml}</div><div class="tt-info">${info}</div></div>
      <div class="tt-right oh-col">${at('right')}</div>
      <div class="tt-bottom">${at('bottom')}</div>
    </div>`;
  }

  function lastText(s, name) {
    const l = s.last;
    if (!l) return '';
    if (l.type === 'bid') return `${name(l.seat)} bid ${l.n}.`;
    if (l.type === 'resign') return `${name(l.seat)} left.`;
    if (l.type === 'play') return `${name(l.seat)} played ${cardLabel(l.card)}${l.trickWinner !== undefined ? ` · ${name(l.trickWinner)} won the trick` : ''}.`;
    return '';
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat;
    const myTurn = table.status === 'playing' && s.turn === me;
    const name = (i) => esc(table.seats[i]?.name);
    el.querySelector('.ct-table').innerHTML = tableHtml(s);
    const mine = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    el.querySelector('.ct-hand').innerHTML = mine ? handHtml(mine, { playable: s.phase === 'bid' ? null : myTurn && s.phase === 'play' ? new Set(playable(s, me)) : new Set() }) : '';
    let msg;
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn && s.phase === 'bid') {
      const barred = hookedBid(s, me);
      msg = `<b>Your bid.</b> How many of the ${s.cards} trick${s.cards > 1 ? 's' : ''} will you take? Trumps: ${s.trump ? SUIT_SYMBOL[s.trump] : 'none'}.${barred !== null ? ` As dealer you can't bid ${barred}.` : ''}`;
    } else if (myTurn) {
      const need = s.bids[me] - s.tricksWon[me];
      msg = `<b>Your turn.</b> ${s.trick.length ? 'Follow suit if you can.' : 'Lead any card.'} ${need > 0 ? `You need ${need} more.` : need === 0 ? 'You have your bid: avoid more tricks.' : 'You are over your bid.'}`;
    } else msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : s.phase === 'bid' ? 'is bidding…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.ct-msg').innerHTML = `${msg} <span class="muted small">${lastText(s, name)}</span>`;
    let ctl = '';
    if (myTurn && s.phase === 'bid') {
      const ok = new Set(allowedBids(s, me));
      ctl = Array.from({ length: s.cards + 1 }, (_, k) => `<button class="btn ${ok.has(k) ? 'primary' : 'oh-barred'} oh-bid" data-bid="${k}" ${!ok.has(k) || sending ? 'disabled' : ''}>${k}</button>`).join('');
    }
    el.querySelector('.ct-controls').innerHTML = ctl;
    const lr = s.lastRound;
    const order = [...Array(s.players).keys()].sort((a, b) => s.scores[b] - s.scores[a] || a - b);
    el.querySelector('.ct-scores').innerHTML = `<div class="card"><table class="scoretable">
      <tr><th>Player</th><th>Bid</th><th>Won</th>${lr ? `<th>Last</th>` : ''}<th>Total</th></tr>
      ${order.map((i) => `<tr class="${i === me ? 'mine' : ''}"><td>${name(i)}${s.resigned[i] ? ' <i class="muted">(left)</i>' : ''}</td><td>${s.bids[i] ?? '–'}</td><td>${s.phase === 'over' ? '–' : s.tricksWon[i]}</td>${lr ? `<td>${lr.points[i] ? `+${lr.points[i]}` : `0 <span class="muted">(${lr.bids[i]}/${lr.tricks[i]})</span>`}</td>` : ''}<td>${s.scores[i]}</td></tr>`).join('')}
      </table>${lr ? `<p class="small muted">Round ${lr.round} (${lr.cards} card${lr.cards > 1 ? 's' : ''}) is scored: exact bids earn 10 + the bid.</p>` : ''}</div>`;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
