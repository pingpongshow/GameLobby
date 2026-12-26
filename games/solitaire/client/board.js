// Solitaire UI: tap a card to pick it up, tap where it goes. Tap it again (or double-click) to send it home.
import { checkMove, foundationMoves, homeCount, canFound } from '../rules.js';
import { cardHtml } from '../../_lib/cards-ui.js';
import { SUIT_SYMBOL, SUITS } from '../../_lib/cards.js';

export function mount(el, { act, toast }) {
  el.innerHTML = `<div class="sl">
    <div class="sl-bar"><span class="sl-msg"></span><button class="btn small" data-act="auto">Auto</button></div>
    <div class="sl-table">
      <div class="sl-top"><div class="sl-stock" data-pile="stock"></div><div class="sl-waste"></div><div class="sl-gap"></div><div class="sl-founds"></div></div>
      <div class="sl-cols"></div>
    </div>
  </div>`;
  let table = null, sel = null, sending = false;

  async function send(a) {
    if (sending) return false;
    sending = true;
    const r = await act(a);
    sending = false;
    sel = null;
    draw();
    return r.ok;
  }
  const mine = () => table && table.status === 'playing' && table.yourSeat === 0;

  function tryTo(dest) {
    if (!sel) return false;
    const s = table.view;
    const err = checkMove(s, sel.from, sel.count, dest);
    if (err) return false;
    send({ type: 'move', from: sel.from, count: sel.count, to: dest });
    return true;
  }

  el.addEventListener('click', (e) => {
    if (!mine() || sending) return;
    if (e.target.closest('[data-act="auto"]')) return send({ type: 'auto' });
    if (e.target.closest('[data-pile="stock"]')) return send({ type: 'draw' });
    const card = e.target.closest('[data-from]');
    const pile = e.target.closest('[data-pile]');
    if (card) {
      const from = card.dataset.from, count = Number(card.dataset.count);
      if (sel && sel.from === from && sel.count === count) {
        // Tapped the picked-up card again: send it home if it can go.
        if (count === 1 && checkMove(table.view, from, 1, 'f') === null) return send({ type: 'move', from, to: 'f' });
        sel = null; return draw();
      }
      const destPile = from.startsWith('t') ? from : from.startsWith('f') ? 'f' : null;
      if (sel && destPile && tryTo(destPile)) return;
      sel = { from, count };
      return draw();
    }
    if (pile && sel) {
      const p = pile.dataset.pile;
      if (tryTo(p.startsWith('f') ? 'f' : p)) return;
      toast?.(checkMove(table.view, sel.from, sel.count, p.startsWith('f') ? 'f' : p) ?? '');
    }
    sel = null;
    draw();
  });
  el.addEventListener('dblclick', (e) => {
    const card = e.target.closest('[data-from]');
    if (!card || !mine() || card.dataset.count !== '1') return;
    if (checkMove(table.view, card.dataset.from, 1, 'f') === null) send({ type: 'move', from: card.dataset.from, to: 'f' });
  });

  function update(t) { table = t; draw(); }

  function draw() {
    if (!table?.view) return;
    const s = table.view;
    const isSel = (from, count) => sel && sel.from === from && sel.count === count;
    const inSel = (from, k, len) => sel && sel.from === from && k >= len - sel.count;

    el.querySelector('.sl-stock').innerHTML = s.stockLeft ? `${cardHtml(null)}<span class="sl-n">${s.stockLeft}</span>` : `<span class="sl-empty">${s.waste.length ? '↻' : ''}</span>`;
    const fan = s.waste.slice(-(s.draw === 3 ? 3 : 1));
    el.querySelector('.sl-waste').innerHTML = fan.map((c, k) => {
      const top = k === fan.length - 1;
      return `<div class="sl-wcard" style="left:${k * 28}%">${cardHtml(c, { cls: `${top && isSel('waste', 1) ? 'sel' : ''}`, attrs: top ? 'data-from="waste" data-count="1"' : '' })}</div>`;
    }).join('');
    el.querySelector('.sl-founds').innerHTML = s.foundations.map((f, i) => `<div class="sl-found" data-pile="f${i}">
      ${f.length ? cardHtml(f.at(-1), { cls: isSel(`f${i}`, 1) ? 'sel' : '', attrs: `data-from="f${i}" data-count="1"` }) : `<span class="sl-suit ${i === 1 || i === 2 ? 'red' : ''}">${SUIT_SYMBOL[SUITS[i]]}</span>`}</div>`).join('');

    el.querySelector('.sl-cols').innerHTML = s.tableau.map((col, i) => {
      let out = '', y = 0;
      for (let k = 0; k < col.down; k++) { out += `<div class="sl-c" style="top:calc(var(--cw) * ${y})">${cardHtml(null)}</div>`; y += 0.16; }
      col.up.forEach((c, k) => {
        const count = col.up.length - k;
        const hint = sel === null && k === col.up.length - 1 && canFound(s, c);
        out += `<div class="sl-c" style="top:calc(var(--cw) * ${y})">${cardHtml(c, { cls: `${inSel(`t${i}`, k, col.up.length) ? 'sel' : ''} ${hint ? 'hint' : ''}`, attrs: `data-from="t${i}" data-count="${count}"` })}</div>`;
        y += 0.36;
      });
      return `<div class="sl-col" data-pile="t${i}" style="--h:${y + 1.4}">${out || '<span class="sl-slot"></span>'}</div>`;
    }).join('');

    const home = homeCount(s);
    const msg = s.phase === 'over' ? (home === 52 ? `<b>Solved in ${s.moves} moves!</b>` : `Game over: ${home} of 52 cards home.`)
      : `${home} of 52 home · ${s.moves} moves${s.recycles ? ` · ${s.recycles} pass${s.recycles > 1 ? 'es' : ''} through the stock` : ''}${table.yourSeat !== 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.sl-msg').innerHTML = msg;
    el.querySelector('[data-act="auto"]').disabled = !mine() || !foundationMoves(s).length;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
