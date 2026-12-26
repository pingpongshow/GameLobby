// Bridge table UI: a compass with you at the bottom, the auction (or the trick) in the middle, dummy face up
// in its seat once the opening lead is made, a bidding box, and the Chicago score sheet.
import { playable, legalCalls, team, resultLabel, SEAT_LETTERS, STRAIN_SYMBOL, auctionInfo } from '../rules.js';
import { esc, handHtml, seatSpots, plateHtml } from '../../_lib/hand-ui.js';
import { cardHtml } from '../../_lib/cards-ui.js';
import { rankValue } from '../../_lib/cards.js';

const SUIT_ROWS = ['s', 'h', 'd', 'c'];
const SYM = { s: '♠', h: '♥', d: '♦', c: '♣' };
const RANK = (c) => (c[0] === 'T' ? '10' : c[0]);
const red = (x) => x === 'h' || x === 'd' || x === 'H' || x === 'D';
const SIDE = ['N/S', 'E/W'];

// A call with a coloured suit symbol.
function callHtml(call) {
  if (call === 'P') return '<span class="br-pass">Pass</span>';
  if (call === 'X') return '<b class="br-x">X</b>';
  if (call === 'XX') return '<b class="br-x">XX</b>';
  return `${call[0]}<span class="${red(call[1]) ? 'br-red' : ''}">${STRAIN_SYMBOL[call[1]]}</span>`;
}
const contractHtml = (c) => (c ? `${c.level}<span class="${red(c.strain) ? 'br-red' : ''}">${STRAIN_SYMBOL[c.strain]}</span>${c.doubled === 2 ? 'XX' : c.doubled ? 'X' : ''}` : 'Passed out');

// A hand laid out in suit rows (dummy, and the previous deal).
// mk: tag the cards for /motion.js (dummy only), so a card played from dummy slides to the trick.
function rowsHtml(cards, can = null, mk = false) {
  return `<div class="br-rows">${SUIT_ROWS.map((x) => {
    const cs = cards.filter((c) => c[1] === x).sort((a, b) => rankValue(b) - rankValue(a));
    return `<div class="br-row"><span class="br-sym ${red(x) ? 'br-red' : ''}">${SYM[x]}</span>${cs.length ? cs.map((c) => {
      const k = mk ? ` data-mk="c:${c}"` : '';
      if (!can) return `<span class="br-rk"${k}>${RANK(c)}</span>`;
      const okc = can.has(c);
      return `<button class="br-rk br-dc ${okc ? 'can' : 'dim'}"${k} data-card="${c}" ${okc ? '' : 'tabindex="-1"'} aria-label="${RANK(c)}${SYM[x]}">${RANK(c)}</button>`;
    }).join('') : '<span class="br-void">–</span>'}</div>`;
  }).join('')}</div>`;
}

function auctionHtml(s, me) {
  const cells = [];
  for (let i = 0; i < s.dealer; i++) cells.push('<td></td>');
  for (const a of s.auction) cells.push(`<td>${callHtml(a.call)}</td>`);
  if (s.phase === 'auction') cells.push('<td class="br-now">?</td>');
  while (cells.length % 4) cells.push('<td></td>');
  const rows = [];
  for (let i = 0; i < cells.length; i += 4) rows.push(`<tr>${cells.slice(i, i + 4).join('')}</tr>`);
  return `<table class="br-auc"><tr>${[0, 1, 2, 3].map((i) => `<th class="${s.vul[team(i)] ? 'vul' : ''} ${i === me ? 'me' : ''}">${SEAT_LETTERS[i]}</th>`).join('')}</tr>${rows.join('')}</table>`;
}

export function mount(el, { act }) {
  el.innerHTML = `<div class="ct br"><div class="br-bar"></div><div class="br-table"></div><div class="ct-msg"></div>
    <div class="br-bidbox"></div><div class="ct-hand"></div><div class="br-lower"></div></div>`;
  let table = null, sending = false, level = null, auctionLen = -1, showLast = false;

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    await act(a);
    sending = false; level = null; showLast = false; draw();
  }

  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-lasttrick]')) { showLast = !showLast; draw(); return; }
    if (!table || table.status !== 'playing') return;
    const s = table.view, me = table.yourSeat;
    if (s.turn !== me || sending) return;
    const lv = e.target.closest('[data-level]');
    if (lv && !lv.disabled) { level = Number(lv.dataset.level); draw(); return; }
    const st = e.target.closest('[data-strain]');
    if (st && !st.disabled && level) return send({ type: 'bid', level, strain: st.dataset.strain });
    const cl = e.target.closest('[data-call]');
    if (cl && !cl.disabled) return send({ type: cl.dataset.call });
    const b = e.target.closest('[data-card]');
    if (b && s.phase === 'play' && playable(s, me).includes(b.dataset.card)) send({ type: 'play', card: b.dataset.card });
  });

  function update(t) {
    table = t;
    if (t.view && t.view.auction.length !== auctionLen) { auctionLen = t.view.auction.length; level = null; }
    draw();
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat;
    const playing = table.status === 'playing' && s.phase !== 'over';
    const myTurn = playing && s.turn === me;
    const name = (i) => esc(table.seats[i]?.name);
    const who = (i) => `${name(i)} (${SEAT_LETTERS[i]})`;
    const c = s.contract;
    const decl = c?.declarer ?? null;
    const dummy = s.phase === 'play' ? s.dummy : null;
    const can = myTurn && s.phase === 'play' ? new Set(playable(s, me)) : null;

    // Status bar.
    const vul = s.vul[0] && s.vul[1] ? 'Both' : s.vul[0] ? 'N/S' : s.vul[1] ? 'E/W' : 'None';
    let bar = `<span>Deal <b>${s.dealNo}</b> of ${s.deals}</span><span>Dealer ${SEAT_LETTERS[s.dealer]}</span><span class="br-vul ${vul === 'None' ? '' : 'on'}">Vulnerable: ${vul}</span>`;
    if (s.phase === 'play' && c) {
      const need = 6 + c.level;
      bar += `<span>Contract <b>${contractHtml(c)}</b> by ${who(decl)}</span><span>Tricks: ${SIDE[team(decl)]} <b>${s.won[team(decl)]}</b>/${need} · ${SIDE[1 - team(decl)]} <b>${s.won[1 - team(decl)]}</b></span>`;
    }
    if (s.phase === 'over') bar = `<span>Game over after ${s.history.length} deals</span>`;
    el.querySelector('.br-bar').innerHTML = bar;

    // Compass.
    const spots = seatSpots(4, me);
    const plate = (i) => {
      let x = ` <span class="br-tag">${SEAT_LETTERS[i]}</span>`;
      if (s.vul[team(i)]) x += ' <span class="br-tag v">vul</span>';
      if (s.dealer === i && s.phase === 'auction') x += ' <span class="br-tag">dealer</span>';
      if (s.phase === 'play' && i === decl) x += ' <span class="br-tag d">declarer</span>';
      if (i === dummy) x += ' <span class="br-tag">dummy</span>';
      if (s.resigned[i]) x += ' · auto';
      return x;
    };
    const exposed = !!s.dummyCards;
    const seatHtml = (i) => {
      let cards = '';
      if (i === dummy && exposed && i !== me) {
        const tappable = myTurn && s.toPlay === dummy;
        cards = rowsHtml(s.dummyCards, tappable ? can : null, true);
      } else if (i !== me) {
        const n = typeof s.hands[i] === 'number' ? s.hands[i] : s.hands[i]?.length ?? 0;
        cards = `<div class="backs">${Array.from({ length: n }, () => cardHtml(null)).join('')}</div>`;
      }
      const toPlayHere = playing && s.phase === 'play' && s.toPlay === i;
      return `<div class="tt-seat ${toPlayHere ? 'br-onplay' : ''}">${cards}${plateHtml(table, i, plate(i))}</div>`;
    };
    const at = (where) => [0, 1, 2, 3].filter((i) => spots[i] === where).map(seatHtml).join('');
    let mid;
    if (s.phase === 'auction' || (s.phase === 'over')) {
      mid = `<div class="br-midauc">${s.phase === 'over' ? '<b>Game over</b>' : auctionHtml(s, me)}</div>`;
    } else {
      const old = !s.trick.length || showLast;
      const showing = old ? s.lastTrick?.cards ?? [] : s.trick;
      const winner = old ? s.lastTrick?.winner : null;
      mid = `<div class="tt-trick ${old ? 'old' : ''}">${showing.map((p) => cardHtml(p.card, { cls: `at-${spots[p.seat]} ${p.seat === winner ? 'win' : ''}`, from: spots[p.seat] })).join('')}</div>
        <div class="tt-info">${showLast && s.trick.length ? 'Last trick' : `Trick ${Math.min(s.trickNo + 1, 13)} of 13`}${s.lastTrick && s.trick.length ? ` · <button class="br-link" data-lasttrick>${showLast ? 'back to this trick' : 'last trick'}</button>` : ''}</div>`;
    }
    el.querySelector('.br-table').innerHTML = `<div class="tt felt br-tt">
      <div class="tt-top">${at('top')}</div><div class="tt-left">${at('left')}</div>
      <div class="tt-mid">${mid}</div>
      <div class="tt-right">${at('right')}</div><div class="tt-bottom">${at('bottom')}</div></div>`;

    // Message.
    let msg = '';
    const L = s.last;
    if (L && L.type === 'call') msg += `<span class="small">${who(L.seat)}: ${callHtml(L.call)}.</span> `;
    if (L && L.type === 'play') msg += `<span class="small">${who(L.seat)}${L.by !== undefined && L.by !== L.seat ? ` (played by ${name(L.by)})` : ''} played ${RANK(L.card)}<span class="${red(L.card[1]) ? 'br-red' : ''}">${SYM[L.card[1]]}</span>${L.trickWinner !== undefined ? ` · ${who(L.trickWinner)} won the trick` : ''}.</span> `;
    if (L && L.type === 'resign') msg += `<span class="small">${name(L.seat)} left; the computer plays that seat.</span> `;
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn && s.phase === 'auction') {
      const lb = auctionInfo(s.auction).lastBid;
      msg += `<b>Your call.</b> ${lb ? `The bid to beat is ${callHtml(lb.call)} by ${who(lb.seat)}${team(lb.seat) === team(me) ? ' (your side)' : ''}.` : 'No bids yet.'} Pick a level, then a suit, or pass.`;
    } else if (myTurn) {
      const fromDummy = s.toPlay !== me;
      msg += `<b>${fromDummy ? 'Play a card from dummy' : 'Your turn'}.</b> ${s.trick.length ? 'Follow suit if you can.' : fromDummy ? 'Dummy leads: any card.' : s.trickNo === 0 && !s.played.length ? 'Make the opening lead.' : 'Lead any card.'}`;
    } else if (playing) {
      const actor = s.turn;
      const doing = s.phase === 'auction' ? 'to call' : s.toPlay !== actor ? `to play from dummy` : 'to play';
      msg += `${who(actor)} ${table.seats[actor]?.bot ? 'is thinking…' : doing}`;
      if (me >= 0 && s.phase === 'play' && me === dummy) msg += ' <span class="muted">You are dummy: your partner plays your cards.</span>';
      if (me < 0) msg += ' <span class="muted">(watching)</span>';
    }
    if (!s.auction.length && s.lastDeal && s.phase === 'auction') {
      const ld = s.lastDeal;
      const p = ld.points[0] ? `+${ld.points[0]} N/S` : ld.points[1] ? `+${ld.points[1]} E/W` : '0';
      msg = `<div class="small">Deal ${ld.deal}: ${ld.contract ? `${resultLabel(ld.contract, ld.tricks)} by ${who(ld.contract.declarer)}` : 'passed out'} → ${p}.</div>` + msg;
    }
    el.querySelector('.ct-msg').innerHTML = msg;

    // Bidding box.
    let box = '';
    if (myTurn && s.phase === 'auction') {
      const legal = new Set(legalCalls(s.auction, me));
      const lvOk = (l) => ['C', 'D', 'H', 'S', 'N'].some((x) => legal.has(`${l}${x}`));
      const dis = (b) => (b && !sending ? '' : 'disabled');
      box = `<div class="br-box">
        <div class="br-levels">${[1, 2, 3, 4, 5, 6, 7].map((l) => `<button class="btn br-lv ${level === l ? 'sel' : ''}" data-level="${l}" ${dis(lvOk(l))}>${l}</button>`).join('')}</div>
        <div class="br-strains">${['C', 'D', 'H', 'S', 'N'].map((x) => `<button class="btn br-st ${red(x) ? 'br-red' : ''}" data-strain="${x}" ${dis(level && legal.has(`${level}${x}`))}>${level ?? ''}${STRAIN_SYMBOL[x]}</button>`).join('')}</div>
        <div class="br-calls"><button class="btn primary" data-call="pass" ${dis(true)}>Pass</button>
          <button class="btn br-dbl" data-call="double" ${dis(legal.has('X'))}>Double</button>
          <button class="btn br-dbl" data-call="redouble" ${dis(legal.has('XX'))}>Redouble</button></div></div>`;
    }
    el.querySelector('.br-bidbox').innerHTML = box;

    // Your hand.
    const mine = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    let handTitle = '';
    if (mine && me === dummy && exposed) handTitle = '<div class="small muted br-ht">Your hand is dummy: everyone sees it and your partner plays it.</div>';
    const handCan = myTurn && s.phase === 'play' ? (s.toPlay === me ? can : new Set()) : null;
    el.querySelector('.ct-hand').innerHTML = mine && s.phase !== 'over' ? handTitle + handHtml(mine, { playable: handCan }) : '';

    // Auction (during play), score sheet, previous deal.
    const rows = s.history.map((h) => `<tr><td>${h.deal}</td><td>${SEAT_LETTERS[h.dealer]}${h.vul[0] && h.vul[1] ? ' · both' : h.vul[0] ? ' · N/S' : h.vul[1] ? ' · E/W' : ''}</td>
      <td class="l">${h.contract ? `${contractHtml(h.contract)} ${SEAT_LETTERS[h.contract.declarer]}` : 'Passed out'}</td>
      <td>${h.contract ? (h.tricks - 6 - h.contract.level >= 0 ? (h.tricks - 6 - h.contract.level ? `+${h.tricks - 6 - h.contract.level}` : '=') : h.tricks - 6 - h.contract.level) : ''}</td>
      <td>${h.points[0] || ''}</td><td>${h.points[1] || ''}</td></tr>`).join('');
    const mySide = me >= 0 ? team(me) : -1;
    let lower = '';
    if (s.phase === 'play') lower += `<div class="card br-card"><h3>Auction</h3>${auctionHtml(s, me)}</div>`;
    lower += `<div class="card br-card"><h3>Score sheet</h3><table class="scoretable br-sheet">
      <tr><th>Deal</th><th>Dealer · vul</th><th class="l">Contract</th><th>Result</th><th class="${mySide === 0 ? 'mine' : ''}">N/S</th><th class="${mySide === 1 ? 'mine' : ''}">E/W</th></tr>
      ${rows || '<tr><td colspan="6" class="l muted">No deals finished yet.</td></tr>'}
      <tr class="total"><td colspan="4" class="l">Total</td><td>${s.totals[0]}</td><td>${s.totals[1]}</td></tr></table>
      <p class="small muted">N/S: ${name(0)} &amp; ${name(2)} · E/W: ${name(1)} &amp; ${name(3)}</p></div>`;
    if (s.lastDeal) {
      const ld = s.lastDeal;
      lower += `<details class="card br-card"><summary>Deal ${ld.deal}: all four hands</summary>
        <div class="br-review">${[0, 3, 1, 2].map((i) => `<div class="br-rh br-rh${SEAT_LETTERS[i]}"><b>${who(i)}</b>${rowsHtml(ld.hands[i])}</div>`).join('')}
        <div class="br-rh br-rhC">${auctionHtml({ ...ld, phase: 'done' }, me)}
        <div class="small">${ld.contract ? `${resultLabel(ld.contract, ld.tricks)} by ${who(ld.contract.declarer)}` : 'Passed out'}</div></div></div></details>`;
    }
    el.querySelector('.br-lower').innerHTML = lower;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
