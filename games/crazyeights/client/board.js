// Crazy Eights UI: opponents round the table, the stock and discard pile in the middle, your hand below.
import { playable, canPlay, top, suitName, handPoints } from '../rules.js';
import { handHtml, seatSpots, plateHtml, backsHtml, esc } from '../../_lib/hand-ui.js';
import { cardHtml } from '../../_lib/cards-ui.js';
import { SUIT_SYMBOL } from '../../_lib/cards.js';

export function mount(el, { act }) {
  el.innerHTML = `<div class="ct ce"><div class="ct-table"></div><div class="ct-msg"></div><div class="ct-hand"></div><div class="ct-controls"></div><div class="ct-scores"></div></div>`;
  let table = null, sending = false, eight = null;

  async function send(a) {
    if (sending) return;
    sending = true; eight = null; draw();
    await act(a);
    sending = false; draw();
  }

  el.addEventListener('click', (e) => {
    if (!table || table.status !== 'playing') return;
    const s = table.view, me = table.yourSeat;
    if (s.turn !== me) return;
    const suit = e.target.closest('[data-suit]');
    if (suit && eight) return send({ type: 'play', card: eight, suit: suit.dataset.suit });
    if (e.target.closest('[data-a="draw"]')) return send({ type: 'draw' });
    if (e.target.closest('[data-a="pass"]')) return send({ type: 'pass' });
    if (e.target.closest('[data-a="cancel"]')) { eight = null; return draw(); }
    const b = e.target.closest('[data-card]');
    if (!b || !playable(s, me).includes(b.dataset.card)) return;
    const c = b.dataset.card;
    if (c[0] === '8') { eight = c; return draw(); }
    send({ type: 'play', card: c });
  });

  function update(t) { table = t; if (t.view.turn !== t.yourSeat) eight = null; draw(); }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat, n = s.players;
    const myTurn = table.status === 'playing' && s.turn === me;
    const name = (i) => esc(table.seats[i]?.name);
    const spots = seatSpots(n, me);
    const count = (i) => (Array.isArray(s.hands[i]) ? s.hands[i].length : s.hands[i]);
    const seatHtml = (i) => `<div class="tt-seat">${i === me ? '' : s.phase === 'over' ? `<div class="pc-row ce-reveal">${s.hands[i].map((c) => cardHtml(c)).join('')}</div>` : backsHtml(count(i))}
      ${plateHtml(table, i, ` · ${count(i)} card${count(i) === 1 ? '' : 's'}${s.target ? ` · ${s.scores[i]} pts` : ''}${s.resigned[i] ? ' · left' : ''}`)}</div>`;
    const at = (w) => [...Array(n).keys()].filter((i) => spots[i] === w).map(seatHtml).join('');
    const canDraw = myTurn && !s.drawn && (s.stockLeft > 0 || s.discard.length > 1);
    const t = top(s);
    el.querySelector('.ct-table').innerHTML = `<div class="tt felt">
      <div class="tt-top">${at('top')}</div><div class="tt-left">${at('left')}</div><div class="tt-right">${at('right')}</div>
      <div class="tt-mid ce-mid">
        <button class="ce-stock" data-a="draw" ${canDraw ? '' : 'disabled'} title="Draw a card">${s.stockLeft ? cardHtml(null) : '<span class="ce-empty">empty</span>'}<span>${s.stockLeft}</span></button>
        <div class="ce-pile">${cardHtml(t)}${t[1] !== s.suit ? `<span class="ce-suit ${s.suit === 'h' || s.suit === 'd' ? 'red' : ''}" title="Suit called">${SUIT_SYMBOL[s.suit]}</span>` : ''}</div>
        <div class="tt-info">${s.phase === 'over' ? 'Game over' : `Hand ${s.hand} · ${SUIT_SYMBOL[s.suit]} ${suitName(s.suit)}s to play`}</div>
      </div>
      <div class="tt-bottom">${at('bottom')}</div></div>`;
    const mine = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    el.querySelector('.ct-hand').innerHTML = mine ? handHtml(mine, { playable: myTurn ? new Set(playable(s, me)) : new Set(), selected: eight ? new Set([eight]) : null }) : '';
    let msg;
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn && eight) msg = '<b>Name the suit</b> for your 8:';
    else if (myTurn) {
      const any = playable(s, me).length;
      msg = `<b>Your turn.</b> ${any ? `Play a ${suitName(s.suit)}, a ${t[0] === 'T' ? '10' : t[0]} or an 8${s.drawn ? ', or pass' : ', or draw'}.` : s.drawn ? 'Nothing to play: pass.' : 'Nothing to play: draw a card.'}`;
    } else msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    if (s.last && s.last.seat !== me && s.last.type === 'play' && s.last.card[0] === '8' && s.phase !== 'over') msg = `${name(s.last.seat)} played an 8 and called ${suitName(s.last.suit)}s. ` + msg;
    el.querySelector('.ct-msg').innerHTML = msg;
    let ctl = '';
    if (myTurn && eight) ctl = ['s', 'h', 'd', 'c'].map((x) => `<button class="btn ce-suitbtn ${x === 'h' || x === 'd' ? 'red' : ''}" data-suit="${x}">${SUIT_SYMBOL[x]} ${suitName(x)}s</button>`).join('') + '<button class="btn ghost" data-a="cancel">Cancel</button>';
    else if (myTurn) ctl = `<button class="btn" data-a="draw" ${canDraw && !sending ? '' : 'disabled'}>Draw</button><button class="btn ghost" data-a="pass" ${!canDraw && !sending ? '' : 'disabled'}>Pass</button>`;
    el.querySelector('.ct-controls').innerHTML = ctl;
    const lh = s.lastHand;
    el.querySelector('.ct-scores').innerHTML = lh && s.target ? `<div class="card"><p>Hand ${lh.hand}: <b>${name(lh.winner)}</b> ${lh.how === 'blocked' ? 'had the lowest hand (blocked)' : 'went out'} and scored ${lh.won}.</p>
      <table class="scoretable"><tr><th>First to ${s.target}</th>${table.seats.map((_, i) => `<th>${name(i)}</th>`).join('')}</tr>
      <tr class="total"><td>Score</td>${s.scores.map((x) => `<td>${x}</td>`).join('')}</tr></table></div>` : '';
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
export { canPlay, handPoints };
