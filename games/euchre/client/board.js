// Euchre table UI: partners opposite each other, the turned card and trumps in the centre, your hand below.
// Bidding uses buttons (with a "go alone" toggle); the dealer's discard and card play are taps on your hand.
import { playable, team, partner, SUITS } from '../rules.js';
import { handHtml, trickTableHtml, esc } from '../../_lib/hand-ui.js';
import { cardHtml } from '../../_lib/cards-ui.js';
import { SUIT_SYMBOL, cardLabel } from '../../_lib/cards.js';

const SUIT_NAME = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
const suitHtml = (x) => `<span class="eu-suit ${x === 'h' || x === 'd' ? 'red' : ''}">${SUIT_SYMBOL[x]}</span>`;

export function mount(el, { act }) {
  el.innerHTML = `<div class="ct eu"><div class="ct-table"></div><div class="ct-msg"></div><div class="ct-hand"></div><div class="ct-controls"></div><div class="ct-scores"></div></div>`;
  let table = null, sending = false, alone = false, key = null;

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    const r = await act(a);
    sending = false;
    if (r?.ok) alone = false;
    draw();
  }

  el.addEventListener('click', (e) => {
    if (!table || table.status !== 'playing') return;
    const s = table.view, me = table.yourSeat;
    if (s.turn !== me) return;
    if (e.target.closest('[data-a="alone"]')) { alone = !alone; return draw(); }
    if (e.target.closest('[data-a="pass"]')) return send({ type: 'pass' });
    if (e.target.closest('[data-a="order"]')) return send({ type: 'order', alone });
    const call = e.target.closest('[data-call]');
    if (call) return send({ type: 'call', suit: call.dataset.call, alone });
    const b = e.target.closest('[data-card]');
    if (!b) return;
    if (s.phase === 'discard') return send({ type: 'discard', card: b.dataset.card });
    if (s.phase === 'play' && playable(s, me).includes(b.dataset.card)) send({ type: 'play', card: b.dataset.card });
  });

  function update(t) {
    table = t;
    const k = `${t.view.hand}:${t.view.phase}`;
    if (k !== key) { key = k; alone = false; }
    draw();
  }

  function lastText(s, name) {
    const l = s.last;
    if (!l) return '';
    if (l.type === 'pass') return `${name(l.seat)} passed.`;
    if (l.type === 'order') return `${name(l.seat)} ordered up ${cardLabel(l.card)}${l.alone ? ' and goes alone' : ''}.`;
    if (l.type === 'call') return `${name(l.seat)} named ${SUIT_SYMBOL[l.suit]} trumps${l.alone ? ' and goes alone' : ''}.`;
    if (l.type === 'discard') return `${name(l.seat)} discarded.`;
    if (l.type === 'resign') return `${name(l.seat)} left.`;
    if (l.type === 'play') return `${name(l.seat)} played ${cardLabel(l.card)}${l.trickWinner !== undefined ? ` · ${name(l.trickWinner)} won the trick` : ''}.`;
    return '';
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat;
    const myTurn = table.status === 'playing' && s.turn === me;
    const name = (i) => esc(table.seats[i]?.name);
    const teamName = (t) => `${name(t)} &amp; ${name(t + 2)}`;
    const bidding = s.phase === 'bid1' || s.phase === 'bid2' || s.phase === 'discard';
    let info;
    if (s.phase === 'over') info = 'Game over';
    else if (s.phase === 'bid1' || s.phase === 'discard') info = `Hand ${s.hand} · turned up<div class="eu-up">${cardHtml(s.upcard)}</div>`;
    else if (s.phase === 'bid2') info = `Hand ${s.hand} · ${cardLabel(s.upcard)} turned down<div class="eu-up">${cardHtml(null)}</div>`;
    else info = `Hand ${s.hand} · trumps ${suitHtml(s.trump)} · trick ${s.trickNo + 1} of 5`;
    el.querySelector('.ct-table').innerHTML = trickTableHtml(table, {
      trick: s.trick, lastTrick: bidding ? null : s.lastTrick, handCounts: s.hands.map((h) => (Array.isArray(h) ? h.length : h)),
      seatExtra: (i) => ` <span class="eu-team t${team(i)}"></span>${i === s.dealer ? ' · dealer' : ''}${i === s.maker ? ` · maker ${suitHtml(s.trump)}${s.alone ? ' alone' : ''}` : ''}${i === s.sitter ? ' · sits out' : ''}${s.phase === 'play' && i !== s.sitter ? ` · won ${s.tricksWon[i]}` : ''}${s.resigned[i] ? ' · auto' : ''}`,
      info,
    });
    const mine = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    const can = myTurn && s.phase === 'play' ? new Set(playable(s, me)) : myTurn && s.phase === 'discard' ? null : bidding ? null : new Set();
    el.querySelector('.ct-hand').innerHTML = mine ? handHtml(mine, { playable: can }) : '';
    let msg;
    const last = `<span class="muted small">${lastText(s, name)}</span>`;
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn && s.phase === 'bid1') msg = `<b>Your call.</b> ${me === s.dealer ? 'Pick up' : `Order ${name(s.dealer)} to pick up`} ${cardLabel(s.upcard)} to make ${SUIT_NAME[s.upcard[1]]} trumps, or pass.`;
    else if (myTurn && s.phase === 'bid2') msg = `<b>Your call.</b> Name trumps${me === s.dealer ? ' (the dealer must choose)' : ', or pass'}.`;
    else if (myTurn && s.phase === 'discard') msg = `<b>Tap a card to discard.</b> ${SUIT_SYMBOL[s.trump]} are trumps.`;
    else if (myTurn) msg = `<b>Your turn.</b> ${s.trick.length ? 'Follow suit if you can (the left bower is a trump).' : 'Lead any card.'}`;
    else if (me >= 0 && me === s.sitter) msg = `Your partner is playing alone; you sit this hand out. ${name(s.turn)} to play…`;
    else msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : bidding ? 'is deciding…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.ct-msg').innerHTML = `${msg} ${last}`;
    const dis = sending ? 'disabled' : '';
    const aloneBtn = `<button class="btn ghost small eu-alone ${alone ? 'on' : ''}" data-a="alone" ${dis} aria-pressed="${alone}">${alone ? '☑' : '☐'} Go alone</button>`;
    let ctl = '';
    if (myTurn && s.phase === 'bid1') {
      ctl = `<button class="btn primary" data-a="order" ${dis}>${me === s.dealer ? 'Pick up' : 'Order up'} ${suitHtml(s.upcard[1])}</button>${aloneBtn}<button class="btn" data-a="pass" ${dis}>Pass</button>`;
    } else if (myTurn && s.phase === 'bid2') {
      ctl = SUITS.filter((x) => x !== s.upcard[1]).map((x) => `<button class="btn primary eu-call" data-call="${x}" ${dis}>${suitHtml(x)}</button>`).join('')
        + aloneBtn + (me === s.dealer ? '' : `<button class="btn" data-a="pass" ${dis}>Pass</button>`);
    }
    el.querySelector('.ct-controls').innerHTML = ctl;
    const lh = s.lastHand;
    el.querySelector('.ct-scores').innerHTML = `<div class="card"><table class="scoretable">
      <tr><th>Partnerships (to ${s.target})</th><th>Score</th></tr>
      ${[0, 1].map((t) => `<tr class="${me >= 0 && team(me) === t ? 'mine' : ''}"><td><span class="eu-team t${t}"></span> ${teamName(t)}</td><td>${s.teamScores[t]}</td></tr>`).join('')}
      </table>${lh ? `<p class="small muted">Hand ${lh.hand}: ${name(lh.maker)} made ${SUIT_SYMBOL[lh.trump]} trumps${lh.alone ? ' alone' : ''}; ${lh.detail}. ${teamName(lh.points[0] ? 0 : 1)} +${Math.max(...lh.points)}.</p>` : ''}
      ${me >= 0 ? `<p class="small muted">Your partner is ${name(partner(me))}.</p>` : ''}</div>`;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
