// Hearts table UI: opponents around the trick, your hand below. Tap 3 cards and Pass, or tap a card to play it.
import { playable, PASS_DIRS } from '../rules.js';
import { handHtml, trickTableHtml, esc } from '../../_lib/hand-ui.js';
import { cardsHtml } from '../../_lib/cards-ui.js';

const DIR_TEXT = { left: 'to the left', right: 'to the right', across: 'across', none: '' };

export function mount(el, { act }) {
  el.innerHTML = `<div class="ct hr2"><div class="ct-table"></div><div class="ct-msg"></div><div class="ct-hand"></div><div class="ct-controls"></div><div class="ct-scores"></div></div>`;
  let table = null, picked = new Set(), sending = false, key = null;

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    const r = await act(a);
    sending = false;
    if (r.ok) picked = new Set();
    draw();
  }

  el.addEventListener('click', (e) => {
    if (!table || table.status !== 'playing') return;
    const s = table.view, me = table.yourSeat;
    if (e.target.closest('[data-a="pass"]')) return send({ type: 'pass', cards: [...picked] });
    const b = e.target.closest('[data-card]');
    if (!b || s.turn !== me) return;
    const c = b.dataset.card;
    if (s.phase === 'pass') {
      if (picked.has(c)) picked.delete(c); else if (picked.size < 3) picked.add(c);
      return draw();
    }
    if (playable(s, me).includes(c)) send({ type: 'play', card: c });
  });

  function update(t) {
    table = t;
    const k = `${t.view.hand}:${t.view.phase}`;
    if (k !== key) { key = k; picked = new Set(); }
    draw();
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat;
    const myTurn = table.status === 'playing' && s.turn === me;
    const name = (i) => esc(table.seats[i]?.name);
    el.querySelector('.ct-table').innerHTML = trickTableHtml(table, {
      trick: s.trick, lastTrick: s.lastTrick, handCounts: s.hands.map((h) => (Array.isArray(h) ? h.length : h)),
      seatExtra: (i) => ` · ${s.scores[i]}${s.taken[i] ? ` <span class="hr2-taken">+${s.taken[i]}</span>` : ''}${s.resigned[i] ? ' · auto' : ''}`,
      info: s.phase === 'over' ? 'Game over' : `Hand ${s.hand} · ${s.phase === 'pass' ? `passing ${DIR_TEXT[s.passDir]}` : `trick ${s.trickNo + 1} of 13`}${s.heartsBroken ? ' · hearts broken' : ''}`,
    });
    const mine = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    const can = myTurn && s.phase === 'play' ? new Set(playable(s, me)) : myTurn && s.phase === 'pass' ? null : new Set();
    el.querySelector('.ct-hand').innerHTML = mine ? handHtml(mine, { playable: can, selected: picked }) : '';
    let msg;
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn && s.phase === 'pass') msg = `<b>Pick 3 cards to pass ${DIR_TEXT[s.passDir]}</b> (to ${name((me + { left: 1, right: 3, across: 2 }[s.passDir]) % 4)}).`;
    else if (myTurn) msg = s.trickNo === 0 && !s.trick.length ? '<b>Your lead</b>: the 2♣.' : `<b>Your turn.</b> ${s.trick.length ? 'Follow suit if you can.' : 'Lead any card you may.'}`;
    else if (s.phase === 'pass' && me >= 0 && s.passed[me]) msg = `Passed. Waiting for ${name(s.turn)}…`;
    else msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : s.phase === 'pass' ? 'is choosing cards to pass…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    if (me >= 0 && s.received?.[me] && s.phase === 'play' && s.trickNo === 0) msg += ` <span class="hr2-recv">You received ${cardsHtml(s.received[me], { cls: 'mini' })}</span>`;
    el.querySelector('.ct-msg').innerHTML = msg;
    el.querySelector('.ct-controls').innerHTML = myTurn && s.phase === 'pass'
      ? `<button class="btn primary" data-a="pass" ${picked.size === 3 && !sending ? '' : 'disabled'}>Pass ${picked.size}/3</button>` : '';
    const rows = s.history.map((h, k) => `<tr><td>Hand ${k + 1}${s.lastHand?.hand === k + 1 && s.lastHand.moon !== null ? ` 🌙 ${name(s.lastHand.moon)}` : ''}</td>${h.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('');
    el.querySelector('.ct-scores').innerHTML = s.history.length ? `<div class="card"><table class="scoretable">
      <tr><th>Score (to ${s.target})</th>${table.seats.map((_, i) => `<th>${name(i)}</th>`).join('')}</tr>${rows}
      <tr class="total"><td>Total</td>${s.scores.map((x) => `<td>${x}</td>`).join('')}</tr></table></div>` : '';
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
export { PASS_DIRS };
