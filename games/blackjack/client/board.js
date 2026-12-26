// Blackjack table UI: the dealer on top, one box per player below, and controls for your turn.
import { handTotal, legalActions, MIN_BET, BET_STEP } from '../rules.js';
import { cardsHtml } from '../../_lib/cards-ui.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const OUTCOME = { win: 'Win', lose: 'Lose', bust: 'Bust', push: 'Push', blackjack: 'Blackjack!', forfeit: 'Forfeit' };
const totalText = (cards) => { const { total, soft } = handTotal(cards); return total > 21 ? `${total} bust` : soft && total < 21 ? `soft ${total}` : String(total); };

export function mount(el, { act }) {
  el.innerHTML = `<div class="bj">
    <div class="bj-felt">
      <div class="bj-dealer"></div>
      <div class="bj-msg"></div>
      <div class="bj-seats"></div>
    </div>
    <div class="bj-controls"></div>
    <div class="bj-last"></div>
  </div>`;
  let table = null, bet = null, sending = false, lastBet = null;

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    const r = await act(a);
    sending = false;
    if (r.ok && a.type === 'bet') lastBet = a.amount;
    draw();
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]');
    if (!b || !table) return;
    const a = b.dataset.a;
    const chips = table.view.chips[table.yourSeat];
    if (a === 'add') bet = Math.min(chips - (chips % BET_STEP), (bet ?? 0) + Number(b.dataset.n));
    else if (a === 'clear') bet = 0;
    else if (a === 'max') bet = chips - (chips % BET_STEP);
    else if (a === 'bet') { if (bet >= MIN_BET) send({ type: 'bet', amount: bet }); return; }
    else return send({ type: a });
    draw();
  });

  function update(t) { table = t; draw(); }

  function draw() {
    if (!table?.view) return;
    const s = table.view;
    const me = table.yourSeat;
    const myTurn = table.status === 'playing' && s.turn === me;
    const name = (i) => esc(table.seats[i]?.name);

    const dealerVisible = !s.dealer.includes('??');
    el.querySelector('.bj-dealer').innerHTML = `<div class="bj-label">Dealer${s.dealer.length && dealerVisible ? ` · <b>${totalText(s.dealer)}</b>` : ''}</div>
      <div class="pc-row">${s.dealer.length ? cardsHtml(s.dealer) : '<span class="bj-empty">Waiting for bets</span>'}</div>
      <div class="bj-round">Round ${Math.min(s.round, s.rounds)} of ${s.rounds} · shoe ${s.shoeLeft} cards${s.reshuffled && s.phase === 'bet' ? ' · <b>new shoe</b>' : ''}</div>`;

    el.querySelector('.bj-seats').innerHTML = table.seats.map((seat, i) => {
      const hands = s.hands[i] ?? [];
      const turn = s.phase !== 'over' && s.turn === i;
      const status = s.resigned[i] ? 'left' : s.out[i] ? 'out of chips' : s.phase === 'bet' ? (s.bets[i] != null ? `bet ${s.bets[i]}` : turn ? 'betting…' : 'to bet') : '';
      return `<div class="bj-seat ${turn ? 'turn' : ''} ${i === me ? 'me' : ''} ${s.out[i] ? 'out' : ''}">
        <div class="bj-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${!seat.online ? ' <i class="off">offline</i>' : ''}</div>
        <div class="bj-chips"><span class="chips-badge">${s.chips[i]}</span> ${status ? `<span class="bj-st">${status}</span>` : ''}</div>
        ${hands.map((h, k) => `<div class="bj-hand ${turn && k === s.handIdx && !h.done ? 'active' : ''}">
          <div class="pc-row">${cardsHtml(h.cards)}</div>
          <div class="bj-hinfo"><b>${totalText(h.cards)}</b> · bet ${h.bet}${h.doubled ? ' (doubled)' : ''}</div></div>`).join('')}
      </div>`;
    }).join('');

    // Message line.
    let msg;
    if (s.phase === 'over') msg = 'Game over: the final chip counts are below.';
    else if (myTurn && s.phase === 'bet') msg = '<b>Your bet.</b> Tap chips to build it, then deal.';
    else if (myTurn) msg = `<b>Your turn${s.hands[me].length > 1 ? ` (hand ${s.handIdx + 1})` : ''}.</b> ${totalText(s.hands[me][s.handIdx].cards)} against the dealer's ${s.dealer[0][0] === 'A' ? 'ace' : s.dealer[0][0] === 'T' ? '10' : s.dealer[0][0]}.`;
    else msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : s.phase === 'bet' ? 'is betting…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.bj-msg').innerHTML = msg;

    // Controls.
    const ctl = el.querySelector('.bj-controls');
    if (!myTurn) ctl.innerHTML = '';
    else if (s.phase === 'bet') {
      const chips = s.chips[me];
      if (bet === null || bet > chips) bet = Math.min(lastBet ?? 50, chips - (chips % BET_STEP));
      ctl.innerHTML = `<div class="bj-bet"><span class="bj-amount">Bet <b>${bet}</b></span>
        ${[10, 25, 100, 500].map((n) => `<button class="bj-chip c${n}" data-a="add" data-n="${n}" ${bet + n > chips ? 'disabled' : ''}>+${n}</button>`).join('')}
        <button class="btn ghost small" data-a="clear">Clear</button><button class="btn ghost small" data-a="max">All in</button>
        <button class="btn primary" data-a="bet" ${bet < MIN_BET || sending ? 'disabled' : ''}>Deal</button></div>`;
    } else {
      const can = new Set(legalActions(s, me).map((a) => a.type));
      ctl.innerHTML = `<div class="bj-acts">${['hit', 'stand', 'double', 'split'].map((a) =>
        `<button class="btn ${a === 'hit' || a === 'stand' ? 'primary' : ''}" data-a="${a}" ${can.has(a) && !sending ? '' : 'disabled'}>${a[0].toUpperCase() + a.slice(1)}</button>`).join('')}</div>`;
    }

    // Last round's results.
    const lr = s.lastRound;
    el.querySelector('.bj-last').innerHTML = lr ? `<div class="card bj-lr"><h3>Round ${lr.round} results</h3>
      <div class="bj-lrrow"><span>Dealer</span> <span class="pc-row small">${cardsHtml(lr.dealer)}</span> <b>${lr.dealerTotal > 21 ? `${lr.dealerTotal} bust` : lr.dealerBJ ? 'blackjack' : lr.dealerTotal}</b></div>
      ${lr.results.filter((r) => r.hands.length).map((r) => r.hands.map((h, k) => `<div class="bj-lrrow"><span>${name(r.seat)}${r.hands.length > 1 ? ` #${k + 1}` : ''}</span>
        <span class="pc-row small">${cardsHtml(h.cards)}</span> <b class="o-${h.outcome}">${OUTCOME[h.outcome]}</b>
        <span class="bj-net ${h.net > 0 ? 'up' : h.net < 0 ? 'down' : ''}">${h.net > 0 ? '+' : ''}${h.net}</span></div>`).join('')).join('')}</div>` : '';
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
