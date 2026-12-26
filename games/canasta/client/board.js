// Canasta UI: each side's melds, red threes and score; the stock and the discard pile (top card, size, frozen);
// your hand grouped by rank. Tap cards to select them, then Meld, Take pile or Discard. "Set aside" keeps a
// group ready so several melds can go down at once (for a first meld); tapping one of your side's melds adds
// the selected cards to it.
import { RANKS, isWild, isJoker, isBlackThree, face, cardValue, sumValues, sideOf, seatsOf, sidesOf, meldInfo,
  canastaCount, canastasNeeded, minimumFor, sideMelded, frozenFor, RANK_NAME, drawCount } from '../rules.js';
import { plateHtml, esc } from '../../_lib/hand-ui.js';
import { cardHtml } from '../../_lib/cards-ui.js';

const RANK_LABEL = { T: '10', X: 'Joker', 3: '3' };
const card = (c, cls = '', attrs = '') => (isJoker(c)
  ? `<span class="pc black cn-joker ${cls}" ${attrs} aria-label="${cls.includes('mini') ? '★' : 'Joker'}"><b>★</b><i>J</i><em>★</em></span>`
  : cardHtml(face(c), { cls, attrs }));
const mini = (cards) => cards.map((c) => card(c, 'mini')).join('');
const ORDER = [...RANKS, '3', '2', 'X'];
const groupKey = (c) => (isJoker(c) ? 'X' : c[0]);

export function mount(el, { act }) {
  el.innerHTML = `<div class="ct cn"><div class="cn-sides"></div><div class="cn-centre felt"></div><div class="ct-msg"></div>
    <div class="cn-staged"></div><div class="cn-hand"></div><div class="ct-controls"></div><div class="ct-scores"></div></div>`;
  let table = null, sending = false;
  let sel = new Set();
  let staged = []; // arrays of cards set aside as groups

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    const r = await act(a);
    sending = false;
    if (r?.ok) { sel = new Set(); staged = []; }
    draw();
  }

  const groupsToSend = () => [...staged.map((cards) => ({ cards })), ...(sel.size ? [{ cards: [...sel] }] : [])];

  el.addEventListener('click', (e) => {
    if (!table || table.status !== 'playing') return;
    const s = table.view, me = table.yourSeat;
    if (me < 0 || s.turn !== me) return;
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'draw') return send({ type: 'draw' });
    if (a === 'take') return send({ type: 'take', cards: [...sel], melds: staged.map((cards) => ({ cards })) });
    if (a === 'meld') return send({ type: 'meld', melds: groupsToSend() });
    if (a === 'discard' && sel.size === 1) return send({ type: 'discard', card: [...sel][0] });
    if (a === 'stage' && sel.size) { staged.push([...sel]); sel = new Set(); return draw(); }
    if (a === 'clear') { sel = new Set(); staged = []; return draw(); }
    const m = e.target.closest('[data-meld]');
    if (m && s.phase === 'play' && sel.size) return send({ type: 'meld', cards: [...sel], rank: m.dataset.meld });
    const b = e.target.closest('[data-card]');
    if (b) {
      const c = b.dataset.card;
      if (sel.has(c)) sel.delete(c); else sel.add(c);
      draw();
    }
  });

  function update(t) {
    table = t;
    const mine = t.view.hands?.[t.yourSeat];
    const has = new Set(Array.isArray(mine) ? mine : []);
    sel = new Set([...sel].filter((c) => has.has(c)));
    staged = staged.map((g) => g.filter((c) => has.has(c) && !sel.has(c))).filter((g) => g.length);
    if (t.view.turn !== t.yourSeat) { sel = new Set(); staged = []; }
    draw();
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat;
    const myTurn = table.status === 'playing' && s.turn === me && me >= 0;
    const name = (i) => esc(table.seats[i]?.name);
    const k = sidesOf(s.players);
    const mySide = me >= 0 ? sideOf(s, me) : -1;
    const sideName = (x) => seatsOf(s, x).map(name).join(' &amp; ');
    const sideOrder = [...Array(k).keys()].sort((a, b) => (b === mySide) - (a === mySide));

    // Each side: players, red threes, melds.
    el.querySelector('.cn-sides').innerHTML = sideOrder.map((x) => {
      const melds = s.melds[x];
      const mine = x === mySide;
      const plates = seatsOf(s, x).map((i) => plateHtml(table, i, ` · ${s.handCounts[i]} cards${s.dealer === i ? ' · D' : ''}${s.resigned[i] ? ' · auto' : ''}`)).join('');
      const reds = s.redThrees[x].length ? `<span class="cn-reds" title="red threes">${mini(s.redThrees[x])}</span>` : '';
      const meldHtml = melds.length ? melds.map((m) => {
        const info = meldInfo(m);
        const tag = info.canasta ? `<b class="cn-can ${info.kind}">${info.kind} canasta</b>` : `${m.cards.length}`;
        const canAdd = mine && myTurn && s.phase === 'play' && sel.size;
        return `<button class="cn-meld ${info.canasta ? 'done' : ''} ${canAdd ? 'can' : ''}" data-meld="${m.rank}" ${canAdd ? '' : 'tabindex="-1"'}>
          <span class="cn-mcards">${mini(m.cards.slice(0, 8))}${m.cards.length > 8 ? `<i>+${m.cards.length - 8}</i>` : ''}</span><small>${RANK_NAME[m.rank]} · ${tag}</small></button>`;
      }).join('') : `<span class="muted small">No melds yet · first meld needs ${s.minimums[x]}</span>`;
      return `<div class="cn-side ${mine ? 'mine' : ''}">
        <div class="cn-sidehead">${plates}${reds}<span class="cn-score">${s.scores[x]}</span></div>
        <div class="cn-melds">${meldHtml}</div></div>`;
    }).join('');

    // Centre: stock and pile.
    const top = s.pileTop;
    const frozenMe = mySide >= 0 && s.phase !== 'over' ? frozenFor(s, mySide) : s.pileFrozen;
    const blocked = top && (isBlackThree(top) || isWild(top));
    el.querySelector('.cn-centre').innerHTML = `
      <button class="cn-stock" data-a="draw" ${myTurn && s.phase === 'draw' && !sending ? '' : 'disabled'} title="Draw from the stock">${cardHtml(null)}<span>${s.stockLeft}</span></button>
      <button class="cn-pile ${s.pileFrozen ? 'frozen' : ''}" data-a="take" ${myTurn && s.phase === 'draw' && top && !blocked && !sending ? '' : 'disabled'} title="Take the discard pile">
        ${top ? card(top) : '<span class="cn-empty">empty</span>'}<span>${s.pileSize}</span></button>
      <div class="cn-pileinfo">${s.phase === 'over' ? 'Game over' : `Hand ${s.hand}`}
        ${s.pileFrozen ? '<div class="cn-frozen">❄ pile frozen</div>' : mySide >= 0 && frozenMe ? '<div class="cn-frozen soft">frozen for you until your side melds</div>' : ''}
        ${top && isBlackThree(top) ? '<div class="small">black three: blocked</div>' : ''}</div>`;

    // Staged groups.
    el.querySelector('.cn-staged').innerHTML = myTurn && staged.length ? `<div class="cn-stagebox"><small>Set aside to meld together:</small>
      ${staged.map((g) => `<span class="cn-sg">${mini(g)}</span>`).join('')} <span class="small">(${staged.reduce((a, g) => a + sumValues(g), 0)})</span></div>` : '';

    // Your hand, grouped by rank.
    const hand = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    const stagedSet = new Set(staged.flat());
    let hh = '';
    if (hand) {
      const groups = new Map();
      for (const c of hand) if (!stagedSet.has(c)) groups.set(groupKey(c), [...(groups.get(groupKey(c)) ?? []), c]);
      const keys = [...groups.keys()].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
      hh = `<div class="cn-groups">${keys.map((key) => {
        const cs = groups.get(key).sort();
        const label = key === 'X' ? 'jokers' : key === '2' ? 'wild 2s' : key === '3' ? 'black 3s' : RANK_LABEL[key] ?? key;
        return `<div class="cn-group ${key === 'X' || key === '2' ? 'wild' : ''}"><small>${label}${cs.length > 1 ? ` ×${cs.length}` : ''}</small>
          <div class="cn-fan">${cs.map((c) => `<button class="hand-card can ${sel.has(c) ? 'picked' : ''}" data-card="${c}">${card(c)}</button>`).join('')}</div></div>`;
      }).join('')}</div>`;
    }
    el.querySelector('.cn-hand').innerHTML = hh;

    // Message and controls.
    let msg, ctl = '';
    const dis = sending ? 'disabled' : '';
    const selVal = sumValues([...sel]);
    const need = mySide >= 0 && !sideMelded(s, mySide) ? minimumFor(s.scores[mySide]) : 0;
    const canNote = mySide >= 0 ? `Your side has ${canastaCount(s.melds[mySide])} of ${canastasNeeded(s)} canasta${canastasNeeded(s) > 1 ? 's' : ''} needed to go out.` : '';
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn && s.phase === 'draw') {
      const n = drawCount(s);
      msg = `<b>Your turn.</b> Draw ${n === 2 ? 'two cards' : 'a card'}, or select the cards to meld with the pile's top card and tap <b>Take pile</b>.`;
      if (top && !blocked) msg += frozenMe ? ` The pile is frozen: you need two natural ${RANK_NAME[top[0]] ?? ''}${need ? `, and your first meld must count ${need} (set aside extra groups if needed)` : ''}.`
        : ` You can add the top card to your ${RANK_NAME[top[0]] ?? ''} meld, or meld it with two matching cards (or one and a wild).`;
      ctl = `<button class="btn primary" data-a="draw" ${dis}>Draw</button>
        <button class="btn" data-a="take" ${top && !blocked && !sending ? '' : 'disabled'}>Take pile${sel.size ? ` with ${sel.size}` : ''}</button>
        ${sel.size ? `<button class="btn ghost" data-a="stage" ${dis}>Set aside</button>` : ''}
        ${sel.size || staged.length ? `<button class="btn ghost" data-a="clear" ${dis}>Clear</button>` : ''}`;
    } else if (myTurn) {
      msg = '<b>Your turn.</b> Select cards to meld (or tap one of your melds to add them), then select one card to discard.';
      if (need) msg += ` Your side's first meld must count at least <b>${need}</b>${staged.length || sel.size ? ` (selected: ${selVal + staged.reduce((a, g) => a + sumValues(g), 0)})` : ''}.`;
      msg += ` <span class="small muted">${canNote}</span>`;
      const total = sel.size + staged.length;
      ctl = `<button class="btn primary" data-a="meld" ${total && !sending ? '' : 'disabled'}>Meld${staged.length ? ` ${staged.length + (sel.size ? 1 : 0)} groups` : ''}</button>
        <button class="btn" data-a="discard" ${sel.size === 1 && !staged.length && !sending ? '' : 'disabled'}>Discard</button>
        <button class="btn ghost" data-a="stage" ${sel.size && !sending ? '' : 'disabled'}>Set aside</button>
        ${total ? `<button class="btn ghost" data-a="clear" ${dis}>Clear</button>` : ''}`;
    } else {
      msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
      if (canNote) msg += ` <span class="small muted">${canNote}</span>`;
    }
    const L = s.last;
    if (L && s.phase !== 'over') {
      const who = L.seat === me ? 'You' : name(L.seat);
      const what = L.type === 'draw' ? `drew ${L.count === 2 ? 'two cards' : 'a card'}${L.redThrees?.length ? ` and laid down ${mini(L.redThrees)}` : ''}`
        : L.type === 'take' ? `took the pile (${L.count} cards) with ${mini([L.card])}`
          : L.type === 'meld' ? `melded ${mini(L.cards)}`
            : L.type === 'discard' ? `discarded ${mini([L.card])}${isWild(L.card) ? ' (pile frozen)' : ''}`
              : L.type === 'resign' ? 'left the game' : '';
      if (what) msg = `<span class="small">${who} ${what}.</span> ` + msg;
    }
    el.querySelector('.ct-msg').innerHTML = msg;
    el.querySelector('.ct-controls').innerHTML = ctl;

    // Scores and the last hand.
    const lh = s.lastHand;
    let last = '';
    if (lh) {
      const outWho = lh.outSeat === null ? 'Nobody went out (the stock ran out).' : `${name(lh.outSeat)} went out${lh.concealed ? ' concealed' : ''}.`;
      last = `<h3>Hand ${lh.hand}</h3><p class="small">${outWho}</p><table class="scoretable">
        <tr><th></th>${[...Array(k).keys()].map((x) => `<th>${sideName(x)}</th>`).join('')}</tr>
        ${[['Melded cards', 'meld'], ['Canastas', 'bonus'], ['Red threes', 'red'], ['Going out', 'out']].map(([l, f]) => `<tr><td>${l}</td>${lh.sides.map((x) => `<td>${x[f]}</td>`).join('')}</tr>`).join('')}
        <tr><td>Left in hand</td>${lh.sides.map((x) => `<td>−${x.inHand}</td>`).join('')}</tr>
        <tr class="total"><td>Hand total</td>${lh.sides.map((x) => `<td>${x.total}</td>`).join('')}</tr></table>`;
    }
    el.querySelector('.ct-scores').innerHTML = `<div class="card">${last}<table class="scoretable">
      <tr><th>${s.target ? `Play to ${s.target}` : 'One hand'}</th>${[...Array(k).keys()].map((x) => `<th>${sideName(x)}</th>`).join('')}</tr>
      ${s.history.map((h) => `<tr><td>Hand ${h.hand}</td>${h.totals.map((t) => `<td>${t}</td>`).join('')}</tr>`).join('')}
      <tr class="total"><td>Score</td>${s.scores.map((x) => `<td>${x}</td>`).join('')}</tr></table>
      <p class="small muted">Values: joker 50 · 2, A 20 · K–8 10 · 7–4, black 3 5. Canasta: natural 500, mixed 300.</p></div>`;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
