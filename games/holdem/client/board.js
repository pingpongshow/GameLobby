// Texas Hold'em table UI: seats around the felt, the board and pot in the middle, your controls below.
import { legalActions, potTotal } from '../rules.js';
import { cardsHtml } from '../../_lib/cards-ui.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STREET = { preflop: 'Pre-flop', flop: 'Flop', turn: 'Turn', river: 'River' };
const VERB = { fold: 'folds', check: 'checks', call: 'calls', raise: 'raises to', sb: 'posts small blind', bb: 'posts big blind' };

export function mount(el, { act }) {
  el.innerHTML = `<div class="ph">
    <div class="ph-felt"><div class="ph-seats"></div>
      <div class="ph-center"><div class="ph-board"></div><div class="ph-pot"></div><div class="ph-info"></div></div></div>
    <div class="ph-msg"></div>
    <div class="ph-controls"></div>
    <div class="ph-last"></div>
  </div>`;
  let table = null, sending = false, raiseTo = null, key = null;

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    await act(a);
    sending = false; draw();
  }

  el.addEventListener('input', (e) => {
    if (e.target.matches('.ph-slider')) { raiseTo = Number(e.target.value); el.querySelector('.ph-raiseval').textContent = raiseTo; syncRaiseBtn(); }
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]');
    if (!b || !table) return;
    const a = b.dataset.a;
    if (a === 'preset') { raiseTo = Number(b.dataset.to); return draw(); }
    if (a === 'raise') return send({ type: 'raise', to: raiseTo });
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
    if (k !== key) { key = k; raiseTo = null; }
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
    el.querySelector('.ph-seats').innerHTML = table.seats.map((seat, i) => {
      const pos = (i - base + n) % n;
      const ang = Math.PI / 2 + (pos / n) * Math.PI * 2;
      const x = 50 + Math.cos(ang) * 42, y = 50 + Math.sin(ang) * 40;
      const lastAct = [...s.log].reverse().find((l) => l.seat === i && l.type !== 'street');
      const st = s.resigned[i] ? 'left' : s.out[i] ? 'out' : !s.inHand[i] ? '' : s.folded[i] ? 'folded' : s.allIn[i] ? 'all in' : '';
      const cards = s.inHand[i] && !s.folded[i] && s.hole[i] ? cardsHtml(s.hole[i]) : '';
      const badges = [i === s.button ? '<span class="ph-btn">D</span>' : ''].join('');
      return `<div class="ph-seat ${s.toAct === i ? 'turn' : ''} ${s.folded[i] || s.out[i] ? 'dim' : ''} ${i === me ? 'me' : ''}" style="left:${x}%;top:${y}%">
        <div class="ph-cards">${cards}</div>
        <div class="ph-plate">${badges}<b>${seat.bot ? '🤖 ' : ''}${esc(seat.name)}</b>${!seat.online ? ' <i class="off">offline</i>' : ''}
          <span class="chips-badge">${s.chips[i]}</span>${st ? `<span class="ph-st">${st}</span>` : ''}</div>
        ${s.bet[i] ? `<div class="ph-bet">${s.bet[i]}</div>` : lastAct && lastAct.type === 'check' && s.inHand[i] ? '<div class="ph-bet ghost">check</div>' : ''}
      </div>`;
    }).join('');

    el.querySelector('.ph-board').innerHTML = cardsHtml([...s.board, ...Array(5 - s.board.length).fill(null)].map((c) => c), { cls: '' })
      .replaceAll('class="pc back "', 'class="pc slot"');
    el.querySelector('.ph-pot').innerHTML = s.phase === 'play' ? `Pot <b>${potTotal(s)}</b>` : '';
    el.querySelector('.ph-info').textContent = s.phase === 'play' ? `Hand ${s.hand}${s.handsLimit ? ` of ${s.handsLimit}` : ''} · ${STREET[s.street]} · blinds ${s.sb}/${s.bb}` : '';

    let msg;
    const toCall = me >= 0 ? s.currentBet - s.bet[me] : 0;
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn) msg = `<b>Your turn.</b> ${toCall > 0 ? `${toCall} to call.` : 'Nothing to call.'}`;
    else if (me >= 0 && s.out[me]) msg = 'You are out of this game. You can keep watching.';
    else msg = `${name(s.toAct)} ${table.seats[s.toAct]?.bot ? 'is thinking…' : 'to act…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.ph-msg').innerHTML = msg;

    const ctl = el.querySelector('.ph-controls');
    if (!myTurn) ctl.innerHTML = '';
    else {
      const acts = legalActions(s, me);
      const r = acts.find((a) => a.type === 'raise');
      if (r && (raiseTo === null || raiseTo < r.min || raiseTo > r.max)) raiseTo = r.min;
      const pot = potTotal(s);
      const presets = r ? [['Min', r.min], ['½ pot', s.currentBet + Math.round(pot / 2)], ['Pot', s.currentBet + toCall + pot], ['All in', r.max]]
        .filter(([, v]) => v >= r.min && v <= r.max) : [];
      ctl.innerHTML = `<div class="ph-acts">
        <button class="btn" data-a="fold" ${sending ? 'disabled' : ''}>Fold</button>
        ${toCall > 0 ? `<button class="btn primary" data-a="call" ${sending ? 'disabled' : ''}>Call ${Math.min(toCall, s.chips[me])}${toCall >= s.chips[me] ? ' (all in)' : ''}</button>`
          : `<button class="btn primary" data-a="check" ${sending ? 'disabled' : ''}>Check</button>`}
        ${r ? `<button class="btn primary" data-a="raise" ${sending ? 'disabled' : ''}></button>` : ''}
      </div>
      ${r && r.max > r.min ? `<div class="ph-raise"><input class="ph-slider" type="range" min="${r.min}" max="${r.max}" step="${Math.max(1, s.bb / 2)}" value="${raiseTo}">
        <span class="ph-raiseval">${raiseTo}</span>
        ${presets.map(([l, v]) => `<button class="btn ghost small" data-a="preset" data-to="${v}">${l}</button>`).join('')}</div>` : ''}`;
      syncRaiseBtn();
    }

    const lh = s.lastHand;
    el.querySelector('.ph-last').innerHTML = lh ? `<div class="card ph-lh"><h3>Hand ${lh.hand}</h3>
      ${lh.board.length ? `<div class="pc-row ph-small">${cardsHtml(lh.board)}</div>` : ''}
      ${lh.pots.map((p, k) => `<div class="ph-potline"><b>${p.winners.map(name).join(' & ')}</b> ${p.winners.length > 1 ? 'split' : 'won'}
        ${lh.pots.length > 1 ? (k ? `side pot ${k}` : 'the main pot') : 'the pot'} of ${p.amount}${p.hand ? ` with ${p.hand.toLowerCase()}` : ' (everyone else folded)'}</div>`).join('')}
      ${Object.entries(lh.shown).map(([i, x]) => `<div class="ph-shown"><span>${name(Number(i))}</span><span class="pc-row ph-small">${cardsHtml(x.cards)}</span>
        <span>${x.hand}</span><span class="ph-net ${lh.net[i] > 0 ? 'up' : lh.net[i] < 0 ? 'down' : ''}">${lh.net[i] > 0 ? '+' : ''}${lh.net[i]}</span></div>`).join('')}
      <details><summary>Betting</summary><ol class="ph-log">${lh.log.map((l) => l.type === 'street' ? `<li class="st">${STREET[l.street]}</li>`
        : `<li>${name(l.seat)} ${VERB[l.type] ?? l.type}${l.amount !== undefined && l.type !== 'call' ? ` ${l.amount}` : ''}${l.allIn ? ' (all in)' : ''}</li>`).join('')}</ol></details>
      </div>` : '';
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
