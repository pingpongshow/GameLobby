// Bingo board: the latest ball, your card(s), everyone else's cards in miniature, and the board of called numbers.
import { LETTERS, letterOf, needed, claimable, winningLine } from '../rules.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function mount(el, { act }) {
  el.innerHTML = `<div class="bn">
    <div class="bn-top"><div class="bn-ball"></div><div class="bn-info"><div class="bn-status"></div><div class="bn-btns"></div></div></div>
    <div class="bn-mine"></div>
    <div class="bn-others"></div>
    <div class="bn-called"></div>
  </div>`;
  let table = null, sending = false;

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    await act(a);
    sending = false;
    draw();
  }

  el.addEventListener('click', (e) => {
    if (!table || table.status !== 'playing') return;
    const s = table.view, me = table.yourSeat;
    if (me < 0 || s.resigned[me]) return;
    const cell = e.target.closest('[data-n]');
    if (cell && !s.autoDaub) return send({ type: 'daub', card: Number(cell.dataset.card), nums: [Number(cell.dataset.n)] });
    const b = e.target.closest('button[data-a]');
    if (b) send({ type: b.dataset.a });
  });

  const update = (t) => { table = t; draw(); };

  function cardHtml(s, seat, k, big) {
    const card = s.cards[seat][k], marks = s.daubs[seat][k];
    const called = new Set(s.called);
    const win = s.phase === 'over' && s.winners.includes(seat) ? (winningLine(marks, s.pattern) ?? []) : [];
    const me = table.yourSeat;
    const canDaub = big && seat === me && !s.autoDaub && table.status === 'playing' && !s.resigned[me];
    const latest = s.called[s.called.length - 1];
    const cells = card.map((n, i) => {
      const cls = ['bn-cell', marks[i] ? 'daub' : '', n === 0 ? 'free' : '', win.includes(i) ? 'win' : '', n && n === latest && marks[i] ? 'new' : ''].join(' ');
      const tap = canDaub && n && !marks[i] && called.has(n);
      return `<span class="${cls} ${canDaub && n && !marks[i] ? 'tap' : ''}" ${tap ? `data-n="${n}" data-card="${k}" role="button"` : ''}>${n === 0 ? (big ? 'FREE' : '★') : big ? n : ''}</span>`;
    }).join('');
    return `<div class="bn-card ${big ? 'big' : 'mini'}">${big ? LETTERS.split('').map((l) => `<span class="bn-head">${l}</span>`).join('') : ''}${cells}</div>`;
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat;
    const playing = table.status === 'playing' && s.phase !== 'over';
    const myTurn = playing && s.turn === me;
    const name = (i) => `<b>${esc(table.seats[i]?.name)}</b>`;
    const calledSet = new Set(s.called);
    const latest = s.called[s.called.length - 1];

    el.querySelector('.bn-ball').innerHTML = latest
      ? `<span class="bn-l">${letterOf(latest)}</span><span class="bn-n">${latest}</span>` : '<span class="bn-l">&nbsp;</span><span class="bn-n">?</span>';
    el.querySelector('.bn-ball').classList.toggle('empty', !latest);

    let msg;
    const count = `${s.called.length} called, ${s.left} left.`;
    if (s.phase === 'over') {
      const w = s.winners;
      msg = w.length ? `<b>Bingo!</b> ${w.map(name).join(' & ')} ${w.length > 1 ? 'share the win' : 'wins'}${latest ? ` on ${letterOf(latest)} ${latest}` : ''}.` : 'Game over.';
    } else {
      const caller = s.last?.type === 'call' ? `${name(s.last.seat)} called <b>${letterOf(s.last.n)} ${s.last.n}</b>. ` : '';
      const turn = myTurn ? '<b>Your turn</b> to call the next ball.' : `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'calls next…' : 'to call next…'}`;
      const hint = me >= 0 && !s.resigned[me] && !s.autoDaub ? ' Tap called numbers on your card to daub them.' : '';
      msg = `${caller}${turn}${hint} <span class="muted">${count}</span>${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    }
    el.querySelector('.bn-status').innerHTML = msg;

    let btns = '';
    if (playing && me >= 0 && !s.resigned[me]) {
      if (myTurn) btns += `<button class="btn primary" data-a="call" ${sending ? 'disabled' : ''}>Call next ball</button>`;
      if (!s.autoDaub) btns += `<button class="btn bn-shout" data-a="bingo" ${claimable(s, me) && !sending ? '' : 'disabled'}>Bingo!</button>`;
    }
    el.querySelector('.bn-btns').innerHTML = btns;

    const away = (i) => Math.min(...s.cards[i].map((c) => needed(c, calledSet, s.pattern)));
    el.querySelector('.bn-mine').innerHTML = me >= 0
      ? `<div class="bn-cards">${s.cards[me].map((_, k) => cardHtml(s, me, k, true)).join('')}</div>` : '';

    const others = table.seats.map((seat, i) => i).filter((i) => i !== me);
    el.querySelector('.bn-others').innerHTML = others.map((i) => {
      const seat = table.seats[i];
      const a = away(i);
      return `<div class="bn-other ${playing && s.turn === i ? 'turn' : ''} ${s.resigned[i] ? 'gone' : ''} ${s.winners.includes(i) ? 'won' : ''}">
        <div class="bn-oname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${!seat.online ? ' <i class="off">offline</i>' : ''}</div>
        <div class="bn-minis">${s.cards[i].map((_, k) => cardHtml(s, i, k, false)).join('')}</div>
        <div class="bn-away">${s.resigned[i] ? 'left' : s.winners.includes(i) ? 'Bingo!' : a === 1 ? '<b>needs 1</b>' : `needs ${a}`}</div>
      </div>`;
    }).join('');
    if (me >= 0) el.querySelector('.bn-mine').insertAdjacentHTML('afterbegin',
      `<div class="bn-me ${playing && s.turn === me ? 'turn' : ''}">${name(me)} <i>(you)</i> &middot; ${s.resigned[me] ? 'left' : s.winners.includes(me) ? 'Bingo!' : `needs ${away(me)}`} &middot; ${s.pattern === 'full' ? 'full house' : 'any line'}</div>`);

    el.querySelector('.bn-called').innerHTML = LETTERS.split('').map((l, r) => `<div class="bn-row"><span class="bn-rl">${l}</span>${
      Array.from({ length: 15 }, (_, i) => r * 15 + i + 1).map((n) => `<span class="${calledSet.has(n) ? 'on' : ''} ${n === latest ? 'latest' : ''}">${n}</span>`).join('')}</div>`).join('');
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
