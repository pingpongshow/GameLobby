// Dominoes UI: opponents across the top, the line of play snaking across the felt (open ends marked),
// the boneyard, and your hand below. Tap a tile to play it; if it fits both ends, tap the end.
import { ends, fits, playable, canDraw, canPass, activeSeats } from '../rules.js';
import { plateHtml, esc } from '../../_lib/hand-ui.js';
import { tileHtml, tileBacksHtml } from '../../_lib/dominoes-ui.js';
import { pips, handPips } from '../../_lib/dominoes.js';

export function mount(el, { act, toast }) {
  el.innerHTML = `<div class="ct dmg"><div class="dmg-opps"></div><div class="felt dmg-felt"><div class="dmg-line"></div><div class="dmg-info"></div></div>
    <div class="ct-msg"></div><div class="dmg-hand"></div><div class="ct-controls"></div><div class="dmg-scores"></div></div>`;
  let table = null, sending = false, picked = null, lastWidth = 0;

  async function send(a) {
    if (sending) return;
    sending = true; picked = null; draw();
    const r = await act(a);
    if (r && !r.ok && r.error) toast?.(r.error);
    sending = false; draw();
  }

  el.addEventListener('click', (e) => {
    if (!table || table.status !== 'playing' || sending) return;
    const s = table.view, me = table.yourSeat;
    if (s.turn !== me) return;
    if (e.target.closest('[data-a="draw"]')) return send({ type: 'draw' });
    if (e.target.closest('[data-a="pass"]')) return send({ type: 'pass' });
    const end = e.target.closest('[data-end]');
    if (end && picked) {
      const where = fits(s, picked);
      const en = end.dataset.end;
      if (where.includes(en) || (ends(s) && ends(s)[0] === ends(s)[1])) return send({ type: 'play', tile: picked, end: en });
      return;
    }
    const b = e.target.closest('[data-tile]');
    if (!b) return;
    const t = b.dataset.tile;
    if (!playable(s, me).includes(t)) return;
    if (picked === t) { picked = null; return draw(); }
    const where = fits(s, t);
    if (where.length === 1) return send({ type: 'play', tile: t, end: where[0] });
    picked = t; draw();
  });

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    const w = el.querySelector('.dmg-line')?.clientWidth ?? 0;
    if (Math.abs(w - lastWidth) > 4) draw();
  }) : null;
  ro?.observe(el);

  function update(t) { table = t; if (t.view.turn !== t.yourSeat) picked = null; draw(); }

  // Split the line (plus the two end markers) into rows that fit the width; odd rows run right to left.
  function lineHtml(s, myTurn) {
    const box = el.querySelector('.dmg-line');
    const W = Math.max(200, (box.clientWidth || 340) - 16);
    lastWidth = box.clientWidth;
    const dw = Math.max(18, Math.min(30, Math.floor(W / 15)));
    const gap = 3;
    const e = ends(s);
    const fitsPicked = picked ? fits(s, picked) : [];
    const anyEnd = e && e[0] === e[1];
    const slot = (side) => {
      const go = myTurn && picked && (fitsPicked.includes(side) || anyEnd);
      const n = e ? e[side === 'left' ? 0 : 1] : null;
      return { w: dw * 1.5, html: `<button class="dmg-end ${go ? 'go' : ''}" data-end="${side}" ${go ? '' : 'tabindex="-1"'} style="--dw:${dw}px" title="${side} end">
        ${n == null ? '<small>start</small>' : `<b>${n}</b><small>${side}</small>`}</button>` };
    };
    if (!e) return `<div class="dmg-row center">${slot('right').html}</div>`;
    const lastSeat = s.last?.type === 'play' ? s.last : null;
    const items = [slot('left'), ...s.line.map((x, idx) => {
      const dbl = x.a === x.b;
      const isNew = lastSeat && ((lastSeat.end === 'left' && idx === 0) || (lastSeat.end === 'right' && idx === s.line.length - 1)) && x.t === lastSeat.tile;
      return { w: dbl ? dw : dw * 2, x, dbl, isNew };
    }), slot('right')];
    const rows = [];
    let row = [], used = 0;
    for (const it of items) {
      if (row.length && used + it.w + gap > W) { rows.push(row); row = []; used = 0; }
      row.push(it); used += it.w + gap;
    }
    if (row.length) rows.push(row);
    return rows.map((r, ri) => {
      const rev = ri % 2 === 1;
      const cells = (rev ? [...r].reverse() : r).map((it) => {
        if (it.html) return it.html;
        const { x } = it;
        const [lo] = pips(x.t);
        const leftPip = rev ? x.b : x.a;
        return tileHtml(x.t, { dir: it.dbl ? 'v' : 'h', flip: !it.dbl && leftPip !== lo, cls: it.isNew ? 'hint' : '', attrs: `style="--dw:${dw}px"` });
      }).join('');
      return `<div class="dmg-row ${rows.length === 1 ? 'center' : rev ? 'rev' : ''}" style="gap:${gap}px">${cells}</div>`;
    }).join('');
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat, n = s.players;
    const myTurn = table.status === 'playing' && s.turn === me && s.phase === 'play';
    const name = (i) => esc(table.seats[i]?.name);
    const count = (i) => (Array.isArray(s.hands[i]) ? s.hands[i].length : s.hands[i]);
    const order = [...Array(n).keys()].map((k) => ((me >= 0 ? me : 0) + k) % n).filter((i) => i !== me);
    el.querySelector('.dmg-opps').innerHTML = order.map((i) => `<div class="dmg-opp">
      ${s.phase === 'over' && Array.isArray(s.hands[i]) ? `<span class="dmg-reveal">${s.hands[i].map((t) => tileHtml(t, { dir: 'v' })).join('') || '—'}</span>` : tileBacksHtml(count(i))}
      ${plateHtml(table, i, ` · ${count(i)} tile${count(i) === 1 ? '' : 's'}${s.target ? ` · ${s.scores[i]} pts` : ''}${s.resigned[i] ? ' · left' : ''}`)}</div>`).join('');
    el.querySelector('.dmg-line').innerHTML = lineHtml(s, myTurn);
    const e = ends(s);
    el.querySelector('.dmg-info').innerHTML = `${s.phase === 'over' ? 'Game over' : `Hand ${s.hand}`}${e ? ` · ends <b>${e[0]}</b> and <b>${e[1]}</b>` : ''} · ${s.block ? 'block game' : `boneyard <b>${s.boneyardLeft}</b>`}`;

    const mine = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    const can = new Set(myTurn ? playable(s, me) : []);
    const sorted = mine ? [...mine].sort((a, b) => pips(a)[0] - pips(b)[0] || pips(a)[1] - pips(b)[1]) : [];
    el.querySelector('.dmg-hand').innerHTML = mine ? `<div class="dm-hand">${sorted.map((t) => `<button class="${can.has(t) ? 'can' : myTurn ? 'dim' : ''} ${picked === t ? 'picked' : ''}" data-tile="${t}" aria-label="tile ${t}">${tileHtml(t, { dir: 'v' })}</button>`).join('')}</div>
      <div class="dmg-me">${plateHtml(table, me, s.target ? ` · ${s.scores[me]} pts` : '')}</div>` : '';

    const who = (i) => (i === me ? 'You' : name(i));
    let lastTxt = '';
    const L = s.last;
    if (L && s.phase !== 'over') {
      if (L.type === 'play') lastTxt = `${who(L.seat)} played <b>${L.tile.replace('-', '|')}</b>${s.line.length > 1 ? ` on the ${L.end}` : ''}.`;
      else if (L.type === 'draw') lastTxt = `${who(L.seat)} drew from the boneyard.`;
      else if (L.type === 'pass') lastTxt = `${who(L.seat)} passed.`;
      else if (L.type === 'resign') lastTxt = `${who(L.seat)} left the game.`;
      if (s.line.length === 0 && s.lastHand) lastTxt = '';
    }
    let msg;
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn && picked) msg = `<b>Your turn.</b> Tap the end to play <b>${picked.replace('-', '|')}</b> on (or tap the tile again to cancel).`;
    else if (myTurn) {
      if (can.size) msg = `<b>Your turn.</b> ${e ? `Play a tile with a <b>${e[0]}</b>${e[0] !== e[1] ? ` or a <b>${e[1]}</b>` : ''}.` : 'Lead any tile.'}`;
      else if (canDraw(s, me)) msg = '<b>Your turn.</b> Nothing fits: draw from the boneyard.';
      else msg = '<b>Your turn.</b> Nothing fits: pass.';
    } else msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.ct-msg').innerHTML = `${lastTxt ? `<span class="muted">${lastTxt}</span> ` : ''}${msg}`;

    el.querySelector('.ct-controls').innerHTML = myTurn && !s.block && (canDraw(s, me) || !can.size) ? `<button class="btn" data-a="draw" ${canDraw(s, me) && !sending ? '' : 'disabled'}>Draw (${s.boneyardLeft})</button><button class="btn ghost" data-a="pass" ${canPass(s, me) && !sending ? '' : 'disabled'}>Pass</button>`
      : myTurn && canPass(s, me) ? `<button class="btn" data-a="pass" ${sending ? 'disabled' : ''}>Pass</button>` : '';

    const lh = s.lastHand;
    let sc = '';
    if (lh) {
      const how = lh.winner == null ? 'The hand was blocked with a tie for lowest: no score.'
        : `<b>${who(lh.winner)}</b> ${lh.how === 'domino' ? 'dominoed' : 'had the lowest count (blocked)'} and scored ${lh.won}${lh.raw !== lh.won ? ` (${lh.raw} rounded)` : ''}.`;
      const left = activeSeats(s).filter((i) => i !== lh.winner && lh.left[i]?.length).map((i) => `${who(i)}: ${lh.left[i].map((t) => t.replace('-', '|')).join(' ')} (${handPips(lh.left[i])})`).join(' · ');
      sc += `<p>Hand ${lh.hand}: ${how}${left ? ` <span class="muted">${left}</span>` : ''}</p>`;
    }
    if (s.target) sc += `<table class="scoretable"><tr><th>First to ${s.target}</th>${table.seats.map((_, i) => `<th>${name(i)}</th>`).join('')}</tr>
      <tr class="total"><td>Score</td>${s.scores.map((x) => `<td>${x}</td>`).join('')}</tr></table>`;
    el.querySelector('.dmg-scores').innerHTML = sc ? `<div class="card">${sc}</div>` : '';
  }

  return { update, destroy() { ro?.disconnect(); el.innerHTML = ''; } };
}
