// Hot Dice board: the rolled dice (tap to choose what to set aside), the dice already set aside, and the scores.
import { scoreSet, canBank } from '../rules.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Pip cells (0-8 in a 3x3 grid) for each face.
const PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const die = (v, cls = '', attrs = '') =>
  `<span class="hd-die ${cls}" ${attrs} aria-label="${v}">${[...Array(9).keys()].map((i) => `<i class="${PIPS[v].includes(i) ? 'on' : ''}"></i>`).join('')}</span>`;
const fmt = (n) => Number(n).toLocaleString('en-US');

export function mount(el, { act }) {
  el.innerHTML = `<div class="hd">
    <div class="hd-players"></div>
    <div class="hd-status"></div>
    <div class="hd-felt">
      <div class="hd-turn"></div>
      <div class="hd-rolled"></div>
      <div class="hd-keptrow"></div>
    </div>
    <div class="hd-btns"></div>
    <ul class="hd-log"></ul>
  </div>`;
  let table = null, sel = new Set(), key = null, sending = false;

  async function send(...actions) {
    if (sending) return;
    sending = true; draw();
    for (const a of actions) { const r = await act(a); if (!r?.ok) break; }
    sending = false; sel = new Set(); draw();
  }

  el.addEventListener('click', (e) => {
    if (!table || sending) return;
    const s = table.view, me = table.yourSeat;
    const myTurn = table.status === 'playing' && s.turn === me;
    const d = e.target.closest('[data-die]');
    if (d && myTurn && s.phase === 'keep') {
      const i = Number(d.dataset.die);
      sel.has(i) ? sel.delete(i) : sel.add(i);
      return draw();
    }
    const b = e.target.closest('button[data-a]');
    if (!b || !myTurn) return;
    const keep = { type: 'keep', dice: [...sel].sort((x, y) => x - y) };
    if (b.dataset.a === 'roll') send({ type: 'roll' });
    else if (b.dataset.a === 'bank') send({ type: 'bank' });
    else if (b.dataset.a === 'keep-roll') send(keep, { type: 'roll' });
    else if (b.dataset.a === 'keep-bank') send(keep, { type: 'bank' });
    else if (b.dataset.a === 'all') {
      // Select every scoring die (the biggest score using the most dice).
      let best = null;
      for (let m = 1; m < 1 << s.dice.length; m++) {
        const idx = s.dice.map((_, i) => i).filter((i) => m & (1 << i));
        const sc = scoreSet(idx.map((i) => s.dice[i]));
        if (sc !== null && (!best || sc > best.sc || (sc === best.sc && idx.length > best.idx.length))) best = { sc, idx };
      }
      sel = new Set(best?.idx ?? []);
      draw();
    }
  });

  function update(t) {
    table = t;
    const k = `${t.view?.moves}`;
    if (k !== key) { key = k; sel = new Set(); }
    draw();
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat;
    const myTurn = table.status === 'playing' && s.turn === me && s.phase !== 'over';
    const name = (i) => `<b>${esc(table.seats[i]?.name)}</b>`;

    el.querySelector('.hd-players').innerHTML = table.seats.map((seat, i) => `
      <div class="hd-player ${s.phase !== 'over' && s.turn === i ? 'turn' : ''} ${s.resigned[i] ? 'gone' : ''}">
        <span class="hd-pname">${seat.bot ? '🤖 ' : ''}${esc(seat.name)}${i === me ? ' <i>(you)</i>' : ''}${!seat.online ? ' <i class="off">offline</i>' : ''}</span>
        <span class="hd-score">${fmt(s.scores[i])}</span>
        <span class="hd-bar"><span style="width:${Math.min(100, (100 * s.scores[i]) / s.target)}%"></span></span>
        <span class="hd-sub">${s.resigned[i] ? 'left' : !s.onBoard[i] ? `not on the board yet` : `${s.turns[i]} turns`}${s.finalFrom === i ? ' · reached the target' : ''}</span>
      </div>`).join('');

    // The dice area: this turn's roll, or the previous player's last roll when a new turn hasn't started.
    const rolledEl = el.querySelector('.hd-rolled');
    const keptEl = el.querySelector('.hd-keptrow');
    const fresh = s.phase === 'roll' && s.turnPts === 0 && !s.hot;
    if (s.phase === 'keep') {
      const can = myTurn && !sending;
      // Motion keys (see /motion.js): a fresh roll tumbles in; dice set aside pop in.
      const rollKey = `hd:${s.turn}:${s.kept.length}:${s.dice.join('')}`;
      rolledEl.innerHTML = s.dice.map((v, i) => die(v, `${sel.has(i) ? 'sel' : ''} ${can ? 'tap' : ''}`, `${can ? `data-die="${i}" role="button"` : ''} data-mk="${rollKey}:${i}" data-in="roll"`)).join('');
    } else if (s.phase === 'over') rolledEl.innerHTML = '';
    else {
      const bust = fresh && s.last?.type === 'bust' ? `<div class="hd-was">${s.last.dice.map((v) => die(v, 'faded')).join('')}<span>bust</span></div>` : '';
      rolledEl.innerHTML = `${bust}<div class="hd-ready">${s.diceLeft} ${s.diceLeft === 1 ? 'die' : 'dice'} to roll${s.hot ? ' &mdash; <b>hot dice!</b>' : ''}</div>`;
    }
    keptEl.innerHTML = s.kept.length ? `<span class="hd-lab">Set aside</span>${s.kept.map((v, j) => die(v, 'small', `data-mk="hdk:${s.turn}:${j}"`)).join('')}` : '';

    const selVals = [...sel].map((i) => s.dice[i]);
    const selScore = selVals.length ? scoreSet(selVals) : null;
    const turnLine = s.phase === 'over' ? '' : `${name(s.turn)}'s turn: <b class="hd-pts">${fmt(s.turnPts)}</b> this turn`
      + (myTurn && s.phase === 'keep' && sel.size ? ` &middot; selected ${selScore === null ? '<span class="bad">doesn’t all score</span>' : `+${fmt(selScore)}`}` : '');
    el.querySelector('.hd-turn').innerHTML = turnLine;

    let btns = '';
    if (myTurn && !sending) {
      if (s.phase === 'keep') {
        const after = s.turnPts + (selScore ?? 0);
        const left = s.diceLeft - sel.size || 6;
        const okSel = selScore !== null;
        const bankOK = okSel && (s.onBoard[me] || after >= s.entry);
        btns = `<button class="btn ghost" data-a="all">Select all scorers</button>
          <button class="btn primary" data-a="keep-roll" ${okSel ? '' : 'disabled'}>Keep &amp; roll ${left}</button>
          <button class="btn" data-a="keep-bank" ${bankOK ? '' : 'disabled'}>Keep &amp; bank${okSel ? ` ${fmt(after)}` : ''}</button>`;
      } else {
        btns = `<button class="btn primary" data-a="roll">Roll ${s.diceLeft}</button>
          ${s.turnPts ? `<button class="btn" data-a="bank" ${canBank(s, me) ? '' : 'disabled'}>Bank ${fmt(s.turnPts)}</button>` : ''}`;
      }
    }
    el.querySelector('.hd-btns').innerHTML = btns;

    let msg;
    const target = `Play to ${fmt(s.target)}${s.entry ? `; ${fmt(s.entry)} in one turn to get on the board` : ''}.`;
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn) {
      if (s.phase === 'keep') msg = '<b>Your turn:</b> tap the dice to set aside (each must score), then roll the rest or bank.';
      else if (!s.turnPts) msg = `<b>Your turn:</b> roll the dice. ${target}`;
      else if (!canBank(s, me)) msg = `<b>Your turn:</b> you need ${fmt(s.entry)} this turn before you can bank. Roll on!`;
      else msg = `<b>Your turn:</b> roll ${s.diceLeft} ${s.diceLeft === 1 ? 'die' : 'dice'} or bank ${fmt(s.turnPts)}.`;
      if (s.finalFrom !== null && s.players > 1) msg += ' <b>Last turn!</b>';
    } else {
      msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is rolling…' : 'to play…'} ${s.finalFrom !== null ? '(last turns)' : target}`
        + (me < 0 ? ' <span class="muted">(watching)</span>' : '');
    }
    el.querySelector('.hd-status').innerHTML = msg;

    const line = (e) => {
      if (e.type === 'bust') return `${name(e.seat)} busted with ${e.dice.join(' ')}${e.lost ? `, losing ${fmt(e.lost)}` : ''}.`;
      if (e.type === 'bank') return `${name(e.seat)} banked ${fmt(e.points)} (total ${fmt(e.total)})${e.reached ? ' and reached the target: everyone else has one last turn!' : '.'}`;
      if (e.type === 'resign') return `${name(e.seat)} left the game.`;
      return '';
    };
    el.querySelector('.hd-log').innerHTML = (s.log ?? []).map((e, i) => `<li class="${i ? '' : 'latest'}">${line(e)}</li>`).join('');
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
