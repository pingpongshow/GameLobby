import { motionSetting, setMotionSetting, reducedMotion } from './anim.js';
import { createMotion } from './motion.js';

// Game Night browser client: home, lobbies and tables over one WebSocket.
// Game boards are plug-ins loaded from /games/<id>/client/board.js.

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

const state = {
  playerId: store.get('gl.playerId'),
  name: store.get('gl.name') || '',
  games: [],
  links: [],         // games hosted by sibling containers (/api/links)
  mine: [],
  online: [],        // [{ tag, name, doing: [{ what, gameId, tableId?, people?, bots? }] }]
  tag: null,         // this player's public tag, to mark "you" in the online list
  lobby: null,       // { gameId, tables }
  table: null,       // latest table message
  route: { type: 'home' },
  connected: false,
};

// ---------- WebSocket with automatic reconnect ----------
let ws = null;
let retry = 0;
let refSeq = 0;
const pending = new Map();

function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => {
    retry = 0;
    state.connected = true;
    $('#conn').hidden = true;
    send({ type: 'hello', playerId: state.playerId, name: state.name, view: routeView() });
  };
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onclose = () => {
    state.connected = false;
    $('#conn').hidden = false;
    for (const [, p] of pending) p({ ok: false, error: 'Connection lost' });
    pending.clear();
    setTimeout(connect, Math.min(5000, 300 * 2 ** retry++));
  };
}

function send(msg) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

// Send and wait for 'ok' / 'error' / 'tableCreated' with the same ref.
function request(msg) {
  return new Promise((resolve) => {
    if (ws?.readyState !== WebSocket.OPEN) return resolve({ ok: false, error: 'Not connected' });
    const ref = ++refSeq;
    pending.set(ref, resolve);
    send({ ...msg, ref });
    setTimeout(() => { if (pending.delete(ref)) resolve({ ok: false, error: 'No reply from server' }); }, 8000);
  });
}

function onMessage(m) {
  const waiter = m.ref && pending.get(m.ref);
  if (waiter) pending.delete(m.ref);
  switch (m.type) {
    case 'welcome':
      state.playerId = m.playerId; store.set('gl.playerId', m.playerId);
      state.name = m.name; // stored only once the player picks a name themselves
      state.tag = m.tag ?? null;
      renderWho();
      break;
    case 'games': state.games = m.games; state.online = m.online ?? []; if (state.route.type !== 'table') render(); break;
    case 'mine': state.mine = m.tables; if (state.route.type === 'home') render(); break;
    case 'lobby': if (state.route.gameId === m.gameId) { state.lobby = m; render(); } break;
    case 'table':
      if (state.route.type === 'table' && (m.table?.id ?? m.tableId) === state.route.tableId) { state.table = m; render(); }
      break;
    case 'tableCreated': waiter?.({ ok: true, tableId: m.tableId }); return;
    case 'ok': waiter?.({ ok: true }); return;
    case 'error':
      if (waiter) waiter({ ok: false, error: m.message });
      else toast(m.message);
      return;
  }
}

// ---------- routing ----------
function parseRoute() {
  const h = location.hash.replace(/^#\/?/, '');
  const [kind, id] = h.split('/');
  if (kind === 'g' && id) return { type: 'lobby', gameId: id };
  if (kind === 't' && id) return { type: 'table', tableId: id };
  return { type: 'home' };
}
function routeView() {
  const r = state.route;
  return r.type === 'lobby' ? { type: 'lobby', gameId: r.gameId } : r.type === 'table' ? { type: 'table', tableId: r.tableId } : { type: 'home' };
}
window.addEventListener('hashchange', () => {
  state.route = parseRoute();
  if (state.route.type !== 'table') { unmountBoard(); state.table = null; }
  if (state.route.type !== 'lobby') state.lobby = null;
  send({ type: 'view', view: routeView() });
  render();
  window.scrollTo(0, 0);
});
const go = (hash) => { location.hash = hash; };

// ---------- shared bits ----------
let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

function renderWho() {
  $('#who').textContent = state.name ? `👤 ${state.name}` : 'Set name';
}
$('#who').addEventListener('click', () => {
  const n = prompt('Your display name', state.name);
  if (n && n.trim()) setName(n.trim());
});
function setName(n) {
  state.name = n.slice(0, 24);
  store.set('gl.name', state.name);
  send({ type: 'setName', name: state.name });
  renderWho();
}

const gameById = (id) => state.games.find((g) => g.id === id);
const statusLabel = { waiting: 'Waiting for players', playing: 'In progress', over: 'Finished' };

function seatChips(seats) {
  return seats.map((s) => `<span class="chip ${s.online ? '' : 'offline'}" title="${s.online ? '' : 'offline'}">${s.bot ? '🤖 ' : ''}${esc(s.name)}${s.host ? ' ★' : ''}</span>`).join('');
}

function optionSelects(game, prefix) {
  return (game.options || []).map((o) => `
    <label class="field"><span>${esc(o.label)}</span>
      <select name="${prefix}${esc(o.key)}">${o.choices.map((c) => `<option value="${esc(JSON.stringify(c.value))}" ${c.value === o.default ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select>
    </label>`).join('');
}
function readOptions(form, game, prefix) {
  const out = {};
  for (const o of game.options || []) out[o.key] = JSON.parse(form.elements[prefix + o.key].value);
  return out;
}

// ---------- views ----------
const app = $('#app');

function render() {
  const r = state.route;
  if (r.type === 'table' && state.table?.table && state.table.table.status !== 'waiting') return renderTable();
  // Re-rendering replaces the page, so keep what the user is typing or choosing.
  const keep = new Map();
  for (const el of app.querySelectorAll('input, select')) keep.set(el.id || el.name, el.type === 'checkbox' ? el.checked : el.value);
  const focused = document.activeElement && app.contains(document.activeElement) ? (document.activeElement.id || document.activeElement.name) : null;
  if (r.type === 'home') renderHome();
  else if (r.type === 'lobby') renderLobby();
  else renderTable();
  for (const el of app.querySelectorAll('input, select')) {
    const k = el.id || el.name;
    if (keep.has(k) && el.type === 'checkbox') el.checked = keep.get(k);
    else if (keep.has(k)) {
      if (el.tagName !== 'SELECT' || [...el.options].some((o) => o.value === keep.get(k))) el.value = keep.get(k);
    }
    if (k && k === focused) el.focus();
  }
}

// ---------- games hosted next door (e.g. Zero Hour on its own port) ----------
function linkUrl(l, p = '/') { return `${location.protocol}//${location.hostname}:${l.port}${p}`; }

function linkCard(l) {
  const s = l.status;
  const rooms = s?.rooms?.length ?? 0;
  const stats = !s ? '<span class="muted">Checking…</span>'
    : s.offline ? '<span class="muted">Not running right now</span>'
    : `<span><b>${s.online}</b> online</span><span><b>${s.inGame}</b> in a battle</span><span><b>${rooms}</b> network room${rooms === 1 ? '' : 's'}</span>`;
  return `<a class="card gamecard" href="${esc(linkUrl(l))}" style="--accent:#c8902c">
    <div class="gamehead"><span class="gameicon" style="background-image:url(${esc(linkUrl(l, l.icon))})"></span>
      <div><h3>${esc(l.name)}</h3><p class="muted">${esc(l.tagline)}</p></div></div>
    <div class="stats">${stats}</div>
    <div class="muted small">${esc(l.players)} · computer opponents · desktop browser</div>
  </a>`;
}

async function pollLinks() {
  try {
    if (!state.links.length) state.links = await (await fetch('/api/links')).json();
  } catch { return; }
  await Promise.all(state.links.map(async (l) => {
    try {
      const r = await fetch(linkUrl(l, l.statusPath), { cache: 'no-store' });
      l.status = await r.json();
    } catch { l.status = { offline: true }; }
  }));
  if (state.route.type === 'home') render();
}

// The "who's online" strip at the top of the home page: everyone connected and what they're up to.
function onlineHtml() {
  const people = state.online;
  if (!people.length) return '';
  const gname = (id) => esc(gameById(id)?.name ?? id);
  const others = (d) => {
    const parts = [];
    if (d.people > 1) parts.push(`${d.people} people`);
    if (d.bots) parts.push(`${d.bots} computer${d.bots === 1 ? '' : 's'}`);
    return parts.length ? ` <span class="muted">· ${parts.join(', ')}</span>` : '';
  };
  const label = (d) => {
    if (!d) return { text: 'browsing', href: null };
    if (d.what === 'playing') return { text: `playing <b>${gname(d.gameId)}</b>${others(d)}`, href: `#/t/${esc(d.tableId)}` };
    if (d.what === 'waiting') return { text: `waiting at a <b>${gname(d.gameId)}</b> table${others(d)}`, href: `#/t/${esc(d.tableId)}` };
    if (d.what === 'watching') return { text: `watching <b>${gname(d.gameId)}</b>`, href: `#/t/${esc(d.tableId)}` };
    return { text: `in the <b>${gname(d.gameId)}</b> lobby`, href: `#/g/${esc(d.gameId)}` };
  };
  const playing = people.filter((p) => p.doing[0]?.what === 'playing').length;
  const games = new Set(people.flatMap((p) => p.doing.filter((d) => d.what === 'playing').map((d) => d.tableId))).size;
  return `<section class="online card" aria-label="Who's online">
    <div class="online-head"><span class="dot"></span><b>${people.length} online</b>
      <span class="muted">${playing ? `· ${playing} playing${games ? ` at ${games} table${games === 1 ? '' : 's'}` : ''}` : '· nobody playing yet'}</span></div>
    <ul class="online-list">${people.map((p) => {
      const me = p.tag && p.tag === state.tag;
      const d = p.doing[0];
      const { text, href } = label(d);
      const more = p.doing.length > 1 ? ` <span class="muted">+${p.doing.length - 1} more</span>` : '';
      const body = `<span class="who-name">${esc(p.name)}${me ? ' <i>(you)</i>' : ''}</span> <span class="who-doing">${text}${more}</span>`;
      return `<li class="${d?.what ?? 'home'}">${href && !me ? `<a href="${href}" title="${d.what === 'lobby' ? 'Open the lobby' : 'Watch this table'}">${body}</a>` : `<span>${body}</span>`}</li>`;
    }).join('')}</ul>
  </section>`;
}

function renderHome() {
  const named = !!store.get('gl.name');
  app.innerHTML = `
    ${onlineHtml()}
    <section class="card hero">
      <h1>Play together on the home network</h1>
      <p class="muted">Pick a name, choose a game, and join a table, or play the computer.</p>
      <form id="nameForm" class="row">
        <input id="nameInput" name="name" maxlength="24" placeholder="Your display name" autocomplete="nickname" value="${esc(named ? state.name : '')}" required>
        <button class="btn">${named ? 'Update' : 'Save'}</button>
      </form>
    </section>
    ${state.mine.length ? `<section><h2>Your tables</h2><div class="list">
      ${state.mine.map((t) => `<a class="card tablecard" href="#/t/${esc(t.id)}">
        <div><b>${esc(t.gameName)}</b> <span class="badge ${t.status}">${statusLabel[t.status]}</span></div>
        <div class="chips">${seatChips(t.seats)}</div><span class="go">${t.status === 'playing' ? 'Resume' : 'Open'} →</span></a>`).join('')}
    </div></section>` : ''}
    <section><h2>Games</h2><div class="grid">
      ${state.games.map((g) => `<a class="card gamecard" href="#/g/${esc(g.id)}" style="--accent:${esc(g.accent || '#3f7d3a')}">
        <div class="gamehead"><span class="gameicon" style="background-image:url(/games/${esc(g.id)}/client/icon.svg)"></span>
          <div><h3>${esc(g.name)}</h3><p class="muted">${esc(g.tagline)}</p></div></div>
        <div class="stats">
          <span><b>${g.waiting}</b> waiting in lobby</span>
          <span><b>${g.open}</b> open table${g.open === 1 ? '' : 's'}</span>
          <span><b>${g.playing}</b> in progress</span>
        </div>
        <div class="muted small">${g.minPlayers === g.maxPlayers ? `${g.maxPlayers} player${g.maxPlayers > 1 ? 's' : ''}` : `${g.minPlayers}–${g.maxPlayers} players`}${g.botLevels?.length ? ' · computer opponents' : ''}</div>
      </a>`).join('') || '<p class="muted">Loading games…</p>'}
      ${state.links.map(linkCard).join('')}
    </div></section>`;
  $('#nameForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const n = $('#nameInput').value.trim();
    if (n) { setName(n); toast(`Hi, ${n}!`); render(); }
  });
}

function renderLobby() {
  const g = gameById(state.route.gameId);
  if (!g) { app.innerHTML = '<p class="muted">Loading…</p>'; return; }
  const tables = state.lobby?.tables ?? [];
  const open = tables.filter((t) => t.status === 'waiting');
  const playing = tables.filter((t) => t.status !== 'waiting');
  const botsMax = g.maxPlayers - 1;
  app.innerHTML = `
    <nav class="crumbs"><a href="#/">← All games</a></nav>
    <section class="lobbyhead" style="--accent:${esc(g.accent)}">
      <h1>${esc(g.name)}</h1>
      <p class="muted">${esc(g.tagline)} · <b>${g.waiting}</b> in the lobby · <b>${g.playing}</b> in progress</p>
      <details class="rules"><summary>How to play</summary><div class="rulesbody">${g.rulesHtml}</div></details>
    </section>
    <div class="two">
      <section class="card">
        <h2>${g.maxPlayers === 1 ? 'New game' : 'New table'}</h2>
        <form id="newTable" class="stack">
          ${optionSelects(g, 'o_')}
          <button class="btn ${g.maxPlayers === 1 ? 'primary' : ''}">${g.maxPlayers === 1 ? 'Deal a new game' : 'Create table'}</button>
          <p class="muted small">${g.maxPlayers === 1 ? 'Others in the lobby can watch your game.' : 'Others on the network see it here and can join. You can fill empty seats with computer players.'}</p>
        </form>
      </section>
      ${g.botLevels?.length ? `<section class="card">
        <h2>Play vs computer</h2>
        <form id="quick" class="stack">
          <label class="field"><span>Opponents</span><select name="bots">
            ${Array.from({ length: botsMax }, (_, i) => `<option value="${i + 1}">${i + 1} computer player${i ? 's' : ''}</option>`).join('')}</select></label>
          <label class="field"><span>Difficulty</span><select name="level">
            ${g.botLevels.map((l) => `<option value="${esc(l.value)}" ${l.value === 'normal' ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}</select></label>
          ${optionSelects(g, 'q_')}
          <label class="check"><input type="checkbox" name="watch"> Just watch computer players (one more takes your seat)</label>
          <button class="btn primary">Start a game now</button>
        </form>
      </section>` : ''}
    </div>
    ${g.maxPlayers === 1 ? '' : `<section><h2>Open tables</h2><div class="list">
      ${open.map((t) => {
        const seated = state.mine.some((m) => m.id === t.id);
        const full = t.seats.length >= t.maxPlayers;
        return `<div class="card tablecard">
          <div><b>${t.seats.length}/${t.maxPlayers}</b> seated ${optionText(g, t.options)}</div>
          <div class="chips">${seatChips(t.seats)}</div>
          <div class="row">${seated ? `<a class="btn" href="#/t/${esc(t.id)}">Open</a>`
            : `<button class="btn primary" data-join="${esc(t.id)}" ${full ? 'disabled' : ''}>${full ? 'Full' : 'Join'}</button>`}</div>
        </div>`;
      }).join('') || '<p class="muted">No open tables yet. Create one!</p>'}
    </div></section>`}
    ${playing.length ? `<section><h2>${g.maxPlayers === 1 ? 'Games to watch' : 'Games in progress'}</h2><div class="list">
      ${playing.map((t) => `<a class="card tablecard" href="#/t/${esc(t.id)}">
        <div><span class="badge ${t.status}">${statusLabel[t.status]}</span></div>
        <div class="chips">${seatChips(t.seats)}</div><span class="go">Watch →</span></a>`).join('')}
    </div></section>` : ''}`;

  $('#newTable').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await request({ type: 'createTable', gameId: g.id, options: readOptions(e.target, g, 'o_') });
    r.ok ? go(`#/t/${r.tableId}`) : toast(r.error);
  });
  $('#quick')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const r = await request({ type: 'quickPlay', gameId: g.id, bots: Number(f.elements.bots.value) + (f.elements.watch.checked ? 1 : 0), watch: f.elements.watch.checked, level: f.elements.level.value, options: readOptions(f, g, 'q_') });
    r.ok ? go(`#/t/${r.tableId}`) : toast(r.error);
  });
  app.querySelectorAll('[data-join]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.join;
    send({ type: 'joinTable', tableId: id });
    go(`#/t/${id}`);
  }));
}

function optionText(g, options) {
  return (g.options || []).map((o) => {
    const c = o.choices.find((x) => x.value === options?.[o.key]);
    return c && c.value !== o.default ? `· ${esc(o.label)}: ${esc(c.label)}` : '';
  }).join(' ');
}

// ---------- table view ----------
let board = null; // { gameId, tableId, api, el }
let countdown = null;

function unmountBoard() {
  board?.motion?.stop();
  board?.api?.destroy?.();
  board = null;
  clearInterval(countdown);
}

async function ensureBoard(t, host) {
  if (board && board.tableId === t.id) {
    if (!host.contains(board.el)) host.appendChild(board.el);
    return board;
  }
  unmountBoard();
  const b = { gameId: t.gameId, tableId: t.id, el: document.createElement('div'), api: null, loading: true };
  b.el.className = 'boardhost';
  board = b;
  host.appendChild(b.el);
  if (!document.querySelector(`link[data-game="${t.gameId}"]`)) {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = `/games/${t.gameId}/client/board.css`; l.dataset.game = t.gameId;
    document.head.appendChild(l);
  }
  const mod = await import(`/games/${t.gameId}/client/board.js`);
  if (board !== b) return null;
  b.api = mod.mount(b.el, {
    act: async (action) => {
      const r = await request({ type: 'action', tableId: t.id, action });
      if (!r.ok) toast(r.error);
      return r;
    },
    toast,
  });
  b.motion = createMotion(b.el);
  b.loading = false;
  if (state.table?.table) b.api.update(state.table.table);
  return b;
}

function renderTable() {
  const msg = state.table;
  if (!msg) { app.innerHTML = '<p class="muted">Loading table…</p>'; return; }
  if (msg.missing) {
    unmountBoard();
    app.innerHTML = `<section class="card"><h2>Table not found</h2><p class="muted">It may have finished or been closed.</p><a class="btn" href="#/">Back to games</a></section>`;
    return;
  }
  const t = msg.table;
  const g = gameById(t.gameId) || { name: t.gameId, rulesHtml: '', botLevels: [] };
  if (t.status === 'waiting') { unmountBoard(); return renderWaiting(t, g); }

  // Keep the board element across renders; rebuild only the frame around it.
  let frame = $('#tableFrame');
  if (!frame || frame.dataset.table !== t.id) {
    app.innerHTML = `
      <div id="tableFrame" data-table="${esc(t.id)}">
        <nav class="crumbs"><a href="#/g/${esc(t.gameId)}">← ${esc(g.name)} lobby</a>
          <span class="spacer"></span><span id="timer" class="timer" hidden></span>
          <button id="animBtn" class="btn ghost small" type="button" aria-pressed="true"></button>
          <button id="rulesBtn" class="btn ghost small" type="button">Rules</button>
          <button id="resignBtn" class="btn ghost small" type="button" hidden>${g.maxPlayers === 1 ? 'Give up' : 'Resign'}</button></nav>
        <div id="result"></div>
        <div id="boardSlot"></div>
        <dialog id="rulesDlg"><div class="rulesbody">${g.rulesHtml}</div><form method="dialog"><button class="btn">Close</button></form></dialog>
      </div>`;
    frame = $('#tableFrame');
    $('#rulesBtn').onclick = () => $('#rulesDlg').showModal();
    const animBtn = $('#animBtn');
    const showAnim = () => {
      const on = motionSetting();
      animBtn.textContent = on ? 'Animations: on' : 'Animations: off';
      animBtn.setAttribute('aria-pressed', String(on));
      animBtn.title = reducedMotion() ? 'Your device asks for reduced motion, so moves are not animated' : 'Animate moves';
      animBtn.disabled = reducedMotion();
    };
    animBtn.onclick = () => { setMotionSetting(!motionSetting()); showAnim(); };
    showAnim();
    $('#resignBtn').onclick = () => {
      if (confirm(g.maxPlayers === 1 ? 'Give up this game?' : 'Resign this game? You drop out and place last.')) send({ type: 'leaveTable', tableId: t.id });
    };
  }
  const playing = t.status === 'playing' && t.yourSeat >= 0 && !(t.view?.resigned?.[t.yourSeat]);
  $('#resignBtn').hidden = !playing;
  renderTimer(t);
  ensureBoard(t, $('#boardSlot')).then((b) => { updateBoard(b, t); if ($('#result')) renderResult(t); });
}

function renderTimer(t) {
  clearInterval(countdown);
  const el = $('#timer');
  if (!t.deadline || t.status !== 'playing') { el.hidden = true; return; }
  const skew = Date.now() - t.serverNow;
  const tick = () => {
    const left = Math.max(0, Math.ceil((t.deadline + skew - Date.now()) / 1000));
    el.hidden = false;
    el.textContent = `⏱ ${left}s`;
    el.classList.toggle('low', left <= 10);
  };
  tick();
  countdown = setInterval(tick, 500);
}

// Update the board, letting motion.js slide whatever moved (see data-mk in motion.js).
function updateBoard(b, t) {
  if (!b?.api) return;
  b.motion?.capture();
  b.api.update(t);
  b.motion?.play();
}

let resultTimer = null;
function renderResult(t) {
  const el = $('#result');
  clearTimeout(resultTimer);
  if (t.status !== 'over' || !t.result) { el.innerHTML = ''; return; }
  // Let the board finish animating the last move before the result appears.
  if ((board?.api?.busy || board?.motion?.busy) && !el.innerHTML) { resultTimer = setTimeout(() => { if ($('#result')) renderResult(t); }, 150); return; }
  const r = t.result;
  const youWon = r.winners.includes(t.yourSeat);
  const names = r.winners.map((s) => t.seats[s]?.name);
  const shared = r.winners.length > 1;
  let title;
  if (r.title) title = esc(r.title);
  else if (!r.winners.length) title = 'Game over';
  else if (r.draw) title = 'Draw';
  else if (youWon) title = shared ? 'Shared victory!' : 'You win!';
  else title = `${esc(names.join(' & '))} ${shared ? 'share the win' : 'wins'}`;
  el.innerHTML = `<section class="card result ${youWon && !r.draw ? 'won' : ''}">
    <h2>${title}</h2>
    <ol class="ranking">${r.ranking.map((x) => `<li><span class="place">${x.place}.</span> ${esc(t.seats[x.seat]?.name)}${x.seat === t.yourSeat ? ' (you)' : ''}
      <span class="score">${esc(x.detail ?? (x.resigned ? 'resigned' : x.score))}</span></li>`).join('')}</ol>
    <div class="row"><a class="btn primary" href="#/g/${esc(t.gameId)}">Back to lobby</a></div>
  </section>`;
}

function renderWaiting(t, g) {
  const seated = t.yourSeat >= 0;
  const canStart = t.isHost && t.seats.length >= t.minPlayers;
  const empty = t.maxPlayers - t.seats.length;
  app.innerHTML = `
    <nav class="crumbs"><a href="#/g/${esc(t.gameId)}">← ${esc(g.name)} lobby</a></nav>
    <section class="card">
      <h1>${esc(g.name)} table</h1>
      <p class="muted">${t.seats.length} of ${t.maxPlayers} seats taken · needs ${t.minPlayers} to start ${optionText(g, t.options)}</p>
      <ul class="seats">
        ${t.seats.map((s, i) => `<li><span class="seatno">${i + 1}</span> ${s.bot ? '🤖 ' : ''}${esc(s.name)}${s.host ? ' <span class="badge">host</span>' : ''}
          ${i === t.yourSeat ? ' <span class="badge you">you</span>' : ''}${!s.online ? ' <span class="muted small">(offline)</span>' : ''}
          ${t.isHost && s.bot ? `<button class="btn ghost small" data-remove="${i}">Remove</button>` : ''}</li>`).join('')}
        ${Array.from({ length: empty }, () => '<li class="emptyseat"><span class="seatno">·</span> Empty seat</li>').join('')}
      </ul>
      <div class="row wrap">
        ${!seated ? `<button class="btn primary" id="join" ${empty ? '' : 'disabled'}>Take a seat</button>` : ''}
        ${t.isHost && empty && g.botLevels?.length ? `<select id="botLevel">${g.botLevels.map((l) => `<option value="${esc(l.value)}" ${l.value === 'normal' ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}</select>
          <button class="btn" id="addBot">+ Computer player</button>` : ''}
        ${t.isHost ? `<button class="btn primary" id="start" ${canStart ? '' : 'disabled'}>Start game</button>` : ''}
        ${seated ? '<button class="btn ghost" id="leave">Leave table</button>' : ''}
      </div>
      <p class="muted small">${t.isHost ? (canStart ? 'Start when everyone is in.' : 'Waiting for more players. Add computer players to fill seats.') : seated ? 'Waiting for the host to start.' : ''}</p>
    </section>`;
  $('#join')?.addEventListener('click', () => send({ type: 'joinTable', tableId: t.id }));
  $('#addBot')?.addEventListener('click', () => send({ type: 'addBot', tableId: t.id, level: $('#botLevel').value }));
  $('#start')?.addEventListener('click', () => send({ type: 'startTable', tableId: t.id }));
  $('#leave')?.addEventListener('click', () => { send({ type: 'leaveTable', tableId: t.id }); go(`#/g/${t.gameId}`); });
  app.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => send({ type: 'removeSeat', tableId: t.id, seat: Number(b.dataset.remove) })));
}

// ---------- boot ----------
state.route = parseRoute();
renderWho();
render();
connect();
pollLinks();
setInterval(() => { if (state.route.type === 'home' && !document.hidden) pollLinks(); }, 5000);
