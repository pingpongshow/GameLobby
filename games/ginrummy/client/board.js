// Gin Rummy UI: the opponent on top, the stock and discard pile in the middle, your hand below grouped
// into melds and deadwood (or sorted by suit or rank), with the deadwood count kept up to date.
import { bestMelds, deadwoodOf, rankIdx, GAME_BONUS, BOX_BONUS } from '../rules.js';
import { plateHtml, backsHtml, esc } from '../../_lib/hand-ui.js';
import { cardHtml } from '../../_lib/cards-ui.js';

const SUIT_ORDER = { c: 0, d: 1, s: 2, h: 3 };
const bySuit = (a, b) => SUIT_ORDER[a[1]] - SUIT_ORDER[b[1]] || rankIdx(a) - rankIdx(b);
const byRank = (a, b) => rankIdx(a) - rankIdx(b) || SUIT_ORDER[a[1]] - SUIT_ORDER[b[1]];
const SORTS = { melds: 'Melds', suit: 'Suit', rank: 'Rank' };
const mini = (cards, cls = '') => cards.map((c) => cardHtml(c, { cls: `mini ${cls}` })).join('');

export function mount(el, { act }) {
  el.innerHTML = `<div class="ct gr"><div class="ct-table"></div><div class="ct-msg"></div><div class="gr-hand"></div><div class="ct-controls"></div><div class="ct-scores"></div></div>`;
  let table = null, sending = false, picked = null, sort = 'melds';

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    const r = await act(a);
    sending = false;
    if (r?.ok) picked = null;
    draw();
  }

  el.addEventListener('click', (e) => {
    const so = e.target.closest('[data-sort]');
    if (so) { sort = so.dataset.sort; return draw(); }
    if (!table || table.status !== 'playing') return;
    const s = table.view, me = table.yourSeat;
    if (s.turn !== me) return;
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'take') return send({ type: 'draw', from: 'discard' });
    if (a === 'stock') return send({ type: 'draw', from: 'stock' });
    if (a === 'pass') return send({ type: 'pass' });
    if (a === 'discard' && picked) return send({ type: 'discard', card: picked });
    if (a === 'knock' && picked) return send({ type: 'knock', card: picked });
    const b = e.target.closest('[data-card]');
    if (b && s.phase === 'discard' && b.dataset.card !== s.taken) { picked = picked === b.dataset.card ? null : b.dataset.card; draw(); }
  });

  function update(t) {
    table = t;
    const mine = t.view.hands?.[t.yourSeat];
    if (!Array.isArray(mine) || !mine.includes(picked) || t.view.phase !== 'discard') picked = null;
    draw();
  }

  function handGroups(hand) {
    if (sort === 'suit') return [{ cards: [...hand].sort(bySuit) }];
    if (sort === 'rank') return [{ cards: [...hand].sort(byRank) }];
    const b = bestMelds(hand);
    return [...b.melds.map((m) => ({ cards: m, meld: true })), { cards: [...b.dead].sort(byRank), dead: true }].filter((g) => g.cards.length);
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat, opp = me === 1 ? 0 : 1, mineSeat = me === 1 ? 1 : 0;
    const myTurn = table.status === 'playing' && s.turn === me;
    const name = (i) => esc(table.seats[i]?.name);
    const count = (i) => (Array.isArray(s.hands[i]) ? s.hands[i].length : s.hands[i]);
    const top = s.discard.at(-1);
    const canTake = myTurn && (s.phase === 'offer' || (s.phase === 'draw' && !s.stockOnly)) && top;
    const canStock = myTurn && s.phase === 'draw';
    const scoreTag = (i) => ` · ${s.scores[i]} pts${s.dealer === i ? ' · dealer' : ''}`;

    el.querySelector('.ct-table').innerHTML = `<div class="felt gr-felt">
      <div class="gr-opp">${s.phase === 'over' && Array.isArray(s.hands[opp]) ? `<div class="pc-row gr-reveal">${mini(s.hands[opp])}</div>` : backsHtml(count(opp))}${plateHtml(table, opp, scoreTag(opp))}</div>
      <div class="gr-mid">
        <button class="gr-stock" data-a="stock" ${canStock && !sending ? '' : 'disabled'} title="Draw from the stock">${cardHtml(null)}<span>${s.stockLeft}</span></button>
        <button class="gr-pile" data-a="take" ${canTake && !sending ? '' : 'disabled'} title="Take the top discard">${top ? cardHtml(top) : '<span class="gr-empty">empty</span>'}<span>${s.discard.length}</span></button>
        <div class="tt-info">${s.phase === 'over' ? 'Game over' : `Hand ${s.hand} · ${s.phase === 'offer' ? 'upcard offer' : `${s.stockLeft} in stock`}`}</div>
      </div>
      <div class="gr-me">${plateHtml(table, mineSeat, scoreTag(mineSeat))}</div>
    </div>`;

    // Your hand, grouped.
    const hand = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    let handHtml = '';
    if (hand) {
      const discarding = myTurn && s.phase === 'discard';
      const groups = handGroups(hand);
      const btn = (c) => {
        const cls = [picked === c ? 'picked' : '', discarding && c !== s.taken ? 'can' : '', discarding && c === s.taken ? 'dim' : '', c === s.taken ? 'gr-new' : ''].join(' ');
        return `<button class="hand-card ${cls}" data-card="${c}">${cardHtml(c)}</button>`;
      };
      const dw = deadwoodOf(hand);
      let dwText = `Deadwood <b>${dw}</b>`;
      if (hand.length === 11) {
        const best = Math.min(...hand.filter((c) => c !== s.taken).map((c) => deadwoodOf(hand.filter((x) => x !== c))));
        dwText = `Best after a discard: <b>${best}</b> deadwood${best === 0 ? ' (gin!)' : best <= 10 ? ' (you can knock)' : ''}`;
      }
      handHtml = `<div class="gr-handbar"><span>${dwText}</span><span class="gr-sort">Sort: ${Object.entries(SORTS).map(([k, l]) => `<button class="btn small ${sort === k ? 'primary' : 'ghost'}" data-sort="${k}">${l}</button>`).join('')}</span></div>
        <div class="gr-groups">${groups.map((g) => `<div class="gr-group ${g.meld ? 'meld' : ''} ${g.dead ? 'dead' : ''}">${g.meld ? '<small>meld</small>' : g.dead ? '<small>deadwood</small>' : ''}<div class="hand-fan">${g.cards.map(btn).join('')}</div></div>`).join('')}</div>`;
    }
    el.querySelector('.gr-hand').innerHTML = handHtml;

    // Message and controls.
    let msg, ctl = '';
    const topName = top ? `<b>${cardHtml(top, { cls: 'mini' })}</b>` : '';
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn && s.phase === 'offer') {
      msg = `<b>Your turn.</b> Take the upcard ${topName} or pass.`;
      ctl = `<button class="btn primary" data-a="take" ${sending ? 'disabled' : ''}>Take upcard</button><button class="btn ghost" data-a="pass" ${sending ? 'disabled' : ''}>Pass</button>`;
    } else if (myTurn && s.phase === 'draw') {
      msg = s.stockOnly ? '<b>Your turn.</b> Both passed the upcard: draw from the stock.' : '<b>Your turn.</b> Draw from the stock or take the top discard.';
      ctl = `<button class="btn primary" data-a="stock" ${sending ? 'disabled' : ''}>Draw from stock</button>${canTake ? `<button class="btn" data-a="take" ${sending ? 'disabled' : ''}>Take discard</button>` : ''}`;
    } else if (myTurn) {
      const rest = picked ? hand.filter((c) => c !== picked) : null;
      const after = rest ? deadwoodOf(rest) : null;
      msg = picked ? `Discard this card, leaving <b>${after}</b> deadwood${after <= 10 ? `, or ${after === 0 ? 'go gin' : 'knock'}` : ''}.` : '<b>Your turn.</b> Tap a card to discard.';
      if (s.taken) msg += ' <span class="small muted">(not the card you just took)</span>';
      ctl = `<button class="btn" data-a="discard" ${picked && !sending ? '' : 'disabled'}>Discard</button>
        <button class="btn primary" data-a="knock" ${picked && after <= 10 && !sending ? '' : 'disabled'}>${after === 0 ? 'Gin!' : 'Knock'}</button>`;
    } else {
      msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    }
    const L = s.last;
    if (L && L.seat !== me && s.phase !== 'over') {
      const what = L.type === 'draw' ? (L.from === 'discard' ? `took ${cardHtml(L.card, { cls: 'mini' })}` : 'drew from the stock')
        : L.type === 'discard' ? `discarded ${cardHtml(L.card, { cls: 'mini' })}` : L.type === 'pass' ? 'passed the upcard' : L.type === 'knock' ? (L.gin ? 'went gin' : 'knocked') : '';
      if (what) msg = `<span class="small">${name(L.seat)} ${what}.</span> ` + msg;
    }
    el.querySelector('.ct-msg').innerHTML = msg;
    el.querySelector('.ct-controls').innerHTML = ctl;

    // Last hand and scores.
    const lh = s.lastHand;
    let last = '';
    if (lh) {
      if (lh.how === 'draw') last = `<p>Hand ${lh.hand} was a draw: the stock ran down to 2 cards with no knock.</p>`;
      else {
        const k = lh.knocker, d = 1 - k;
        const laid = new Set((lh.laid ?? []).map((x) => x.card));
        const line = (i) => `<div class="gr-show"><span>${name(i)}${i === k ? (lh.how === 'gin' ? ' (gin)' : ' (knocked)') : ''}</span>
          <span class="gr-showcards">${lh.melds[i].map((m) => `<span class="gr-mm">${mini(m)}</span>`).join('')}${lh.dead[i].length ? `<span class="gr-mm dead">${mini(lh.dead[i])}</span>` : ''}${i === d && laid.size ? `<span class="gr-mm laid" title="laid off">${mini([...laid])}</span>` : ''}</span>
          <b>${lh.deadwood[i]}</b></div>`;
        const verdict = lh.how === 'gin' ? `${name(k)} went gin: 25 + ${lh.deadwood[d]} = <b>${lh.points}</b>.`
          : lh.how === 'undercut' ? `Undercut! ${name(d)} scores 25 + ${lh.deadwood[k] - lh.deadwood[d]} = <b>${lh.points}</b>.`
            : `${name(k)} scores ${lh.deadwood[d]} − ${lh.deadwood[k]} = <b>${lh.points}</b>.`;
        last = `<h3>Hand ${lh.hand}</h3>${line(k)}${line(d)}${laid.size ? `<p class="small muted">${name(d)} laid off ${laid.size} card${laid.size === 1 ? '' : 's'} on ${name(k)}'s melds.</p>` : ''}<p>${verdict}</p>`;
      }
    }
    const fin = s.phase === 'over' && s.totals ? `<tr><td>Game bonus + ${BOX_BONUS} per hand won</td>${[0, 1].map((i) => `<td>${s.totals[i] - s.scores[i]}</td>`).join('')}</tr>
      <tr class="total"><td>Final</td>${s.totals.map((x) => `<td>${x}</td>`).join('')}</tr>` : '';
    el.querySelector('.ct-scores').innerHTML = `<div class="card">${last}<table class="scoretable">
      <tr><th>Play to ${s.target}</th>${[0, 1].map((i) => `<th>${name(i)}</th>`).join('')}</tr>
      <tr><td>Hands won</td>${s.handsWon.map((x) => `<td>${x}</td>`).join('')}</tr>
      <tr class="${fin ? '' : 'total'}"><td>Points</td>${s.scores.map((x) => `<td>${x}</td>`).join('')}</tr>${fin}</table>
      <p class="small muted">The winner adds ${GAME_BONUS}; each player adds ${BOX_BONUS} per hand won.</p></div>`;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
