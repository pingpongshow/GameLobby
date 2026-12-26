// Word Tiles board UI. Tap a rack tile then a square (or a square then a tile); tap a tile you placed to take it back.
// The score and the words formed are previewed before you press Play; the server checks the words.
import { N, CENTRE, RACK, VALUES, PREMIUM, PREMIUM_NAMES, analyzePlay } from '../rules.js';
import { isNextMove, motionOK } from '/anim.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SHORT = { dl: '2L', tl: '3L', dw: '2W', tw: '3W' };
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const val = (ch) => (ch >= 'A' && ch <= 'Z' ? VALUES[ch] : 0);

export function mount(el, { act }) {
  el.innerHTML = `<div class="wt">
    <div class="wt-players"></div>
    <div class="wt-status"></div>
    <div class="wt-boardwrap"><div class="wt-board" role="grid" aria-label="Word Tiles board"></div></div>
    <div class="wt-preview"></div>
    <div class="wt-rack"></div>
    <div class="wt-actions"></div>
    <div class="wt-picker" hidden></div>
    <div class="wt-info"></div>
    <details class="wt-log"><summary>Moves</summary><ol class="wt-hist"></ol></details>
  </div>`;
  const root = el.querySelector('.wt');

  let table = null;
  let key = null;
  let order = [];          // display order of rack indices
  let placed = new Map();  // rack index -> { r, c, letter, blank }
  let selTile = null;      // rack index
  let selSquare = null;    // board index
  let exchange = null;     // Set of rack indices while choosing tiles to exchange
  let blankAsk = null;     // { idx, sq } waiting for a letter
  let passArmed = false;
  let sending = false;
  let message = '';
  let flash = false;

  const view = () => table?.view;
  const me = () => (table ? table.yourSeat : -1);
  const myRack = () => { const r = view()?.racks?.[me()]; return Array.isArray(r) ? r : []; };
  const myTurn = () => !!table && table.status === 'playing' && view()?.phase === 'play' && view().turn === me() && me() >= 0;
  const tilesOut = () => [...placed.values()];
  const name = (i) => esc(table?.seats?.[i]?.name ?? `Player ${i + 1}`);

  function resetLocal() {
    order = myRack().map((_, i) => i);
    placed = new Map(); selTile = null; selSquare = null; exchange = null; blankAsk = null; passArmed = false; message = '';
  }

  function placeAt(idx, sq) {
    const t = myRack()[idx];
    if (t == null || placed.has(idx) || view().board[sq] || [...placed.values()].some((p) => p.r * N + p.c === sq)) return;
    selTile = null; selSquare = null; message = '';
    if (t === '?') { blankAsk = { idx, sq }; draw(); return; }
    placed.set(idx, { r: Math.floor(sq / N), c: sq % N, letter: t, blank: false });
    draw();
  }

  async function send(action) {
    if (sending) return;
    sending = true; draw();
    const res = await act(action);
    sending = false;
    if (res && !res.ok) { message = res.error || 'That move was refused'; }
    draw();
  }

  root.addEventListener('click', (e) => {
    if (!table || sending) return;
    const b = e.target.closest('[data-act]');
    if (b) return button(b.dataset.act, b);
    const sqEl = e.target.closest('[data-sq]');
    if (sqEl) return tapSquare(Number(sqEl.dataset.sq));
    const tileEl = e.target.closest('[data-tile]');
    if (tileEl) return tapTile(Number(tileEl.dataset.tile));
  });

  function tapSquare(sq) {
    if (!myTurn() || exchange) return;
    const mine = [...placed.entries()].find(([, p]) => p.r * N + p.c === sq);
    if (mine) { placed.delete(mine[0]); message = ''; draw(); return; }
    if (view().board[sq]) return;
    if (selTile != null) return placeAt(selTile, sq);
    selSquare = selSquare === sq ? null : sq;
    draw();
  }

  function tapTile(idx) {
    if (!myTurn() || placed.has(idx)) return;
    passArmed = false;
    if (exchange) { exchange.has(idx) ? exchange.delete(idx) : exchange.add(idx); draw(); return; }
    if (selSquare != null) return placeAt(idx, selSquare);
    selTile = selTile === idx ? null : idx;
    draw();
  }

  function button(what, b) {
    if (what !== 'pass') passArmed = false;
    switch (what) {
      case 'play': if (placed.size) send({ type: 'play', tiles: tilesOut() }); break;
      case 'recall': placed = new Map(); selTile = null; selSquare = null; message = ''; draw(); break;
      case 'shuffle':
        for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
        draw(); break;
      case 'exchange': placed = new Map(); selTile = null; selSquare = null; exchange = new Set(); draw(); break;
      case 'swap': if (exchange?.size) { const tiles = [...exchange].map((i) => myRack()[i]); exchange = null; send({ type: 'exchange', tiles }); } break;
      case 'cancel': exchange = null; blankAsk = null; draw(); break;
      case 'pass':
        if (!passArmed) { passArmed = true; draw(); break; }
        passArmed = false; send({ type: 'pass' }); break;
      case 'letter':
        if (blankAsk) {
          placed.set(blankAsk.idx, { r: Math.floor(blankAsk.sq / N), c: blankAsk.sq % N, letter: b.dataset.l, blank: true });
          blankAsk = null; draw();
        }
        break;
      default: break;
    }
  }

  function update(t) {
    const prev = table;
    table = t;
    const k = `${t.view?.moves}|${me()}|${myRack().join('')}`;
    if (k !== key) { key = k; resetLocal(); }
    flash = isNextMove(prev, t) && t.view?.last?.type === 'play' && motionOK();
    draw();
    flash = false;
  }

  function draw() {
    const s = view();
    if (!s) return;
    const seat = me();
    const mine = myTurn();
    const rack = myRack();
    const pend = new Map(tilesOut().map((p) => [p.r * N + p.c, p]));
    const lastCells = new Set(s.last?.type === 'play' ? s.last.cells.map(([r, c]) => r * N + c) : []);

    // Board
    let out = '';
    for (let i = 0; i < N * N; i++) {
      const ch = s.board[i];
      const p = pend.get(i);
      const prem = PREMIUM[i];
      if (ch) {
        const blank = ch !== ch.toUpperCase();
        out += `<div class="wt-sq wt-has ${lastCells.has(i) ? 'wt-lastmv' : ''} ${flash && lastCells.has(i) ? 'wt-pop' : ''}"><span class="wt-t ${blank ? 'wt-blank' : ''}">${ch.toUpperCase()}<sub>${blank ? '' : val(ch)}</sub></span></div>`;
      } else if (p) {
        out += `<div class="wt-sq wt-has" data-sq="${i}"><span class="wt-t wt-new ${p.blank ? 'wt-blank' : ''}">${p.letter}<sub>${p.blank ? '' : val(p.letter)}</sub></span></div>`;
      } else {
        const label = i === CENTRE ? '★' : SHORT[prem] || '';
        out += `<div class="wt-sq ${prem ? `wt-${prem}` : ''} ${i === CENTRE ? 'wt-centre' : ''} ${mine && !exchange ? 'wt-can' : ''} ${selSquare === i ? 'wt-sel' : ''}" data-sq="${i}" title="${prem ? PREMIUM_NAMES[prem] : ''}">${label}</div>`;
      }
    }
    root.querySelector('.wt-board').innerHTML = out;

    // Players
    root.querySelector('.wt-players').innerHTML = (table.seats || []).map((st, i) => {
      const n = Array.isArray(s.racks[i]) ? s.racks[i].length : s.racks[i];
      return `<div class="wt-player ${s.phase === 'play' && s.turn === i ? 'wt-turn' : ''} ${s.resigned?.[i] ? 'wt-gone' : ''}">
        <span class="wt-pname">${st.bot ? '🤖 ' : ''}${esc(st.name)}${i === seat ? ' <i>(you)</i>' : ''}${st.online === false ? ' <i class="wt-off">offline</i>' : ''}${s.resigned?.[i] ? ' <i>left</i>' : ''}</span>
        <span class="wt-score">${s.scores[i]}</span><span class="wt-count" title="tiles on rack">${n} tiles</span></div>`;
    }).join('');

    // Status
    let msg;
    if (s.phase === 'over') {
      const r = s.result || {};
      const w = (r.winners || []).map(name).join(' and ');
      const how = r.reason === 'out' ? `${name(s.final.seat)} played their last tile.` : r.reason === 'stuck' ? '6 scoreless turns in a row.' : 'Not enough players left.';
      msg = `Game over: ${how} ${w ? `<b>${w}</b> ${r.winners.length > 1 ? 'tie' : 'wins'}.` : ''}`;
    } else if (mine) {
      if (exchange) msg = '<b>Exchange:</b> tap the tiles to swap, then press <b>Swap</b>.';
      else if (blankAsk) msg = '<b>Blank tile:</b> choose its letter.';
      else if (selTile != null) msg = 'Now tap a square for that tile.';
      else if (selSquare != null) msg = 'Now tap a tile from your rack.';
      else msg = `<b>Your turn.</b> ${s.board.every((x) => !x) ? 'The first word must cover the centre ★. ' : ''}Tap a tile, then a square.`;
    } else {
      msg = `${name(s.turn)} ${table.seats?.[s.turn]?.bot ? 'is thinking…' : 'to play…'}${seat < 0 ? ' <span class="muted">(watching)</span>' : ''}`;
    }
    root.querySelector('.wt-status').innerHTML = msg;

    // Preview
    let pv = '';
    if (mine && placed.size) {
      const a = analyzePlay(s.board, tilesOut());
      if (a.ok) {
        pv = `${a.words.map((w) => `<span class="wt-w">${esc(w.word)} <b>${w.score}</b></span>`).join(' ')}${a.bonus ? ` <span class="wt-w">all 7 <b>+${a.bonus}</b></span>` : ''}
          = <b class="wt-total">${a.score}</b>`;
      } else pv = `<span class="wt-err">${esc(a.error)}</span>`;
    }
    if (message) pv += `${pv ? '<br>' : ''}<span class="wt-err">${esc(message)}</span>`;
    root.querySelector('.wt-preview').innerHTML = pv;

    // Rack
    const rackEl = root.querySelector('.wt-rack');
    if (seat < 0) rackEl.innerHTML = '';
    else if (s.phase === 'over' && !rack.length) rackEl.innerHTML = '';
    else {
      if (order.length !== rack.length) order = rack.map((_, i) => i);
      rackEl.innerHTML = order.map((i) => {
        const t = rack[i];
        const used = placed.has(i) || (blankAsk && blankAsk.idx === i);
        const cls = [used ? 'wt-used' : '', selTile === i ? 'wt-sel' : '', exchange?.has(i) ? 'wt-ex' : '', t === '?' ? 'wt-blank' : ''].join(' ');
        return `<button type="button" class="wt-rt ${cls}" data-tile="${i}" ${used || !mine ? 'disabled' : ''} aria-label="${t === '?' ? 'blank' : t}">${t === '?' ? '' : t}<sub>${t === '?' ? '' : VALUES[t]}</sub></button>`;
      }).join('');
    }

    // Actions
    let act = '';
    if (mine) {
      if (exchange) {
        act = `<button class="btn small primary" data-act="swap" ${exchange.size ? '' : 'disabled'}>Swap ${exchange.size || ''}</button>
          <button class="btn small" data-act="cancel">Cancel</button>`;
      } else {
        const canEx = (s.bagCount ?? 0) >= RACK;
        act = `<button class="btn small primary" data-act="play" ${placed.size && !sending ? '' : 'disabled'}>Play</button>
          <button class="btn small" data-act="recall" ${placed.size ? '' : 'disabled'}>Recall</button>
          <button class="btn small" data-act="shuffle">Shuffle</button>
          <button class="btn small" data-act="exchange" ${canEx ? '' : 'disabled'} title="${canEx ? '' : 'Needs 7 or more tiles in the bag'}">Exchange</button>
          <button class="btn small ${passArmed ? 'wt-armed' : ''}" data-act="pass">${passArmed ? 'Tap again to pass' : 'Pass'}</button>`;
      }
    }
    root.querySelector('.wt-actions').innerHTML = act;

    // Blank letter picker
    const picker = root.querySelector('.wt-picker');
    picker.hidden = !blankAsk;
    picker.innerHTML = blankAsk ? `<div class="wt-pickhead">Letter for the blank:</div>
      <div class="wt-letters">${[...LETTERS].map((l) => `<button type="button" class="wt-lt" data-act="letter" data-l="${l}">${l}</button>`).join('')}</div>
      <button class="btn small" data-act="cancel">Cancel</button>` : '';

    // Info: bag + legend + final rack adjustments
    let info = `<span class="wt-bag"><b>${s.bagCount ?? 0}</b> in the bag</span>
      <span class="wt-legend">${Object.entries(PREMIUM_NAMES).map(([k, n]) => `<span><i class="wt-key wt-${k}"></i>${esc(n)}</span>`).join('')}</span>`;
    if (s.phase === 'over' && s.final) {
      info += `<div class="wt-final">${s.final.adjust.map((d, i) => `${name(i)} ${d >= 0 ? '+' : ''}${d}${Array.isArray(s.racks[i]) && s.racks[i].length ? ` (${esc(s.racks[i].map((t) => (t === '?' ? '_' : t)).join(''))})` : ''}`).join(' · ')}</div>`;
    }
    root.querySelector('.wt-info').innerHTML = info;

    // History, newest first
    root.querySelector('.wt-hist').innerHTML = (s.history || []).map((h) => {
      let what;
      if (h.type === 'play') what = `${esc(h.words.join(', '))} <b>+${h.score}</b>${h.bonus ? ' (all 7)' : ''}`;
      else if (h.type === 'exchange') what = `exchanged ${h.count}`;
      else if (h.type === 'pass') what = 'passed';
      else what = 'left the game';
      return `<li><span class="wt-hn">${name(h.seat)}</span> ${what}</li>`;
    }).reverse().join('') || '<li class="muted">No moves yet.</li>';
  }

  return { update, destroy() { el.innerHTML = ''; } };
}
