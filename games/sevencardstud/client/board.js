// Seven-Card Stud table UI: seats around the felt, each with its down cards (face down unless they're yours)
// and its up cards; the pot in the middle; your cards, best hand and fixed-limit betting buttons below.
import { legalActions, potTotal, betSize, STREET_NAME } from '../rules.js';
import { cardsHtml, cardHtml } from '../../_lib/cards-ui.js';
import { esc } from '../../_lib/hand-ui.js';
import { bestHand } from '../../holdem/hands.js';

const VERB = { fold: 'folds', check: 'checks', call: 'calls', raise: 'raises to', bet: 'bets', complete: 'completes to', bringin: 'brings in for' };
const mini = (cards, cls = '') => cardsHtml(cards, { cls: `mini ${cls}` });
const moveText = (name, l) => `${name} ${VERB[l.type] ?? l.type}${l.amount !== undefined && l.type !== 'call' ? ` ${l.amount}` : ''}${l.allIn ? ' (all in)' : ''}`;

export function mount(el, { act }) {
  el.innerHTML = `<div class="sd">
    <div class="sd-felt"><div class="sd-seats"></div>
      <div class="sd-center"><div class="sd-community"></div><div class="sd-pot"></div><div class="sd-info"></div><div class="sd-lastmove"></div></div></div>
    <div class="sd-msg"></div>
    <div class="sd-mine"></div>
    <div class="sd-controls"></div>
    <div class="sd-last"></div>
  </div>`;
  let table = null, sending = false;

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    await act(a);
    sending = false; draw();
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]');
    if (!b || !table) return;
    send({ type: b.dataset.a });
  });

  function update(t) { table = t; draw(); }

  function draw() {
    if (!table?.view) return;
    const s = table.view;
    const me = table.yourSeat;
    const n = s.players;
    const myTurn = table.status === 'playing' && s.toAct === me;
    const name = (i) => esc(table.seats[i]?.name);

    const base = me >= 0 ? me : 0;
    el.querySelector('.sd-seats').innerHTML = table.seats.map((seat, i) => {
      const pos = (i - base + n) % n;
      const ang = Math.PI / 2 + (pos / n) * Math.PI * 2;
      const x = 50 + Math.cos(ang) * 42, y = 50 + Math.sin(ang) * 40;
      const lastAct = [...s.log].reverse().find((l) => l.seat === i && l.type !== 'street');
      const st = s.resigned[i] ? 'left' : s.out[i] ? 'out' : !s.inHand[i] ? '' : s.folded[i] ? 'folded' : s.allIn[i] ? 'all in' : '';
      const has = s.inHand[i] && s.down[i];
      // Down cards: backs for others (yours are shown below the table), then the up cards everyone sees.
      const cards = has ? `<div class="sd-cards"><span class="sd-downs">${cardsHtml(s.down[i].map(() => null))}</span><span class="sd-ups">${cardsHtml(s.up[i], { cls: 'mini', mk: true })}</span></div>` : '<div class="sd-cards"></div>';
      return `<div class="sd-seat ${s.toAct === i ? 'turn' : ''} ${s.folded[i] || s.out[i] ? 'dim' : ''} ${i === me ? 'me' : ''}" style="left:${x}%;top:${y}%">
        ${cards}
        <div class="sd-plate">${i === s.button ? '<span class="sd-btn">D</span>' : ''}<b>${seat.bot ? '🤖 ' : ''}${esc(seat.name)}</b>${i === me ? ' <i>(you)</i>' : ''}${!seat.online ? ' <i class="off">offline</i>' : ''}
          <span class="chips-badge">${s.chips[i]}</span>${st ? `<span class="sd-st">${st}</span>` : ''}</div>
        ${s.bet[i] ? `<div class="sd-bet">${s.bet[i]}</div>` : lastAct && lastAct.type === 'check' && s.inHand[i] ? '<div class="sd-bet ghost">check</div>' : ''}
      </div>`;
    }).join('');

    el.querySelector('.sd-community').innerHTML = s.community && s.phase === 'play'
      ? `<div class="sd-comm">${cardHtml(s.community)}<small>shared card</small></div>` : '';
    el.querySelector('.sd-pot').innerHTML = s.phase === 'play' ? `Pot <b>${potTotal(s)}</b>` : '';
    el.querySelector('.sd-info').textContent = s.phase === 'play'
      ? `Hand ${s.hand}${s.handsLimit ? ` of ${s.handsLimit}` : ''} · ${STREET_NAME[s.street]} · ${s.small}/${s.big}, ante ${s.ante}` : '';
    const L = s.last;
    el.querySelector('.sd-lastmove').textContent = s.phase !== 'play' || !L ? ''
      : L.type === 'resign' ? `${table.seats[L.seat]?.name ?? ''} left the table` : moveText(table.seats[L.seat]?.name ?? '', L);

    // Your cards, big: down cards marked, then up cards, and what you have so far.
    const mine = el.querySelector('.sd-mine');
    if (me >= 0 && s.inHand[me] && s.down[me]) {
      const all = [...s.down[me], ...s.up[me], ...(s.community ? [s.community] : [])];
      const best = all.length >= 5 ? bestHand(all).name : null;
      mine.innerHTML = `<div class="sd-hand ${s.folded[me] ? 'folded' : ''}">
        <div class="sd-group">${cardsHtml(s.down[me], { cls: 'sd-hidden' })}<small>down (only you see these)</small></div>
        <div class="sd-group">${cardsHtml(s.up[me])}<small>up</small></div></div>
        ${best && !s.folded[me] ? `<div class="sd-best">Your best five: <b>${best}</b></div>` : ''}`;
    } else mine.innerHTML = '';

    let msg;
    const toCall = me >= 0 ? s.currentBet - s.bet[me] : 0;
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn) msg = `<b>Your turn.</b> ${toCall > 0 ? `${toCall} to call.` : 'Nothing to call.'} Bets are ${betSize(s)} this street.`;
    else if (me >= 0 && s.out[me]) msg = 'You are out of this game. You can keep watching.';
    else msg = `${name(s.toAct)} ${table.seats[s.toAct]?.bot ? 'is thinking…' : 'to act…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.sd-msg').innerHTML = msg;

    const ctl = el.querySelector('.sd-controls');
    if (!myTurn) ctl.innerHTML = '';
    else {
      const acts = legalActions(s, me);
      const r = acts.find((a) => a.type === 'raise');
      const verb = !r ? '' : s.currentBet === 0 ? 'Bet' : s.currentBet < betSize(s) ? 'Complete to' : 'Raise to';
      const max = s.bet[me] + s.chips[me];
      ctl.innerHTML = `<div class="sd-acts">
        <button class="btn" data-a="fold" ${sending ? 'disabled' : ''}>Fold</button>
        ${toCall > 0 ? `<button class="btn primary" data-a="call" ${sending ? 'disabled' : ''}>Call ${Math.min(toCall, s.chips[me])}${toCall >= s.chips[me] ? ' (all in)' : ''}</button>`
          : `<button class="btn primary" data-a="check" ${sending ? 'disabled' : ''}>Check</button>`}
        ${r ? `<button class="btn primary" data-a="raise" ${sending ? 'disabled' : ''}>${verb} ${r.to}${r.to >= max ? ' (all in)' : ''}</button>` : ''}
      </div>${!r && max > s.currentBet ? '<div class="sd-hint">The betting is capped this round: call or fold.</div>' : ''}`;
    }

    const lh = s.lastHand;
    el.querySelector('.sd-last').innerHTML = lh ? `<div class="card sd-lh"><h3>Hand ${lh.hand}</h3>
      ${lh.community ? `<div class="sd-potline">Shared seventh card: ${mini([lh.community])}</div>` : ''}
      ${lh.pots.map((p, k) => `<div class="sd-potline"><b>${p.winners.map(name).join(' & ')}</b> ${p.winners.length > 1 ? 'split' : 'won'}
        ${lh.pots.length > 1 ? (k ? `side pot ${k}` : 'the main pot') : 'the pot'} of ${p.amount}${p.hand ? ` with ${p.hand.toLowerCase()}` : ' (everyone else folded)'}</div>`).join('')}
      ${Object.entries(lh.shown).map(([i, x]) => `<div class="sd-shown"><span>${name(Number(i))}</span><span class="sd-minis">${mini(x.down, 'sd-wasdown')}${mini(x.up)}</span>
        <span>${x.hand}</span><span class="sd-net ${lh.net[i] > 0 ? 'up' : lh.net[i] < 0 ? 'down' : ''}">${lh.net[i] > 0 ? '+' : ''}${lh.net[i]}</span></div>`).join('')}
      ${!lh.showdown ? Object.entries(lh.net).map(([i, v]) => `<div class="sd-shown"><span>${name(Number(i))}</span><span class="sd-minis">${mini(lh.up?.[i] ?? [])}</span><span></span>
        <span class="sd-net ${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${v > 0 ? '+' : ''}${v}</span></div>`).join('') : ''}
      <details><summary>Betting</summary><ol class="sd-log">${lh.log.map((l) => l.type === 'street' ? `<li class="st">${STREET_NAME[l.street]}</li>`
        : l.type === 'ante' ? `<li class="st">${STREET_NAME[3]} (ante ${l.amount})</li>`
        : l.type === 'community' ? '<li>Not enough cards left: one shared card for seventh street</li>'
        : `<li>${moveText(name(l.seat), l)}</li>`).join('')}</ol></details>
      </div>` : '';
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
