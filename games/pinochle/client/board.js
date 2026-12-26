// Pinochle table UI: partners opposite, bids or meld on each name plate, the trick in the middle,
// everyone's meld listed once trumps are named, your hand below.
import { playable, team, partner, minNextBid, meldFor, sortCards, MAX_BID } from '../rules.js';
import { trickTableHtml, esc } from '../../_lib/hand-ui.js';
import { cardHtml } from '../../_lib/cards-ui.js';
import { SUIT_SYMBOL } from '../../_lib/cards.js';

const face = (c) => c.slice(0, 2); // 'As1' -> 'As' for cards-ui
const SUIT_NAME = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
const suitHtml = (x) => `<span class="pn-suit ${x === 'h' || x === 'd' ? 'red' : ''}">${SUIT_SYMBOL[x]}</span>`;
const mini = (cards) => sortCards(cards).map((c) => cardHtml(face(c), { cls: 'mini' })).join('');

export function mount(el, { act }) {
  el.innerHTML = `<div class="ct pn"><div class="ct-table"></div><div class="ct-msg"></div><div class="ct-hand"></div><div class="ct-controls"></div><div class="pn-meld"></div><div class="ct-scores"></div></div>`;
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
    if (bid) return send(bid.dataset.bid === 'pass' ? { type: 'pass' } : { type: 'bid', amount: Number(bid.dataset.bid) });
    const tr = e.target.closest('[data-trump]');
    if (tr) return send({ type: 'trump', suit: tr.dataset.trump });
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
    const fx = (p) => ({ ...p, card: face(p.card) });
    const plate = (i) => {
      let x = ` <span class="pn-team t${team(i)}"></span>`;
      if (s.phase === 'bid') x += s.bids[i] === null ? '' : s.bids[i] === 'pass' ? ' · pass' : ` · bid ${s.bids[i]}`;
      else if (s.meld) x += ` · meld ${s.meld[i].total} · ${s.tricksWon[i]} tr`;
      if (s.declarer === i && s.phase !== 'bid') x += ` · <b>${s.bid}</b>`;
      if (s.dealer === i) x += ' · D';
      if (s.resigned[i]) x += ' · auto';
      return x;
    };
    const info = s.phase === 'over' ? 'Game over'
      : s.phase === 'bid' ? `Hand ${s.hand} · bidding${s.highBid ? ` · high ${s.highBid}` : ''}`
        : s.phase === 'trump' ? `Hand ${s.hand} · ${name(s.declarer)} ${s.stuck ? 'is stuck at' : 'won at'} ${s.bid}`
          : `Hand ${s.hand} · trumps ${suitHtml(s.trump)} · bid ${s.bid} by ${name(s.declarer)} · trick ${Math.min(s.trickNo + 1, 12)} of 12`;
    el.querySelector('.ct-table').innerHTML = trickTableHtml(table, {
      trick: s.trick.map(fx), lastTrick: s.lastTrick ? { ...s.lastTrick, cards: s.lastTrick.cards.map(fx) } : null,
      handCounts: s.hands.map((h) => (Array.isArray(h) ? h.length : h)), seatExtra: plate, info,
    });

    // Your hand.
    const mine = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    const can = myTurn && s.phase === 'play' ? new Set(playable(s, me)) : null;
    el.querySelector('.ct-hand').innerHTML = mine ? `<div class="hand-fan">${sortCards(mine).map((c) => {
      const ok = !can || can.has(c);
      const cls = s.phase === 'play' ? (myTurn && ok ? 'can' : 'dim') : '';
      return `<button class="hand-card ${cls}" data-card="${c}">${cardHtml(face(c))}</button>`;
    }).join('')}</div>` : '';

    // Message and controls.
    let msg, ctl = '';
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn && s.phase === 'bid') {
      const next = minNextBid(s);
      const hi = s.highBidder;
      msg = `<b>Your bid.</b> ${hi === null ? 'No bids yet.' : `${name(hi)}${hi === partner(me) ? ' (your partner)' : ''} has ${s.highBid}.`} Bid at least ${next}, or pass (final).`;
      const steps = [0, 10, 20, 50, 100].map((d) => next + d).filter((v) => v <= MAX_BID);
      ctl = `<button class="btn ghost" data-bid="pass" ${sending ? 'disabled' : ''}>Pass</button>` + steps.map((v, k) => `<button class="btn ${k === 0 ? 'primary' : ''}" data-bid="${v}" ${sending ? 'disabled' : ''}>${v}</button>`).join('');
    } else if (myTurn && s.phase === 'trump') {
      msg = `<b>You ${s.stuck ? 'are stuck with' : 'won the bid at'} ${s.bid}.</b> Name trumps (your meld with each is shown).`;
      ctl = ['s', 'h', 'd', 'c'].map((x) => `<button class="btn pn-trumpbtn" data-trump="${x}" ${sending ? 'disabled' : ''}>${suitHtml(x)} ${SUIT_NAME[x]} · ${meldFor(mine, x).total}</button>`).join('');
    } else if (myTurn) {
      msg = `<b>Your turn.</b> ${s.trick.length ? 'Follow suit and beat the winning card if you can; if void, trump.' : 'Lead any card.'}`;
    } else {
      const doing = s.phase === 'bid' ? 'is bidding…' : s.phase === 'trump' ? 'is naming trumps…' : 'to play…';
      msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : doing}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    }
    if (mine && s.phase === 'bid') msg += `<div class="small muted">Your meld if trumps were: ${['s', 'h', 'd', 'c'].map((x) => `${suitHtml(x)} ${meldFor(mine, x).total}`).join(' · ')}</div>`;
    const L = s.last;
    if (L && L.seat !== me && s.phase !== 'over' && (L.type === 'bid' || L.type === 'pass' || L.type === 'trump')) {
      msg = `<span class="small">${name(L.seat)} ${L.type === 'bid' ? `bid ${L.amount}` : L.type === 'pass' ? 'passed' : `named ${SUIT_NAME[L.suit]} trumps`}.</span> ` + msg;
    }
    el.querySelector('.ct-msg').innerHTML = msg;
    el.querySelector('.ct-controls').innerHTML = ctl;

    // Meld (this hand, or the last one between hands).
    const meld = s.meld ?? s.lastHand?.meld;
    const trump = s.meld ? s.trump : s.lastHand?.trump;
    el.querySelector('.pn-meld').innerHTML = meld ? `<div class="card"><h3>Meld ${s.meld ? '' : `(hand ${s.lastHand.hand})`} · trumps ${suitHtml(trump)}</h3>
      ${[0, 1, 2, 3].map((i) => `<div class="pn-mrow"><span><span class="pn-team t${team(i)}"></span> ${name(i)}</span>
        <span class="pn-items">${meld[i].items.map((it) => `<span class="pn-item">${it.name} ${it.points} <span class="pc-row">${mini(it.cards)}</span></span>`).join('') || '<i class="muted">none</i>'}</span>
        <b>${meld[i].total}</b></div>`).join('')}</div>` : '';

    // Scores.
    const lh = s.lastHand;
    const handLine = lh ? `<p class="small muted">Hand ${lh.hand}: ${name(lh.declarer)} ${lh.stuck ? 'stuck at' : 'bid'} ${lh.bid} in ${SUIT_NAME[lh.trump]} — ${lh.res[team(lh.declarer)].made ? 'made it' : 'set'}.
      ${[0, 1].map((t) => `${teamName(t)}: meld ${lh.res[t].meld}${lh.res[t].lostMeld ? ` (${lh.res[t].lostMeld} lost: no counters)` : ''} + counters ${lh.res[t].points} → ${lh.res[t].score >= 0 ? '+' : ''}${lh.res[t].score}`).join(' · ')}</p>` : '';
    el.querySelector('.ct-scores').innerHTML = `<div class="card"><table class="scoretable">
      <tr><th>Partnerships (to ${s.target})</th><th>This hand</th><th>Score</th></tr>
      ${[0, 1].map((t) => `<tr class="${me >= 0 && team(me) === t ? 'mine' : ''}"><td><span class="pn-team t${t}"></span> ${teamName(t)}</td><td>${s.phase === 'play' ? `${s.points[t]} counted` : '–'}</td><td>${s.teamScores[t]}</td></tr>`).join('')}
      </table>${handLine}</div>`;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
