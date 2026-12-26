// Train Dominoes UI: the hub double, then one row per train (yours first, then the public train, then
// everyone else's), each scrolled to its open end; your hand below. Tap a tile to play it; if it could
// go on more than one train, tap the train.
import { plays, canDraw, canPass, endOf, handPoints, PUBLIC } from '../rules.js';
import { plateHtml, esc } from '../../_lib/hand-ui.js';
import { tileHtml } from '../../_lib/dominoes-ui.js';
import { pips } from '../../_lib/dominoes.js';

export function mount(el, { act, toast }) {
  el.innerHTML = `<div class="ct tdg"><div class="tdg-info"></div><div class="felt tdg-felt"><div class="tdg-hub"></div><div class="tdg-trains"></div></div>
    <div class="ct-msg"></div><div class="tdg-hand"></div><div class="ct-controls"></div><div class="tdg-scores"></div></div>`;
  let table = null, sending = false, picked = null;

  async function send(a) {
    if (sending) return;
    sending = true; picked = null; draw();
    const r = await act(a);
    if (r && !r.ok && r.error) toast?.(r.error);
    sending = false; draw();
  }

  const keyOf = (v) => (v === PUBLIC ? PUBLIC : Number(v));

  el.addEventListener('click', (e) => {
    if (!table || table.status !== 'playing' || sending) return;
    const s = table.view, me = table.yourSeat;
    if (s.turn !== me) return;
    if (e.target.closest('[data-a="draw"]')) return send({ type: 'draw' });
    if (e.target.closest('[data-a="pass"]')) return send({ type: 'pass' });
    const b = e.target.closest('[data-tile]');
    if (b) {
      const t = b.dataset.tile;
      const targets = plays(s, me).filter((p) => p.tile === t);
      if (!targets.length) return;
      if (picked === t) { picked = null; return draw(); }
      if (targets.length === 1) return send({ type: 'play', tile: t, train: targets[0].train });
      picked = t; return draw();
    }
    const row = e.target.closest('[data-train]');
    if (row && picked) {
      const k = keyOf(row.dataset.train);
      if (plays(s, me).some((p) => p.tile === picked && p.train === k)) send({ type: 'play', tile: picked, train: k });
    }
  });

  function update(t) { table = t; if (t.view.turn !== t.yourSeat) picked = null; draw(); }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat, n = s.players;
    const myTurn = table.status === 'playing' && s.phase === 'play' && s.turn === me;
    const name = (i) => esc(table.seats[i]?.name);
    const who = (i) => (i === me ? 'You' : name(i));
    const count = (i) => (Array.isArray(s.hands[i]) ? s.hands[i].length : s.hands[i]);
    const legal = myTurn ? plays(s, me) : [];
    const goTo = new Set(picked ? legal.filter((p) => p.tile === picked).map((p) => p.train) : []);

    el.querySelector('.tdg-info').innerHTML = `${s.phase === 'over' ? 'Game over' : `Round <b>${s.round}</b> of ${s.rounds}`} · boneyard <b>${s.boneyardLeft}</b>`;
    el.querySelector('.tdg-hub').innerHTML = `<span class="tdg-hublabel">Hub</span>${tileHtml(`${s.engine}-${s.engine}`, { dir: 'h' })}`;

    const order = [...(me >= 0 ? [me] : []), PUBLIC, ...[...Array(n).keys()].map((k) => ((me >= 0 ? me : 0) + k) % n).filter((i) => i !== me)];
    const lastPlay = s.last?.type === 'play' ? s.last : null;
    el.querySelector('.tdg-trains').innerHTML = order.map((k) => {
      const tr = k === PUBLIC ? s.pub : s.trains[k];
      const go = goTo.has(k);
      const usable = myTurn && legal.some((p) => p.train === k);
      const pend = s.pending === k;
      const label = k === PUBLIC ? '<b>Public train</b>'
        : `${plateHtml(table, k, ` · ${count(k)} tile${count(k) === 1 ? '' : 's'}${s.resigned[k] ? ' · left' : ''}`)}`;
      const tiles = tr.tiles.map((x, idx) => {
        const dbl = x.a === x.b;
        const isNew = lastPlay && lastPlay.train === k && idx === tr.tiles.length - 1;
        return tileHtml(x.t, { dir: dbl ? 'v' : 'h', flip: !dbl && x.a !== pips(x.t)[0], cls: isNew ? 'hint' : '' });
      }).join('');
      return `<div class="tdg-train ${go ? 'go' : ''} ${usable ? 'usable' : ''} ${pend ? 'pend' : ''} ${k === me ? 'mine' : ''}" data-train="${k}">
        <div class="tdg-head">${label}${k !== PUBLIC && tr.open ? '<span class="tdg-marker" title="Marker: anyone may play here">marker</span>' : ''}${pend ? '<span class="tdg-double">double: satisfy it</span>' : ''}</div>
        <div class="tdg-strip"><span class="tdg-start">${s.engine}</span>${tiles}<span class="tdg-end" title="Open end">${endOf(s, k)}</span></div></div>`;
    }).join('');
    el.querySelectorAll('.tdg-strip').forEach((x) => { x.scrollLeft = x.scrollWidth; });

    const mine = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    const can = new Set(legal.map((p) => p.tile));
    const sorted = mine ? [...mine].sort((a, b) => pips(b)[1] - pips(a)[1] || pips(b)[0] - pips(a)[0]) : [];
    el.querySelector('.tdg-hand').innerHTML = mine ? `<div class="dm-hand">${sorted.map((t) => `<button class="${can.has(t) ? 'can' : myTurn ? 'dim' : ''} ${picked === t ? 'picked' : ''}" data-tile="${t}" aria-label="tile ${t}">${tileHtml(t, { dir: 'v' })}</button>`).join('')}</div>
      <div class="tdg-me muted">${mine.length} tile${mine.length === 1 ? '' : 's'} · ${handPoints(mine)} points in hand</div>` : '';

    const L = s.last;
    let lastTxt = '';
    const trainTxt = (k) => (k === PUBLIC ? 'the public train' : k === L.seat ? (L.seat === me ? 'your train' : 'their own train') : k === me ? 'your train' : `${name(k)}'s train`);
    if (L && s.phase !== 'over') {
      if (L.type === 'play') lastTxt = `${who(L.seat)} played <b>${L.tile.replace('-', '|')}</b> on ${trainTxt(L.train)}${L.double ? ' (a double: plays again)' : ''}.`;
      else if (L.type === 'draw') lastTxt = `${who(L.seat)} drew a tile.`;
      else if (L.type === 'pass') lastTxt = `${who(L.seat)} passed${L.opened ? ' and put out a marker' : ''}.`;
      else if (L.type === 'resign') lastTxt = `${who(L.seat)} left the game.`;
    }
    let msg;
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn && picked) msg = `<b>Your turn.</b> Tap a highlighted train for <b>${picked.replace('-', '|')}</b> (or tap the tile again).`;
    else if (myTurn) {
      const pendTxt = s.pending != null ? ` The double on ${s.pending === PUBLIC ? 'the public train' : s.pending === me ? 'your train' : `${name(s.pending)}'s train`} must be satisfied first.` : '';
      if (can.size) msg = `<b>Your turn.</b>${pendTxt} Play a highlighted tile${s.pending == null ? ' on your train, the public train, or a train with a marker' : ''}.`;
      else if (canDraw(s, me)) msg = `<b>Your turn.</b>${pendTxt} Nothing fits: draw a tile.`;
      else msg = `<b>Your turn.</b>${pendTxt} Nothing fits: pass (a marker goes on your train).`;
    } else msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : 'to play…'}${me < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    el.querySelector('.ct-msg').innerHTML = `${lastTxt ? `<span class="muted">${lastTxt}</span> ` : ''}${msg}`;

    el.querySelector('.ct-controls').innerHTML = myTurn && !can.size
      ? `<button class="btn" data-a="draw" ${canDraw(s, me) && !sending ? '' : 'disabled'}>Draw (${s.boneyardLeft})</button><button class="btn ghost" data-a="pass" ${canPass(s, me) && !sending ? '' : 'disabled'}>Pass</button>` : '';

    const lr = s.lastRound;
    let sc = '';
    if (lr) sc += `<p>Round ${lr.round} (${lr.engine}|${lr.engine}): ${lr.how === 'out' ? `<b>${who(lr.out)}</b> went out.` : 'blocked: nobody could play.'}</p>`;
    sc += `<div class="tdg-tablewrap"><table class="scoretable"><tr><th>Lowest wins</th>${table.seats.map((_, i) => `<th>${name(i)}</th>`).join('')}</tr>
      ${lr ? `<tr><td>Round ${lr.round}</td>${lr.points.map((x) => `<td>${x}</td>`).join('')}</tr>` : ''}
      <tr class="total"><td>Total</td>${s.scores.map((x) => `<td>${x}</td>`).join('')}</tr></table></div>`;
    el.querySelector('.tdg-scores').innerHTML = `<div class="card">${sc}</div>`;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
