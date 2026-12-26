// Number Place board UI: tap a cell, then a digit on the pad (or type it). Notes (pencil marks) stay in this browser.
import { conflicts, ROW, COL, BOX, clock } from '../rules.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS = { racing: 'racing', won: 'solved!', resigned: 'resigned' };
const LEVEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

export function mount(el, { act, toast }) {
  el.innerHTML = `<div class="np">
    <div class="np-players"></div>
    <div class="np-bar"><span class="np-level"></span><span class="np-clock"></span></div>
    <div class="np-msg"></div>
    <div class="np-tabs" hidden></div>
    <div class="np-grid" role="grid" aria-label="Number grid"></div>
    <div class="np-pad"></div>
    <p class="np-hint muted small"></p>
  </div>`;
  const gridEl = el.querySelector('.np-grid');
  const padEl = el.querySelector('.np-pad');
  let table = null;
  let sel = null;          // selected cell index
  let notesMode = false;
  let shown = null;        // seat whose grid is on screen (spectators / after the game)
  let readySent = null;
  let skew = 0;
  let notes = {};          // cell -> bitmask of pencilled digits
  let notesKey = null;

  const v = () => table?.view;
  const me = () => (table && table.yourSeat >= 0 && table.yourSeat < (v()?.players ?? 0) ? table.yourSeat : -1);
  const canPlay = () => table?.status === 'playing' && v()?.phase === 'play' && me() >= 0 && v().progress[me()].status === 'racing';

  function loadNotes() {
    const k = `gl.numberplace.notes.${table.id}.${me()}`;
    if (k === notesKey) return;
    notesKey = k;
    try { notes = JSON.parse(localStorage.getItem(k) || '{}'); } catch { notes = {}; }
  }
  function saveNotes() {
    try {
      if (table?.status === 'over') localStorage.removeItem(notesKey);
      else localStorage.setItem(notesKey, JSON.stringify(notes));
    } catch { /* private mode */ }
  }

  async function send(action) {
    const r = await act(action);
    if (r && !r.ok && r.error && !/already|is over|no longer|finished/.test(r.error)) toast?.(r.error);
    return r;
  }

  function press(d) {
    if (!canPlay() || sel === null) return;
    const s = v();
    if (s.givens[sel]) return;
    const r = ROW(sel), c = COL(sel);
    if (d === 0) {
      if (s.grid[sel]) send({ type: 'clear', r, c });
      else if (notes[sel]) { delete notes[sel]; saveNotes(); draw(); }
      return;
    }
    if (notesMode) {
      if (s.grid[sel]) return;
      notes[sel] = (notes[sel] || 0) ^ (1 << d);
      if (!notes[sel]) delete notes[sel];
      saveNotes();
      draw();
      return;
    }
    if (s.grid[sel] === d) { send({ type: 'clear', r, c }); return; }
    // Placing a digit removes that pencil mark from the cell's row, column and box.
    delete notes[sel];
    for (const k of Object.keys(notes)) {
      const j = Number(k);
      if (ROW(j) === r || COL(j) === c || BOX(j) === BOX(sel)) { notes[k] &= ~(1 << d); if (!notes[k]) delete notes[k]; }
    }
    saveNotes();
    send({ type: 'place', r, c, d });
  }

  gridEl.addEventListener('click', (e) => {
    const t = e.target.closest('[data-i]');
    if (!t) return;
    const i = Number(t.dataset.i);
    sel = sel === i && !canPlay() ? null : i;
    draw();
  });
  padEl.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.d) press(Number(b.dataset.d));
    else if (b.dataset.k === 'notes') { notesMode = !notesMode; draw(); }
  });
  el.querySelector('.np-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-seat]');
    if (b) { shown = Number(b.dataset.seat); draw(); }
  });
  const onKey = (e) => {
    if (!table || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('input, select, textarea, [contenteditable]')) return;
    if (/^[1-9]$/.test(e.key)) { press(Number(e.key)); e.preventDefault(); return; }
    if (['Backspace', 'Delete', '0'].includes(e.key)) { press(0); e.preventDefault(); return; }
    if (e.key === 'n' || e.key === 'N') { notesMode = !notesMode; draw(); return; }
    const mv = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (mv && sel !== null) {
      const r = ROW(sel), c = COL(sel);
      if ((mv === -1 && c === 0) || (mv === 1 && c === 8) || (mv === -9 && r === 0) || (mv === 9 && r === 8)) return;
      sel += mv;
      e.preventDefault();
      draw();
    }
  };
  document.addEventListener('keydown', onKey);

  const tick = setInterval(() => drawClock(), 500);
  function elapsed() {
    const s = v();
    if (!s?.startedAt) return 0;
    const m = me();
    const end = s.endedAt ?? (m >= 0 ? s.progress[m].finishedAt : null);
    return (end ?? Date.now() - skew) - s.startedAt;
  }
  function drawClock() {
    const c = el.querySelector('.np-clock');
    if (c && v()) c.textContent = `⏱ ${clock(elapsed())}`;
  }

  function update(t) {
    table = t;
    if (t.serverNow) skew = Date.now() - t.serverNow;
    const s = t.view;
    if (!s) return;
    loadNotes();
    const m = me();
    if (s.players > 1 && m >= 0 && t.status === 'playing' && s.phase === 'play' && s.progress[m].status === 'racing'
      && !s.progress[m].free && readySent !== t.id) {
      readySent = t.id;
      act({ type: 'ready' });
    }
    if (t.status === 'over') saveNotes();
    draw();
  }

  function gridFor(s) {
    const m = me();
    if (s.grids) {
      if (shown === null || shown >= s.players) shown = m >= 0 ? m : 0;
      return { seat: shown, grid: s.grids[shown] };
    }
    return { seat: m, grid: s.grid };
  }

  function draw() {
    const s = v();
    if (!s) return;
    const m = me();
    const { seat: showing, grid } = gridFor(s);
    const own = showing === m;
    const clash = conflicts(s.givens, grid);
    const wrong = new Set(own ? s.wrong ?? [] : []);
    const val = (i) => s.givens[i] || grid[i] || 0;
    const selD = sel !== null ? val(sel) : 0;
    const lastCell = s.last && s.last.seat === showing && Number.isInteger(s.last.r) ? s.last.r * 9 + s.last.c : -1;
    let out = '';
    for (let i = 0; i < 81; i++) {
      const d = val(i);
      let cls = 'np-c';
      if (COL(i) % 3 === 2 && COL(i) < 8) cls += ' np-br';
      if (ROW(i) % 3 === 2 && ROW(i) < 8) cls += ' np-bb';
      if (s.givens[i]) cls += ' np-given';
      else if (d) cls += ' np-put';
      if (sel !== null) {
        if (i === sel) cls += ' np-sel';
        else if (ROW(i) === ROW(sel) || COL(i) === COL(sel) || BOX(i) === BOX(sel)) cls += ' np-peer';
        if (selD && d === selD && i !== sel) cls += ' np-same';
      }
      if (d && clash.has(i)) cls += ' np-clash';
      if (wrong.has(i)) cls += ' np-wrong';
      if (i === lastCell) cls += ' np-last';
      // Motion key (see /motion.js): a newly written digit pops in.
      let inner = d ? (s.givens[i] ? String(d) : `<span class="np-d" data-mk="np:${showing}:${i}:${d}">${d}</span>`) : '';
      if (!d && own && notes[i]) {
        inner = '<span class="np-notes">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => `<span>${notes[i] & (1 << k) ? k : ''}</span>`).join('') + '</span>';
      }
      out += `<div class="${cls}" data-i="${i}" role="gridcell">${inner}</div>`;
    }
    gridEl.innerHTML = out;

    // Pad: digits (dimmed once all nine are on the grid), erase, notes.
    const counts = Array(10).fill(0);
    for (let i = 0; i < 81; i++) counts[val(i)]++;
    const live = canPlay() && own;
    padEl.hidden = !live;
    padEl.innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<button type="button" class="np-key ${counts[d] >= 9 ? 'done' : ''}" data-d="${d}">${d}</button>`).join('')
      + `<button type="button" class="np-key np-wide" data-d="0">Erase</button>`
      + `<button type="button" class="np-key np-wide ${notesMode ? 'on' : ''}" data-k="notes" aria-pressed="${notesMode}">✎ Notes ${notesMode ? 'on' : 'off'}</button>`;

    const seats = table.seats || [];
    el.querySelector('.np-players').innerHTML = s.players > 1 ? s.progress.map((p, i) => {
      const pct = Math.round((100 * p.filled) / s.toFill);
      return `<div class="np-player np-${p.status} ${i === m ? 'me' : ''}">
        <span class="np-pname">${seats[i]?.bot ? '🤖 ' : ''}${esc(seats[i]?.name)}${i === m ? ' <i>(you)</i>' : ''}${seats[i]?.online === false ? ' <i class="off">offline</i>' : ''}</span>
        <span class="np-ptext">${p.correct ?? p.filled}/${s.toFill}${p.status !== 'racing' ? ` · ${STATUS[p.status]}` : ''}</span>
        <span class="np-meter"><span style="width:${pct}%"></span></span></div>`;
    }).join('') : '';
    el.querySelector('.np-level').textContent = `${LEVEL[s.difficulty] ?? ''}${s.check ? ' · checking mistakes' : ''}`;
    drawClock();

    const tabs = el.querySelector('.np-tabs');
    tabs.hidden = !s.grids || s.players < 2;
    if (!tabs.hidden) {
      tabs.innerHTML = s.progress.map((_, i) => `<button type="button" class="btn small ${i === showing ? 'primary' : 'ghost'}" data-seat="${i}">${esc(seats[i]?.name ?? `Player ${i + 1}`)}</button>`).join('');
    }

    const name = (i) => `<b>${esc(seats[i]?.name)}</b>`;
    let msg;
    if (s.phase === 'over') {
      const r = s.result || {};
      if (s.players === 1) msg = esc(r.title || 'Game over');
      else if (r.winners?.length) msg = r.winners[0] === m ? '<b>You finished first!</b>' : `${name(r.winners[0])} finished the puzzle first.`;
      else msg = 'Nobody finished the puzzle.';
    } else if (m < 0) msg = `Watching ${name(showing)}'s grid. <span class="muted">(watching)</span>`;
    else if (s.progress[m].status === 'resigned') msg = 'You left the race.';
    else {
      const left = s.toFill - grid.filter((x) => x).length;
      const head = s.players === 1 ? '<b>Your puzzle.</b>' : '<b>Race!</b> Everyone plays at once.';
      msg = `${head} ${left} cell${left === 1 ? '' : 's'} to fill${clash.size ? ' &mdash; <span class="np-bad">red digits clash</span>' : ''}${wrong.size ? ' &mdash; <span class="np-bad">some digits are wrong</span>' : ''}.`;
    }
    el.querySelector('.np-msg').innerHTML = msg;
    el.querySelector('.np-hint').textContent = live
      ? (notesMode ? 'Notes: tap digits to pencil them in or out of the selected cell.' : 'Tap a cell, then a digit. Tap the same digit again (or Erase) to clear it.')
      : '';
  }

  return {
    update,
    destroy() { clearInterval(tick); document.removeEventListener('keydown', onKey); el.innerHTML = ''; },
  };
}
