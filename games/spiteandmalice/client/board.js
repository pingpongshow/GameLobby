// Spite and Malice UI: the opponent's pay-off and discard piles on top, the four building piles and the stock in
// the middle, your pay-off and discard piles and your hand below. Tap a card you may play (a hand card, your
// pay-off card or the top of one of your discard piles), then tap a building pile to play it, or (for a hand
// card) one of your discard piles to end your turn.
import { fits, isKing, face, playsAs, legalPlays, PILE_DONE } from '../rules.js';
import { plateHtml, esc } from '../../_lib/hand-ui.js';
import { cardHtml } from '../../_lib/cards-ui.js';

const LABEL = { T: '10' };
const rankLabel = (r) => LABEL[r] ?? r;
const card = (c, cls = '') => cardHtml(c ? face(c) : null, { cls });

export function mount(el, { act, toast }) {
  el.innerHTML = `<div class="ct sm"><div class="sm-table felt"></div><div class="ct-msg"></div><div class="sm-hand"></div><div class="ct-controls"></div></div>`;
  let table = null, sending = false;
  let picked = null; // { from: 'hand'|'payoff'|'discard', card?, index? }

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    const r = await act(a);
    sending = false;
    picked = null;
    if (r && !r.ok && r.error && toast) toast(r.error);
    draw();
  }

  const same = (a, b) => a && b && a.from === b.from && a.card === b.card && a.index === b.index;
  const pickedCard = (s, me) => (!picked ? null : picked.from === 'hand' ? picked.card : picked.from === 'payoff' ? s.payoffTop[me] : s.discards[me][picked.index].at(-1));

  el.addEventListener('click', (e) => {
    if (!table || table.status !== 'playing') return;
    const s = table.view, me = table.yourSeat;
    if (me < 0 || s.turn !== me) return;
    if (e.target.closest('[data-a="end"]')) return send({ type: 'end' });
    const src = e.target.closest('[data-src]');
    const b = e.target.closest('[data-build]');
    const d = e.target.closest('[data-disc]');
    if (b && picked) {
      const to = Number(b.dataset.build);
      const a = { type: 'play', from: picked.from, to };
      if (picked.from === 'hand') a.card = picked.card;
      if (picked.from === 'discard') a.index = picked.index;
      return send(a);
    }
    if (d && picked?.from === 'hand') return send({ type: 'discard', card: picked.card, pile: Number(d.dataset.disc) });
    if (src) {
      const p = { from: src.dataset.src };
      if (p.from === 'hand') p.card = src.dataset.card;
      if (p.from === 'discard') p.index = Number(src.dataset.index);
      picked = same(p, picked) ? null : p;
      return draw();
    }
    if (picked) { picked = null; draw(); }
  });

  function update(t) {
    table = t;
    if (t.view.turn !== t.yourSeat) picked = null;
    else if (picked?.from === 'hand' && !t.view.hands[t.yourSeat]?.includes(picked.card)) picked = null;
    draw();
  }

  function discHtml(s, seat, mine, myTurn) {
    return s.discards[seat].map((pile, i) => {
      const shown = pile.slice(-6);
      const top = pile.length - 1;
      const isPicked = picked?.from === 'discard' && picked.index === i;
      const target = mine && myTurn && picked?.from === 'hand';
      const cards = shown.map((c, k) => {
        const isTop = k === shown.length - 1;
        if (isTop && mine && myTurn) return `<button class="sm-src ${isPicked ? 'picked' : ''}" data-src="discard" data-index="${i}">${card(c)}</button>`;
        return card(c, isTop ? '' : 'sm-under');
      }).join('');
      return `<div class="sm-disc ${target ? 'target' : ''}" ${mine ? `data-disc="${i}"` : ''}>
        ${pile.length ? cards : '<span class="sm-slot"></span>'}${pile.length > 6 ? `<small>+${pile.length - 6}</small>` : ''}${top < 0 && target ? '' : ''}</div>`;
    }).join('');
  }

  function payoffHtml(s, seat, mine, myTurn) {
    const top = s.payoffTop[seat];
    const inner = top ? card(top) : '<span class="sm-slot"></span>';
    const btn = mine && myTurn && top
      ? `<button class="sm-src ${picked?.from === 'payoff' ? 'picked' : ''}" data-src="payoff">${inner}</button>` : inner;
    return `<div class="sm-payoff"><small>Pay-off</small>${btn}<b>${s.payoffLeft[seat]}</b></div>`;
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat;
    const myTurn = table.status === 'playing' && s.turn === me && me >= 0;
    const name = (i) => esc(table.seats[i]?.name);
    const bottom = me === 1 ? 1 : 0, top = 1 - bottom;
    const pc = myTurn ? pickedCard(s, me) : null;
    const count = (i) => (Array.isArray(s.hands[i]) ? s.hands[i].length : s.hands[i]);

    const side = (seat, mine) => `<div class="sm-side ${mine ? 'mine' : ''}">
      ${plateHtml(table, seat, ` · ${count(seat)} in hand`)}
      <div class="sm-row">${payoffHtml(s, seat, mine && seat === me, myTurn)}<div class="sm-discs">${discHtml(s, seat, mine && seat === me, myTurn)}</div></div></div>`;

    const builds = s.build.map((p, i) => {
      const t = p.at(-1);
      const ok = pc && fits(pc, p.length);
      const as = t && isKing(t) ? `<small class="sm-as">as ${rankLabel(playsAs(p.length - 1))}</small>` : '';
      return `<button class="sm-build ${ok ? 'target' : ''}" data-build="${i}" ${ok && !sending ? '' : 'tabindex="-1"'}>
        ${t ? card(t) : '<span class="sm-slot">A</span>'}${as}<small class="sm-need">${p.length ? `${p.length}/${PILE_DONE} · next ${rankLabel(playsAs(p.length))}` : 'empty'}</small></button>`;
    }).join('');

    el.querySelector('.sm-table').innerHTML = `${side(top, false)}
      <div class="sm-centre"><div class="sm-builds">${builds}</div>
        <div class="sm-stock">${card(null)}<span>${s.stockLeft}</span><small>stock${s.completedCount ? ` · ${s.completedCount} set aside` : ''}</small></div></div>
      ${side(bottom, true)}`;

    // Your hand.
    const hand = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    el.querySelector('.sm-hand').innerHTML = hand ? `<div class="hand-fan sm-fan">${[...hand].sort((a, b) => 'A23456789TJQK'.indexOf(a[0]) - 'A23456789TJQK'.indexOf(b[0])).map((c) => {
      const isP = picked?.from === 'hand' && picked.card === c;
      return `<button class="hand-card ${myTurn ? 'can' : ''} ${isP ? 'picked' : ''}" data-src="hand" data-card="${c}">${card(c)}</button>`;
    }).join('')}</div>` : '';

    // Message, hints, last move.
    let msg, ctl = '';
    if (s.phase === 'over') {
      msg = s.how === 'stuck' ? 'Game over: nobody could play, so fewer pay-off cards wins.' : 'Game over.';
    } else if (myTurn) {
      const plays = legalPlays(s, me);
      const payOk = plays.some((p) => p.from === 'payoff');
      if (!picked) msg = `<b>Your turn.</b> ${payOk ? 'Your pay-off card can be played! ' : ''}Tap a card to play, then a building pile${hand?.length ? ', or tap a hand card and then one of your discard piles to end your turn' : ''}.`;
      else if (picked.from === 'hand') msg = `Now tap a building pile${s.build.some((p) => fits(pc, p.length)) ? ' (outlined)' : ' (none fits)'}, or one of your discard piles to end your turn.`;
      else msg = s.build.some((p) => fits(pc, p.length)) ? 'Now tap an outlined building pile.' : 'That card doesn\'t fit any building pile.';
      if (hand && !hand.length) ctl = `<button class="btn primary" data-a="end" ${sending ? 'disabled' : ''}>End turn</button>`;
    } else {
      msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    }
    const L = s.last;
    if (L && s.phase !== 'over' && L.type !== 'resign') {
      const who = L.seat === me ? 'You' : name(L.seat);
      const from = L.from === 'payoff' ? 'from the pay-off pile' : L.from === 'discard' ? 'from a discard pile' : 'from hand';
      const what = L.type === 'play' ? `played ${card(L.card, 'mini')} ${from}${isKing(L.card) ? ` as ${rankLabel(L.as)}` : ''}${L.completed ? ' and completed a pile' : ''}`
        : L.type === 'discard' ? `discarded ${card(L.card, 'mini')}` : 'ended the turn';
      msg = `<span class="small">${who} ${what}.</span> ` + msg;
    }
    el.querySelector('.ct-msg').innerHTML = msg;
    el.querySelector('.ct-controls').innerHTML = ctl;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
