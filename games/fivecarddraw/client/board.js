// Five-Card Draw table UI: seats around the felt, the pot in the middle, your five cards and controls below.
// In the draw, tap the cards you want to throw away, then press Draw (or Stand pat).
import { legalActions, potTotal } from '../rules.js';
import { cardsHtml, cardHtml } from '../../_lib/cards-ui.js';
import { handHtml, esc } from '../../_lib/hand-ui.js';

const ROUND = { first: 'Before the draw', draw: 'The draw', second: 'After the draw' };
const VERB = { fold: 'folds', check: 'checks', call: 'calls', raise: 'raises to', sb: 'posts small blind', bb: 'posts big blind' };
const mini = (cards) => cardsHtml(cards, { cls: 'mini' });
const drewText = (n) => (n === 0 ? 'stood pat' : `drew ${n}`);

export function mount(el, { act }) {
  el.innerHTML = `<div class="fd">
    <div class="fd-felt"><div class="fd-seats"></div>
      <div class="fd-center"><div class="fd-pot"></div><div class="fd-info"></div><div class="fd-lastmove"></div></div></div>
    <div class="fd-msg"></div>
    <div class="fd-hand"></div>
    <div class="fd-controls"></div>
    <div class="fd-last"></div>
  </div>`;
  let table = null, sending = false, raiseTo = null, key = null, picked = new Set();

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    const r = await act(a);
    sending = false;
    if (r?.ok) picked = new Set();
    draw();
  }

  const myDrawTurn = () => table && table.status === 'playing' && table.view.street === 'draw' && table.view.toAct === table.yourSeat;
  // The cards picked to throw away are allowed: up to 3, or 4 keeping an ace.
  function drawCheck() {
    const hand = table.view.cards[table.yourSeat] ?? [];
    const keep = hand.filter((c) => !picked.has(c));
    if (picked.size <= 3) return null;
    if (picked.size === 4 && keep[0]?.[0] === 'A') return null;
    return picked.size === 4 ? 'You can throw away 4 only if the card you keep is an ace.' : 'You can throw away at most 4 cards.';
  }

  el.addEventListener('input', (e) => {
    if (e.target.matches('.fd-slider')) { raiseTo = Number(e.target.value); el.querySelector('.fd-raiseval').textContent = raiseTo; syncRaiseBtn(); }
  });
  el.addEventListener('click', (e) => {
    if (!table) return;
    const card = e.target.closest('.fd-hand [data-card]');
    if (card && myDrawTurn() && !sending) {
      const c = card.dataset.card;
      if (picked.has(c)) picked.delete(c); else picked.add(c);
      return draw();
    }
    const b = e.target.closest('button[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'preset') { raiseTo = Number(b.dataset.to); return draw(); }
    if (a === 'raise') return send({ type: 'raise', to: raiseTo });
    if (a === 'draw') return send({ type: 'draw', cards: [...picked] });
    if (a === 'clear') { picked = new Set(); return draw(); }
    send({ type: a });
  });

  function syncRaiseBtn() {
    const btn = el.querySelector('button[data-a="raise"]');
    const r = legalActions(table.view, table.yourSeat).find((x) => x.type === 'raise');
    if (btn && r) btn.textContent = raiseTo >= r.max ? `All in (${r.max})` : `${table.view.currentBet ? 'Raise' : 'Bet'} to ${raiseTo}`;
  }

  function update(t) {
    table = t;
    const k = `${t.view?.hand}:${t.view?.street}:${t.view?.moves}`;
    if (k !== key) {
      key = k; raiseTo = null;
      const hand = t.view?.cards?.[t.yourSeat] ?? [];
      picked = new Set([...picked].filter((c) => hand.includes(c)));
      if (!(t.view?.street === 'draw' && t.view?.toAct === t.yourSeat)) picked = new Set();
    }
    draw();
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view;
    const me = table.yourSeat;
    const n = s.players;
    const myTurn = table.status === 'playing' && s.toAct === me;
    const name = (i) => esc(table.seats[i]?.name);

    // Seats in a ring, you at the bottom.
    const base = me >= 0 ? me : 0;
    el.querySelector('.fd-seats').innerHTML = table.seats.map((seat, i) => {
      const pos = (i - base + n) % n;
      const ang = Math.PI / 2 + (pos / n) * Math.PI * 2;
      const x = 50 + Math.cos(ang) * 42, y = 50 + Math.sin(ang) * 40;
      const lastAct = [...s.log].reverse().find((l) => l.seat === i && l.type !== 'street' && l.type !== 'draw');
      const st = s.resigned[i] ? 'left' : s.out[i] ? 'out' : !s.inHand[i] ? '' : s.folded[i] ? 'folded' : s.allIn[i] ? 'all in' : '';
      const live = s.inHand[i] && !s.folded[i] && s.cards[i];
      const cards = live && i !== me ? `<div class="fd-backs">${cardsHtml(s.cards[i])}</div>` : '';
      const drew = live && s.drew[i] !== null ? `<span class="fd-drew">${drewText(s.drew[i])}${s.shownAce[i] ? ` · kept ${cardHtml(s.shownAce[i], { cls: 'mini' })}` : ''}</span>` : '';
      return `<div class="fd-seat ${s.toAct === i ? 'turn' : ''} ${s.folded[i] || s.out[i] ? 'dim' : ''} ${i === me ? 'me' : ''}" style="left:${x}%;top:${y}%">
        <div class="fd-cards">${cards}</div>
        <div class="fd-plate">${i === s.button ? '<span class="fd-btn">D</span>' : ''}<b>${seat.bot ? '🤖 ' : ''}${esc(seat.name)}</b>${i === me ? ' <i>(you)</i>' : ''}${!seat.online ? ' <i class="off">offline</i>' : ''}
          <span class="chips-badge">${s.chips[i]}</span>${st ? `<span class="fd-st">${st}</span>` : ''}</div>
        ${drew}
        ${s.bet[i] ? `<div class="fd-bet">${s.bet[i]}</div>` : lastAct && lastAct.type === 'check' && s.inHand[i] && s.street !== 'draw' ? '<div class="fd-bet ghost">check</div>' : ''}
      </div>`;
    }).join('');

    el.querySelector('.fd-pot').innerHTML = s.phase === 'play' ? `Pot <b>${potTotal(s)}</b>` : '';
    el.querySelector('.fd-info').textContent = s.phase === 'play' ? `Hand ${s.hand}${s.handsLimit ? ` of ${s.handsLimit}` : ''} · ${ROUND[s.street]} · blinds ${s.sb}/${s.bb}` : '';

    const L = s.last;
    el.querySelector('.fd-lastmove').textContent = s.phase !== 'play' || !L ? ''
      : L.type === 'resign' ? `${table.seats[L.seat]?.name ?? ''} left the table`
      : L.type === 'draw' ? `${table.seats[L.seat]?.name ?? ''} ${drewText(L.count)}`
      : `${table.seats[L.seat]?.name ?? ''} ${VERB[L.type] ?? L.type}${L.type === 'raise' ? ` ${L.amount}` : ''}${L.allIn ? ' (all in)' : ''}`;

    const hand = me >= 0 ? s.cards[me] : null;
    const inPlay = hand && s.inHand[me] && !s.folded[me];
    const drawing = myTurn && s.street === 'draw';
    el.querySelector('.fd-hand').innerHTML = inPlay
      ? `${handHtml(hand, { playable: drawing ? new Set(hand) : null, selected: picked })}`
      : hand && s.inHand[me] ? `<div class="fd-folded">${handHtml(hand)}</div>` : '';

    let msg;
    const toCall = me >= 0 ? s.currentBet - s.bet[me] : 0;
    if (s.phase === 'over') msg = 'Game over.';
    else if (drawing) msg = `<b>Your draw.</b> Tap the cards to throw away (up to 3, or 4 keeping an ace), or stand pat.`;
    else if (myTurn) msg = `<b>Your turn.</b> ${toCall > 0 ? `${toCall} to call.` : 'Nothing to call.'}`;
    else if (me >= 0 && s.out[me]) msg = 'You are out of this game. You can keep watching.';
    else msg = `${name(s.toAct)} ${table.seats[s.toAct]?.bot ? 'is thinking…' : s.street === 'draw' ? 'to draw…' : 'to act…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.fd-msg').innerHTML = msg;

    const ctl = el.querySelector('.fd-controls');
    if (!myTurn) ctl.innerHTML = '';
    else if (drawing) {
      const bad = drawCheck();
      ctl.innerHTML = `<div class="fd-acts">
        <button class="btn primary" data-a="draw" ${sending || bad ? 'disabled' : ''}>${picked.size ? `Draw ${picked.size}` : 'Stand pat'}</button>
        ${picked.size ? `<button class="btn ghost" data-a="clear" ${sending ? 'disabled' : ''}>Clear</button>` : ''}
      </div>${bad ? `<div class="fd-hint">${bad}</div>` : ''}`;
    } else {
      const acts = legalActions(s, me);
      const r = acts.find((a) => a.type === 'raise');
      if (r && (raiseTo === null || raiseTo < r.min || raiseTo > r.max)) raiseTo = r.min;
      const pot = potTotal(s);
      const presets = r ? [['Min', r.min], ['½ pot', s.currentBet + Math.round(pot / 2)], ['Pot', s.currentBet + toCall + pot], ['All in', r.max]]
        .filter(([, v]) => v >= r.min && v <= r.max) : [];
      ctl.innerHTML = `<div class="fd-acts">
        <button class="btn" data-a="fold" ${sending ? 'disabled' : ''}>Fold</button>
        ${toCall > 0 ? `<button class="btn primary" data-a="call" ${sending ? 'disabled' : ''}>Call ${Math.min(toCall, s.chips[me])}${toCall >= s.chips[me] ? ' (all in)' : ''}</button>`
          : `<button class="btn primary" data-a="check" ${sending ? 'disabled' : ''}>Check</button>`}
        ${r ? `<button class="btn primary" data-a="raise" ${sending ? 'disabled' : ''}></button>` : ''}
      </div>
      ${r && r.max > r.min ? `<div class="fd-raise"><input class="fd-slider" type="range" min="${r.min}" max="${r.max}" step="${Math.max(1, s.bb / 2)}" value="${raiseTo}">
        <span class="fd-raiseval">${raiseTo}</span>
        ${presets.map(([l, v]) => `<button class="btn ghost small" data-a="preset" data-to="${v}">${l}</button>`).join('')}</div>` : ''}`;
      syncRaiseBtn();
    }

    const lh = s.lastHand;
    el.querySelector('.fd-last').innerHTML = lh ? `<div class="card fd-lh"><h3>Hand ${lh.hand}</h3>
      ${lh.pots.map((p, k) => `<div class="fd-potline"><b>${p.winners.map(name).join(' & ')}</b> ${p.winners.length > 1 ? 'split' : 'won'}
        ${lh.pots.length > 1 ? (k ? `side pot ${k}` : 'the main pot') : 'the pot'} of ${p.amount}${p.hand ? ` with ${p.hand.toLowerCase()}` : ' (everyone else folded)'}</div>`).join('')}
      ${Object.entries(lh.shown).map(([i, x]) => `<div class="fd-shown"><span>${name(Number(i))}</span><span class="fd-minis">${mini(x.cards)}</span>
        <span>${x.hand}${x.drew !== null && x.drew !== undefined ? ` <i class="muted">(${drewText(x.drew)})</i>` : ''}</span>
        <span class="fd-net ${lh.net[i] > 0 ? 'up' : lh.net[i] < 0 ? 'down' : ''}">${lh.net[i] > 0 ? '+' : ''}${lh.net[i]}</span></div>`).join('')}
      <details><summary>Betting</summary><ol class="fd-log">${lh.log.map((l) => l.type === 'street' ? `<li class="st">${ROUND[l.street]}</li>`
        : l.type === 'reshuffle' ? '<li>Discards reshuffled</li>'
        : l.type === 'draw' ? `<li>${name(l.seat)} ${drewText(l.count)}${l.ace ? ', keeping an ace' : ''}</li>`
        : `<li>${name(l.seat)} ${VERB[l.type] ?? l.type}${l.amount !== undefined && l.type !== 'call' ? ` ${l.amount}` : ''}${l.allIn ? ' (all in)' : ''}</li>`).join('')}</ol></details>
      </div>` : '';
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
