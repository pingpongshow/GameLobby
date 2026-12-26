// Mahjong table UI: the other three players (exposed sets and discards) above, your sets, discards and
// concealed hand below. Tap a tile to pick it, tap again (or press Discard) to throw it. Claim prompts
// appear as buttons when a discard is offered to you.
import { claimOptions, kongOptions, isWinning, isSuited, tileName, sortTiles, seatWind, roundWindOf } from '../rules.js';
import { plateHtml, esc } from '../../_lib/hand-ui.js';

const WIND_CHAR = { E: '東', S: '南', W: '西', N: '北' };
const WIND_NAME = { E: 'East', S: 'South', W: 'West', N: 'North' };
const SUIT_GLYPH = { d: '●', b: '竹', c: '萬' };

// An original, simple tile face: numeral + suit mark, wind character + letter, or a dragon mark.
export function tileHtml(t, { cls = '', attrs = '' } = {}) {
  if (!t) return `<span class="mj-t back ${cls}" ${attrs} aria-label="hidden tile"></span>`;
  let face;
  if (isSuited(t)) face = `<b>${t[1]}</b><i>${SUIT_GLYPH[t[0]]}</i>`;
  else if (t[0] === 'w') face = `<b>${WIND_CHAR[t[1]]}</b><i>${t[1]}</i>`;
  else if (t === 'dW') face = '<u></u>';
  else face = `<b>${t === 'dR' ? '中' : '發'}</b>`;
  const kind = isSuited(t) ? `s-${t[0]}` : t[0] === 'w' ? 'wind' : `dr-${t[1]}`;
  return `<span class="mj-t ${kind} ${cls}" ${attrs} title="${tileName(t)}" aria-label="${tileName(t)}">${face}</span>`;
}
const tilesHtml = (ts, opts) => ts.map((t) => tileHtml(t, opts)).join('');

function meldHtml(m) {
  const tiles = m.type === 'kong' && m.concealed ? [null, m.tiles[1], m.tiles[2], null] : m.tiles;
  return `<span class="mj-meld ${m.concealed ? 'conc' : ''}" title="${m.concealed ? 'concealed ' : ''}${m.type}">${tilesHtml(tiles)}</span>`;
}

export function mount(el, { act, toast }) {
  el.innerHTML = `<div class="mj"><div class="mj-info"></div><div class="mj-opps"></div><div class="mj-msg ct-msg"></div>
    <div class="mj-claim ct-controls"></div><div class="mj-me"></div><div class="mj-hand"></div><div class="mj-controls ct-controls"></div>
    <div class="mj-result"></div><div class="mj-scores"></div></div>`;
  let table = null, picked = null, sending = false, seenHands = null;

  async function send(a) {
    if (sending) return;
    sending = true; draw();
    const r = await act(a);
    sending = false;
    picked = null;
    if (r && !r.ok && r.error && toast) toast(r.error);
    draw();
  }

  el.addEventListener('click', (e) => {
    if (!table || table.status !== 'playing' || sending) return;
    const s = table.view, me = table.yourSeat;
    if (me < 0 || s.turn !== me) return;
    const b = e.target.closest('[data-a]');
    if (b) {
      const a = b.dataset.a;
      if (a === 'discard' && picked) return send({ type: 'discard', tile: picked });
      if (a === 'kong' && b.dataset.tile) return send({ type: 'kong', tile: b.dataset.tile });
      if (a === 'chow') return send({ type: 'chow', start: b.dataset.start });
      if (['win', 'pung', 'kong', 'pass'].includes(a)) return send({ type: a });
      return;
    }
    const t = e.target.closest('[data-tile]');
    if (!t || s.phase !== 'play') return;
    const tile = t.dataset.tile;
    if (picked === tile) return send({ type: 'discard', tile });
    picked = tile;
    draw();
  });

  function update(t) {
    table = t;
    const s = t.view;
    if (s.turn !== t.yourSeat || s.phase !== 'play') picked = null;
    const n = s.history?.length ?? 0;
    if (seenHands !== null && n > seenHands && s.lastHand && toast) {
      const L = s.lastHand;
      toast(L.draw ? `Hand ${L.hand} is a draw: the wall ran out.`
        : `${t.seats[L.winner]?.name ?? 'Someone'} won hand ${L.hand} with ${L.faan} faan${L.from === null ? ' (self-drawn)' : ''}.`);
    }
    seenHands = n;
    draw();
  }

  function seatPanel(s, i, me, label) {
    const extra = ` · <span class="mj-wind" title="${WIND_NAME[seatWind(s, i)]} seat">${WIND_CHAR[seatWind(s, i)]}</span>`
      + `${s.dealer === i ? ' <span class="mj-dealer">dealer</span>' : ''} · ${s.scores[i]}${s.resigned[i] ? ' · auto' : ''}`;
    const count = Array.isArray(s.hands[i]) ? s.hands[i].length : s.hands[i];
    const lastIdx = s.lastDiscard && s.lastDiscard.seat === i && s.discards[i].at(-1) === s.lastDiscard.tile ? s.discards[i].length - 1 : -1;
    const disc = s.discards[i].map((t, k) => tileHtml(t, { cls: k === lastIdx ? 'last' : '', attrs: `data-mk="mjd:${i}:${k}:${t}"` })).join(''); // a new discard pops in (/motion.js)
    return `<div class="mj-seat ${table.currentSeat === i && table.status === 'playing' ? 'turn' : ''}">
      <div class="mj-seat-head">${label ? `<span class="mj-label">${label}</span>` : ''}${plateHtml(table, i, extra)}
        ${i !== me ? `<span class="mj-count" title="tiles in hand">${count} tiles</span>` : ''}</div>
      ${s.melds[i].length ? `<div class="mj-melds">${s.melds[i].map(meldHtml).join('')}</div>` : ''}
      <div class="mj-disc">${disc || '<span class="muted mj-none">no discards</span>'}</div></div>`;
  }

  function draw() {
    if (!table?.view) return;
    const s = table.view, me = table.yourSeat;
    const name = (i) => esc(table.seats[i]?.name);
    const playing = table.status === 'playing' && s.phase !== 'over';
    const myTurn = playing && me >= 0 && s.turn === me;
    const q = (sel) => el.querySelector(sel);

    q('.mj-info').innerHTML = s.phase === 'over' ? '<b>Game over</b>'
      : `<span><b>${WIND_NAME[roundWindOf(s)]} round</b> · hand ${s.handNo}</span><span>Dealer: ${name(s.dealer)}</span>`
        + `<span class="mj-wall">Wall: <b>${s.wallCount}</b></span>`;

    const base = me >= 0 ? me : 0;
    const order = me >= 0 ? [1, 2, 3].map((k) => (base + k) % 4) : [0, 1, 2, 3];
    const labels = me >= 0 ? ['Next (right)', 'Across', 'Left'] : ['', '', '', ''];
    q('.mj-opps').innerHTML = order.map((i, k) => seatPanel(s, i, me, labels[k])).join('');

    // Message and claim prompt.
    let msg = '', claim = '';
    if (s.phase === 'over') msg = 'Game over.';
    else if (myTurn && s.phase === 'claim') {
      const { tile, from } = s.claim;
      const o = claimOptions(s.hands[me], s.melds[me], tile, me, from);
      msg = `<b>${name(from)} discarded</b> ${tileHtml(tile, { cls: 'inline' })} <b>${tileName(tile)}</b>. Claim it?`;
      const dis = sending ? 'disabled' : '';
      claim = [
        o.win ? `<button class="btn primary" data-a="win" ${dis}>Win!</button>` : '',
        o.kong ? `<button class="btn" data-a="kong" ${dis}>Kong</button>` : '',
        o.pung ? `<button class="btn" data-a="pung" ${dis}>Pung</button>` : '',
        ...o.chows.map((st) => {
          const seq = [0, 1, 2].map((k) => st[0] + (+st[1] + k));
          return `<button class="btn mj-chow" data-a="chow" data-start="${st}" ${dis}>Chow ${tilesHtml(seq, { cls: 'inline' })}</button>`;
        }),
        `<button class="btn ghost" data-a="pass" ${dis}>Pass</button>`,
      ].join('');
    } else if (myTurn) {
      msg = s.selfDraw && s.drawn ? `<b>Your turn.</b> You drew ${tileHtml(s.drawn, { cls: 'inline' })}. Tap a tile to discard it.`
        : '<b>Your turn.</b> You claimed the discard: now discard a tile.';
    } else if (s.phase === 'claim') {
      msg = `${name(s.turn)} may claim ${name(s.claim.from)}'s ${tileHtml(s.claim.tile, { cls: 'inline' })}…`;
    } else msg = `${name(s.turn)} ${table.seats[s.turn]?.bot ? 'is thinking…' : 'to play…'}`;
    if (me < 0) msg += ' <span class="muted">(watching)</span>';
    else if (s.resigned[me]) msg += ' <span class="muted">(you left: your seat is played automatically)</span>';
    q('.mj-msg').innerHTML = msg;
    q('.mj-claim').innerHTML = claim;

    // Your own sets and discards.
    q('.mj-me').innerHTML = me >= 0 ? seatPanel(s, me, me, 'You') : '';

    // Your concealed hand: sorted, with the tile you just drew set apart.
    const mine = me >= 0 && Array.isArray(s.hands[me]) ? s.hands[me] : null;
    if (mine) {
      let rest = sortTiles(mine), drawn = null;
      if (myTurn && s.phase === 'play' && s.drawn && rest.includes(s.drawn)) { rest.splice(rest.indexOf(s.drawn), 1); drawn = s.drawn; }
      const canTap = myTurn && s.phase === 'play' && !sending;
      const btn = (t, extra = '') => `<button class="mj-tb ${picked === t && canTap ? 'picked' : ''} ${canTap ? 'can' : ''} ${extra}" data-tile="${t}" ${canTap ? '' : 'disabled'}>${tileHtml(t)}</button>`;
      // Mark only one copy as picked.
      let marked = false;
      const one = (t, extra) => { const h = btn(t, extra); if (picked === t && !marked) { marked = true; return h; } return h.replace(' picked', ''); };
      q('.mj-hand').innerHTML = `<div class="mj-handrow">${rest.map((t) => one(t)).join('')}${drawn ? `<span class="mj-gap"></span>${one(drawn, 'drawn')}` : ''}</div>`;
    } else q('.mj-hand').innerHTML = '';

    // Turn controls.
    let ctl = '';
    if (myTurn && s.phase === 'play') {
      const dis = sending ? 'disabled' : '';
      if (s.selfDraw && isWinning(mine, s.melds[me].length)) ctl += `<button class="btn primary" data-a="win" ${dis}>Win (self-drawn)</button>`;
      for (const t of kongOptions(mine, s.melds[me])) ctl += `<button class="btn" data-a="kong" data-tile="${t}" ${dis}>Kong ${tileHtml(t, { cls: 'inline' })}</button>`;
      ctl += `<button class="btn ${ctl ? '' : 'primary'}" data-a="discard" ${picked && !sending ? '' : 'disabled'}>${picked ? `Discard ${tileHtml(picked, { cls: 'inline' })}` : 'Discard (pick a tile)'}</button>`;
    }
    q('.mj-controls').innerHTML = ctl;

    q('.mj-result').innerHTML = s.lastHand ? resultHtml(s, s.lastHand, name) : '';

    const rows = s.history.map((h, k) => `<tr><td>Hand ${k + 1}</td>${h.map((x) => `<td>${x > 0 ? '+' : ''}${x}</td>`).join('')}</tr>`).join('');
    q('.mj-scores').innerHTML = `<div class="card"><table class="scoretable">
      <tr><th>Points</th>${table.seats.map((_, i) => `<th>${name(i)}</th>`).join('')}</tr>
      ${s.history.length ? `<tr><td colspan="5"><details><summary>${s.history.length} hand${s.history.length > 1 ? 's' : ''} played</summary><table class="scoretable">${rows}</table></details></td></tr>` : ''}
      <tr class="total"><td>Total</td>${s.scores.map((x) => `<td>${x}</td>`).join('')}</tr></table></div>`;
  }

  function resultHtml(s, L, name) {
    if (L.draw) return `<div class="card mj-res"><b>Hand ${L.hand}: drawn</b> — the wall ran out. ${name(L.dealer)} deals again.</div>`;
    const how = L.from === null ? 'self-drawn' : `on ${name(L.from)}'s discard`;
    const items = L.items.map(([n, f]) => `<tr><td>${esc(n)}</td><td>${f}</td></tr>`).join('');
    const pays = L.deltas.map((d, i) => (d ? `${name(i)} ${d > 0 ? '+' : ''}${d}` : '')).filter(Boolean).join(' · ');
    const conc = sortTiles(L.tiles);
    return `<div class="card mj-res"><div><b>Hand ${L.hand}: ${name(L.winner)} won</b> ${how} with ${tileHtml(L.tile, { cls: 'inline' })}</div>
      <div class="mj-reshand">${tilesHtml(conc)}${L.melds.map(meldHtml).join('')}</div>
      <table class="scoretable mj-faan">${items}<tr class="total"><td>${L.faan} faan${L.raw > L.faan ? ` (limit; ${L.raw} counted)` : ''} → base ${L.base}</td><td></td></tr></table>
      <div class="muted">${pays}</div></div>`;
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
