// Spades table UI: partners opposite each other, bids and tricks on each name plate, your hand below.
import { playable, team, partner } from '../rules.js';
import { handHtml, trickTableHtml, esc } from '../../_lib/hand-ui.js';

export function mount(el, { act }) {
  el.innerHTML = `<div class="ct sp"><div class="ct-table"></div><div class="ct-msg"></div><div class="ct-hand"></div><div class="ct-controls"></div><div class="ct-scores"></div></div>`;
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
    if (bid) return send({ type: 'bid', n: Number(bid.dataset.bid) });
    const b = e.target.closest('[data-card]');
    if (b && s.phase === 'play' && playable(s, me).includes(b.dataset.card)) send({ type: 'play', card: b.dataset.card });
  });

  function update(t) { table = t; draw(); }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat;
    const myTurn = table.status === 'playing' && s.turn === me;
    const name = (i) => esc(table.seats[i]?.name);
    const teamName = (t) => `${name(t)} &amp; ${name(t + 2)}`;
    el.querySelector('.ct-table').innerHTML = trickTableHtml(table, {
      trick: s.trick, lastTrick: s.lastTrick, handCounts: s.hands.map((h) => (Array.isArray(h) ? h.length : h)),
      seatExtra: (i) => ` <span class="sp-team t${team(i)}"></span>${s.bids[i] === null ? '' : ` · ${s.bids[i] === 0 ? 'nil' : `bid ${s.bids[i]}`} · won ${s.tricksWon[i]}`}${s.resigned[i] ? ' · auto' : ''}`,
      info: s.phase === 'over' ? 'Game over' : `Hand ${s.hand} · ${s.phase === 'bid' ? 'bidding' : `trick ${s.trickNo + 1} of 13`}${s.spadesBroken ? ' · spades broken' : ''}`,
    });
    const mine = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    el.querySelector('.ct-hand').innerHTML = mine ? handHtml(mine, { playable: s.phase === 'bid' ? null : myTurn && s.phase === 'play' ? new Set(playable(s, me)) : new Set() }) : '';
    let msg;
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn && s.phase === 'bid') {
      const pb = s.bids[partner(me)];
      msg = `<b>Your bid.</b> How many tricks will you take?${pb !== null ? ` Your partner ${name(partner(me))} bid ${pb === 0 ? 'nil' : pb}.` : ''}`;
    } else if (myTurn) msg = `<b>Your turn.</b> ${s.trick.length ? 'Follow suit if you can; otherwise trump or throw away.' : 'Lead a card.'}`;
    else msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : s.phase === 'bid' ? 'is bidding…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.ct-msg').innerHTML = msg;
    el.querySelector('.ct-controls').innerHTML = myTurn && s.phase === 'bid'
      ? Array.from({ length: 14 }, (_, n) => `<button class="btn ${n === 0 ? 'ghost' : ''} sp-bid" data-bid="${n}" ${sending ? 'disabled' : ''}>${n === 0 ? 'Nil' : n}</button>`).join('') : '';
    const lh = s.lastHand;
    el.querySelector('.ct-scores').innerHTML = `<div class="card"><table class="scoretable">
      <tr><th>Partnerships (to ${s.target})</th><th>Score</th><th>Bags</th></tr>
      ${[0, 1].map((t) => `<tr class="${me >= 0 && team(me) === t ? 'mine' : ''}"><td><span class="sp-team t${t}"></span> ${teamName(t)}</td><td>${s.teamScores[t]}</td><td>${s.bags[t]}</td></tr>`).join('')}
      </table>${lh ? `<p class="small muted">Hand ${lh.hand}: ${[0, 1].map((t) => `${teamName(t)} ${lh.points[t] >= 0 ? '+' : ''}${lh.points[t]} (${lh.detail[t] || 'no bid'})`).join(' · ')}</p>` : ''}</div>`;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
