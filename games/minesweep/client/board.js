// Mine Sweep board UI. Tap to open, long-press / right-click (or Flag mode) to flag, tap a satisfied number to open around it.
import { HIDDEN, FLAG, BOOM, neighbours, clock } from '../rules.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LONG_MS = 420;
const STATUS = { racing: 'racing', won: 'cleared!', out: 'hit a mine', resigned: 'resigned' };

export function mount(el, { act, toast }) {
  el.innerHTML = `<div class="ms">
    <div class="ms-players"></div>
    <div class="ms-bar">
      <span class="ms-count" title="mines left to flag"></span>
      <span class="ms-clock" title="time"></span>
      <button type="button" class="btn small ms-mode" aria-pressed="false">⚑ Flag mode</button>
    </div>
    <div class="ms-msg"></div>
    <div class="ms-tabs" hidden></div>
    <div class="ms-wrap"><div class="ms-grid" role="grid" aria-label="Minefield"></div></div>
    <p class="ms-hint muted small"></p>
  </div>`;
  const grid = el.querySelector('.ms-grid');
  const wrap = el.querySelector('.ms-wrap');
  const modeBtn = el.querySelector('.ms-mode');
  let table = null;
  let flagMode = false;
  let shown = null;       // seat whose board is on screen (spectators / after the game)
  let readySent = null;   // table id we already said "a person is here" for
  let skew = 0;
  let press = null;       // { i, timer, x, y } during a touch press
  let suppressClick = false;
  let lastPointer = 'mouse';

  modeBtn.addEventListener('click', () => { flagMode = !flagMode; draw(); });
  el.querySelector('.ms-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-seat]');
    if (b) { shown = Number(b.dataset.seat); draw(); }
  });

  const v = () => table?.view;
  const me = () => (table && table.yourSeat >= 0 && table.yourSeat < (v()?.players ?? 0) ? table.yourSeat : -1);
  const canPlay = () => table?.status === 'playing' && v()?.phase === 'play' && me() >= 0 && v().progress[me()].status === 'racing';

  async function send(action) {
    const r = await act(action);
    if (r && !r.ok && r.error && !/already open|is over|no longer|finished/.test(r.error)) toast?.(r.error);
  }

  function tapCell(i, forceFlag) {
    if (!canPlay()) return;
    const s = v();
    const x = s.cells[i];
    const r = Math.floor(i / s.cols), c = i % s.cols;
    if (x >= 1 && !forceFlag) {
      const around = neighbours(s.rows, s.cols, i);
      const flags = around.filter((j) => s.cells[j] === FLAG).length;
      if (flags === x && around.some((j) => s.cells[j] === HIDDEN)) send({ type: 'chord', r, c });
      return;
    }
    if (x >= 0) return;
    if (forceFlag || flagMode) send({ type: 'flag', r, c });
    else if (x === HIDDEN) send({ type: 'reveal', r, c });
  }

  const cellAt = (e) => { const t = e.target.closest('[data-i]'); return t ? Number(t.dataset.i) : null; };
  grid.addEventListener('pointerdown', (e) => {
    lastPointer = e.pointerType;
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    const i = cellAt(e);
    if (i === null) return;
    clearTimeout(press?.timer);
    press = { i, x: e.clientX, y: e.clientY, timer: setTimeout(() => {
      press = null;
      suppressClick = true;
      navigator.vibrate?.(15);
      tapCell(i, true);
    }, LONG_MS) };
  });
  const cancelPress = () => { clearTimeout(press?.timer); press = null; };
  grid.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancelPress(); });
  grid.addEventListener('pointerup', cancelPress);
  grid.addEventListener('pointercancel', cancelPress);
  grid.addEventListener('click', (e) => {
    if (suppressClick) { suppressClick = false; return; }
    const i = cellAt(e);
    if (i !== null) tapCell(i, false);
  });
  grid.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (lastPointer === 'touch' || lastPointer === 'pen') return; // the long-press timer handles touch
    const i = cellAt(e);
    if (i !== null) tapCell(i, true);
  });

  // The clock ticks locally between updates.
  const tick = setInterval(() => drawClock(), 500);

  function elapsed() {
    const s = v();
    if (!s?.startedAt) return 0;
    const m = me();
    const end = s.endedAt ?? (m >= 0 ? s.progress[m].finishedAt : null);
    return (end ?? Date.now() - skew) - s.startedAt;
  }
  function drawClock() {
    const c = el.querySelector('.ms-clock');
    if (c && v()) c.textContent = `⏱ ${clock(elapsed())}`;
  }

  function update(t) {
    table = t;
    if (t.serverNow) skew = Date.now() - t.serverNow;
    const s = t.view;
    if (!s) return;
    // Race: tell the server a person sits here, so the computer players never wait for this seat.
    const m = me();
    if (s.players > 1 && m >= 0 && t.status === 'playing' && s.phase === 'play' && s.progress[m].status === 'racing'
      && !s.progress[m].free && readySent !== t.id) {
      readySent = t.id;
      act({ type: 'ready' });
    }
    draw();
  }

  function boardFor(s) {
    const m = me();
    if (s.boards) {
      if (shown === null || shown >= s.players) shown = m >= 0 ? m : 0;
      return { seat: shown, cells: s.boards[shown] };
    }
    return { seat: m, cells: s.cells };
  }

  function draw() {
    const s = v();
    if (!s) return;
    const m = me();
    const over = s.phase === 'over';
    const { seat: showing, cells } = boardFor(s);
    const mines = new Set(s.mineCells ?? []);
    // Cell size: fit the width up to 36 px, never under 24 px (Expert scrolls sideways on a phone).
    const avail = Math.max(200, (wrap.clientWidth || el.clientWidth || 360) - 8);
    const size = Math.max(24, Math.min(36, Math.floor(avail / s.cols)));
    grid.style.gridTemplateColumns = `repeat(${s.cols}, ${size}px)`;
    grid.style.fontSize = `${Math.round(size * 0.55)}px`;
    const lastCell = s.last && s.last.seat === showing && Number.isInteger(s.last.r) ? s.last.r * s.cols + s.last.c : -1;
    const live = canPlay() && showing === m;
    let out = '';
    for (let i = 0; i < cells.length; i++) {
      const x = cells[i];
      let cls = 'ms-c', txt = '';
      if (x >= 0) { cls += ` ms-o ms-n${x}`; txt = x ? String(x) : ''; }
      else if (x === BOOM) { cls += ' ms-boom'; txt = '✹'; }
      else if (x === FLAG) {
        cls += ' ms-f';
        txt = '⚑';
        if (over && s.mineCells && !mines.has(i)) { cls += ' ms-wrong'; txt = '✕'; }
      } else if (over && mines.has(i)) { cls += ' ms-mine'; txt = '●'; }
      else cls += live ? ' ms-h can' : ' ms-h';
      if (i === lastCell) cls += ' ms-last';
      // Motion keys (see /motion.js): opened cells fade in, flags and mines pop.
      const mk = x === HIDDEN ? '' : ` data-mk="ms:${showing}:${i}:${x}"${x >= 0 ? ' data-in="fade"' : ''}`;
      out += `<div class="${cls}" data-i="${i}" role="gridcell"${mk}>${txt}</div>`;
    }
    grid.innerHTML = out;
    grid.classList.toggle('flagging', flagMode);

    // Players and progress.
    const seats = table.seats || [];
    el.querySelector('.ms-players').innerHTML = s.players > 1 ? s.progress.map((p, i) => {
      const pct = Math.round((100 * p.revealed) / s.safeTotal);
      return `<div class="ms-player ms-${p.status} ${i === m ? 'me' : ''}">
        <span class="ms-pname">${seats[i]?.bot ? '🤖 ' : ''}${esc(seats[i]?.name)}${i === m ? ' <i>(you)</i>' : ''}${seats[i]?.online === false ? ' <i class="off">offline</i>' : ''}</span>
        <span class="ms-ptext">${p.revealed}/${s.safeTotal}${p.status !== 'racing' ? ` · ${STATUS[p.status]}` : ''}</span>
        <span class="ms-meter"><span style="width:${pct}%"></span></span></div>`;
    }).join('') : '';

    const flagsShown = cells.filter((x) => x === FLAG).length;
    el.querySelector('.ms-count').textContent = `● ${s.mines - flagsShown}`;
    drawClock();
    modeBtn.hidden = !canPlay();
    modeBtn.classList.toggle('primary', flagMode);
    modeBtn.setAttribute('aria-pressed', String(flagMode));

    const tabs = el.querySelector('.ms-tabs');
    tabs.hidden = !s.boards || s.players < 2;
    if (!tabs.hidden) {
      tabs.innerHTML = s.progress.map((_, i) => `<button type="button" class="btn small ${i === showing ? 'primary' : 'ghost'}" data-seat="${i}">${esc(seats[i]?.name ?? `Player ${i + 1}`)}</button>`).join('');
    }

    let msg;
    const name = (i) => `<b>${esc(seats[i]?.name)}</b>`;
    if (over) {
      const r = s.result || {};
      if (s.players === 1) msg = esc(r.title || 'Game over');
      else if (r.winners?.length) msg = r.winners[0] === m ? '<b>You cleared it first!</b>' : `${name(r.winners[0])} cleared the field first.`;
      else msg = 'Nobody cleared the field.';
    } else if (m < 0) {
      msg = `Watching ${name(showing)}'s board. <span class="muted">(watching)</span>`;
    } else {
      const st = s.progress[m].status;
      if (st === 'out') msg = 'Boom! You hit a mine and are out of the race. The others play on.';
      else if (st === 'resigned') msg = 'You left the race.';
      else if (s.players === 1) msg = s.startedAt ? '<b>Your move:</b> clear every safe cell.' : '<b>Tap any cell to start</b> &mdash; the first one is always safe.';
      else {
        const lead = s.last && s.last.seat !== m && s.last.boom ? `${name(s.last.seat)} hit a mine! ` : '';
        msg = `${lead}<b>Race!</b> Everyone plays at once &mdash; clear your field first.`;
      }
    }
    el.querySelector('.ms-msg').innerHTML = msg;
    el.querySelector('.ms-hint').textContent = canPlay()
      ? (flagMode ? 'Flag mode: taps put flags on or off. Switch it off to open cells.'
        : 'Tap to open. Long-press or right-click to flag. Tap a number whose mines are flagged to open around it.')
      : '';
  }

  const onResize = () => draw();
  window.addEventListener('resize', onResize);
  return {
    update,
    destroy() { clearInterval(tick); clearTimeout(press?.timer); window.removeEventListener('resize', onResize); el.innerHTML = ''; },
  };
}
