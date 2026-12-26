// Cribbage UI: a pegboard on top, the starter, crib and pegging pile in the middle, your hand below.
import { playable } from '../rules.js';
import { handHtml, plateHtml, backsHtml, esc } from '../../_lib/hand-ui.js';
import { cardHtml, cardsHtml } from '../../_lib/cards-ui.js';

const PART = { fifteens: 'fifteens', pairs: 'pairs', runs: 'runs', flush: 'flush', nobs: 'nobs' };

export function mount(el, { act }) {
  el.innerHTML = `<div class="ct cb"><div class="cb-board"></div><div class="ct-table"></div><div class="ct-msg"></div><div class="ct-hand"></div><div class="ct-controls"></div><div class="cb-show"></div></div>`;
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
    if (s.turn !== me) return;
    if (e.target.closest('[data-a="crib"]')) return send({ type: 'discard', cards: [...picked] });
    const b = e.target.closest('[data-card]');
    if (!b) return;
    const c = b.dataset.card;
    if (s.phase === 'discard') {
      if (picked.has(c)) picked.delete(c); else if (picked.size < 2) picked.add(c);
      return draw();
    }
    if (playable(s, me).includes(c)) send({ type: 'play', card: c });
  });

  function update(t) {
    table = t;
    const k = `${t.view.deal}:${t.view.phase}`;
    if (k !== key) { key = k; picked = new Set(); }
    draw();
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat, opp = me === 1 ? 0 : 1, mineSeat = me === 1 ? 1 : 0;
    const myTurn = table.status === 'playing' && s.turn === me;
    const name = (i) => esc(table.seats[i]?.name);

    // Pegboard: one track per player, front peg at the score and back peg at the previous score.
    el.querySelector('.cb-board').innerHTML = `<div class="cb-pegboard">${[opp, mineSeat].map((i) => `
      <div class="cb-track t${i}"><span class="cb-tname">${name(i)}</span>
        <div class="cb-holes"><span class="cb-peg back" style="left:${(Math.min(s.prevScores[i], s.target) / s.target) * 100}%"></span>
          <span class="cb-peg" style="left:${(Math.min(s.scores[i], s.target) / s.target) * 100}%"></span></div>
        <b class="cb-score">${s.scores[i]}</b></div>`).join('')}
      <div class="cb-track cb-tickrow"><span></span><div class="cb-ticks">${Array.from({ length: Math.floor(s.target / 30) + 1 }, (_, k) => `<span style="left:${(k * 30 / s.target) * 100}%">${k * 30}</span>`).join('')}</div><span></span></div></div>`;

    const count = (i) => (Array.isArray(s.hands[i]) ? s.hands[i].length : s.hands[i]);
    const cribN = Array.isArray(s.crib) ? s.crib.length : s.crib;
    const myPlayed = s.played[mineSeat] ?? [], oppPlayed = s.played[opp] ?? [];
    el.querySelector('.ct-table').innerHTML = `<div class="felt cb-felt">
      <div class="cb-opp">${s.phase === 'over' && Array.isArray(s.hands[opp]) ? cardsHtml(s.hands[opp]) : backsHtml(count(opp))}${plateHtml(table, opp, s.dealer === opp ? ' · dealer' : '')}
        <div class="cb-played">${oppPlayed.map((c) => cardHtml(c, { cls: s.pile.includes(c) ? '' : 'dim' })).join('')}</div></div>
      <div class="cb-mid">
        <div class="cb-spot"><span>Starter</span>${s.starter ? cardHtml(s.starter) : cardHtml(null)}</div>
        <div class="cb-spot"><span>${name(s.dealer)}'s crib</span>${cribN ? `<div class="backs">${Array.from({ length: cribN }, () => cardHtml(null)).join('')}</div>` : '<i>empty</i>'}</div>
        <div class="cb-spot cb-count"><span>Count</span><b>${s.phase === 'peg' ? s.count : '–'}</b><div class="pc-row cb-pile">${cardsHtml(s.pile)}</div></div>
      </div>
      <div class="cb-me">${plateHtml(table, mineSeat, s.dealer === mineSeat ? ' · dealer' : '')}
        <div class="cb-played">${myPlayed.map((c) => cardHtml(c, { cls: s.pile.includes(c) ? '' : 'dim' })).join('')}</div></div>
    </div>`;

    const mine = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    const can = myTurn && s.phase === 'peg' ? new Set(playable(s, me)) : myTurn && s.phase === 'discard' ? null : new Set();
    el.querySelector('.ct-hand').innerHTML = mine ? handHtml(mine, { playable: can, selected: picked, lowAce: true }) : '';

    const log = (s.pegLog ?? []).slice(-3).map((p) => `${name(p.seat)}: ${p.why} for ${p.pts}`).join(' · ');
    let msg;
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn && s.phase === 'discard') msg = `<b>Pick 2 cards for ${s.dealer === me ? 'your' : `${name(s.dealer)}'s`} crib.</b>`;
    else if (myTurn) msg = `<b>Your turn.</b> The count is ${s.count}.`;
    else if (s.phase === 'discard' && me >= 0 && s.discarded[me]) msg = `Waiting for ${name(s.turn)} to discard…`;
    else msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.ct-msg').innerHTML = msg + (log && s.phase === 'peg' ? `<div class="small cb-log">${log}</div>` : '');
    el.querySelector('.ct-controls').innerHTML = myTurn && s.phase === 'discard'
      ? `<button class="btn primary" data-a="crib" ${picked.size === 2 && !sending ? '' : 'disabled'}>To the crib (${picked.size}/2)</button>` : '';

    const ls = s.lastShow;
    el.querySelector('.cb-show').innerHTML = ls ? `<div class="card"><h3>Deal ${ls.deal}: the show</h3>
      <div class="cb-starter">Starter ${cardHtml(ls.starter, { cls: 'mini' })}</div>
      ${ls.parts.map((p) => `<div class="cb-part"><span>${name(p.seat)} ${p.what}</span><span class="pc-row">${cardsHtml(p.cards, { cls: 'mini' })}</span>
        <span class="small muted">${Object.keys(PART).filter((k) => p.score[k]).map((k) => `${PART[k]} ${p.score[k]}`).join(', ') || 'nothing'}</span><b>${p.score.total}</b></div>`).join('')}
      ${ls.pegLog.length ? `<details><summary>Pegging (${ls.pegLog.length} scores)</summary><ul class="small">${ls.pegLog.map((p) => `<li>${name(p.seat)}: ${p.why} for ${p.pts}</li>`).join('')}</ul></details>` : ''}</div>` : '';
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
