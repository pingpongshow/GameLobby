// Lobby and table manager. Owns players, tables and game state; talks to
// browsers over WebSocket. Game rules live in the plug-ins (games/<id>/index.js).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { publicInfo } from './registry.js';

const NAME_MAX = 24;
const FINISHED_TTL_MS = 30 * 60 * 1000;     // finished tables stay viewable for 30 min
const WAITING_TTL_MS = 3 * 60 * 60 * 1000;  // idle unstarted tables close after 3 h
const PLAYING_TTL_MS = 12 * 60 * 60 * 1000; // games nobody has moved in for 12 h are abandoned
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

const newId = (bytes = 12) => crypto.randomBytes(bytes).toString('base64url');
// The player id is also the reconnect key, so others only ever see a one-way tag derived from it.
const ACTIVE_MS = 10 * 60 * 1000;
const publicTag = (id) => crypto.createHash('sha256').update(id).digest('base64url').slice(0, 10);
const cleanName = (n) => String(n ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, NAME_MAX);

export class Lobby {
  constructor({ games, dataDir = null, botDelayMs = 900, log = console.log }) {
    this.games = games;
    this.dataDir = dataDir;
    this.botDelayMs = botDelayMs;
    this.log = log;
    this.players = new Map(); // playerId -> { id, name, sockets:Set }
    this.tables = new Map();  // tableId -> table
    this.timers = new Map();  // tableId -> timeout handle (bot move or turn timer)
    this.timerSeat = new Map(); // tableId -> the bot seat a pending bot move is for
    this.saveTimer = null;
    this.load();
    setInterval(() => this.sweep(), 60 * 1000).unref();
  }

  // ---------- persistence ----------
  get file() { return this.dataDir && path.join(this.dataDir, 'state.json'); }

  load() {
    if (!this.file || !fs.existsSync(this.file)) return;
    try {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      for (const p of data.players ?? []) this.players.set(p.id, { id: p.id, name: p.name, sockets: new Set() });
      for (const t of data.tables ?? []) if (this.games.has(t.gameId)) this.tables.set(t.id, t);
      for (const t of this.tables.values()) this.schedule(t);
      this.log(`Loaded ${this.tables.size} tables from ${this.file}`);
    } catch (e) {
      this.log(`Could not read saved state: ${e.message}`);
    }
  }

  save() {
    if (!this.file || this.saveTimer) return;
    this.saveTimer = setTimeout(() => this.flush(), 300);
  }

  // Write state now (also called on shutdown).
  flush() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.file) return;
    const data = {
      players: [...this.players.values()].map(({ id, name }) => ({ id, name })),
      tables: [...this.tables.values()],
    };
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
      fs.writeFileSync(this.file + '.tmp', JSON.stringify(data));
      fs.renameSync(this.file + '.tmp', this.file);
    } catch (e) { this.log(`Save failed: ${e.message}`); }
  }

  sweep() {
    const now = Date.now();
    let changed = false;
    for (const t of this.tables.values()) {
      const stale = (t.status === 'over' && now - t.finishedAt > FINISHED_TTL_MS) ||
        (t.status === 'waiting' && now - t.updatedAt > WAITING_TTL_MS) ||
        (t.status === 'playing' && now - t.updatedAt > PLAYING_TTL_MS);
      if (stale) { this.removeTable(t); changed = true; }
    }
    if (changed) this.broadcastAll();
    else this.broadcastGames(); // who's online: games idle for a while stop counting as being played
  }

  // ---------- connections ----------
  connect(ws) {
    ws.player = null;
    ws.view = { type: 'home' };
    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return this.send(ws, { type: 'error', message: 'Bad message' }); }
      try { this.handle(ws, msg); } catch (e) {
        this.log(`Error handling ${msg?.type}: ${e.stack}`);
        this.send(ws, { type: 'error', message: 'Server error', ref: msg?.ref });
      }
    });
    ws.on('close', () => {
      if (ws.player) {
        ws.player.sockets.delete(ws);
        this.touchPlayerTables(ws.player.id);
      }
      this.broadcastGames();
    });
  }

  send(ws, msg) {
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
  }

  // Every request that carries a ref gets exactly one reply: 'error', 'tableCreated' or 'ok'.
  handle(ws, msg) {
    let replied = false;
    const err = (message) => { replied = true; this.send(ws, { type: 'error', message, ref: msg.ref }); };
    if (msg.type === 'hello') return this.hello(ws, msg);
    if (!ws.player) return err('Say hello first');
    this.dispatch(ws, msg, err);
    if (msg.ref !== undefined && !replied && msg.type !== 'createTable' && msg.type !== 'quickPlay') {
      this.send(ws, { type: 'ok', ref: msg.ref });
    }
  }

  dispatch(ws, msg, err) {
    const me = ws.player;
    switch (msg.type) {
      case 'setName': {
        const name = cleanName(msg.name);
        if (!name) return err('Enter a name');
        me.name = name;
        for (const t of this.tables.values()) for (const s of t.seats) if (s.playerId === me.id) s.name = name;
        this.save();
        this.send(ws, { type: 'welcome', playerId: me.id, tag: publicTag(me.id), name: me.name });
        this.touchPlayerTables(me.id);
        this.broadcastGames();
        return;
      }
      case 'view': return this.setView(ws, msg.view);
      case 'createTable': return this.createTable(ws, msg, err);
      case 'quickPlay': return this.quickPlay(ws, msg, err);
      case 'joinTable': return this.withTable(msg, err, (t) => this.joinTable(me, t, err));
      case 'leaveTable': return this.withTable(msg, err, (t) => this.leaveTable(me, t, err));
      case 'addBot': return this.withTable(msg, err, (t) => this.addBot(me, t, msg.level, err));
      case 'removeSeat': return this.withTable(msg, err, (t) => this.removeSeat(me, t, msg.seat, err));
      case 'startTable': return this.withTable(msg, err, (t) => this.startTable(me, t, err));
      case 'action': return this.withTable(msg, err, (t) => this.playerAction(me, t, msg.action, err));
      default: return err(`Unknown message ${msg.type}`);
    }
  }

  withTable(msg, err, fn) {
    const t = this.tables.get(msg.tableId);
    if (!t) return err('That table no longer exists');
    return fn(t);
  }

  hello(ws, msg) {
    let id = typeof msg.playerId === 'string' && ID_RE.test(msg.playerId) ? msg.playerId : null;
    let p = id && this.players.get(id);
    if (!p) {
      id = id ?? newId(16);
      p = { id, name: '', sockets: new Set() };
      this.players.set(id, p);
    }
    const name = cleanName(msg.name);
    if (name) p.name = name;
    if (!p.name) p.name = `Player ${id.slice(0, 4)}`;
    if (ws.player && ws.player !== p) ws.player.sockets.delete(ws);
    ws.player = p;
    p.sockets.add(ws);
    this.save();
    this.send(ws, { type: 'welcome', playerId: p.id, tag: publicTag(p.id), name: p.name });
    this.send(ws, { type: 'games', games: this.gamesSummary(), online: this.onlineSummary() });
    this.send(ws, { type: 'mine', tables: this.myTables(p.id) });
    if (msg.view) this.setView(ws, msg.view);
    this.touchPlayerTables(p.id); // seat now shows as connected
    this.broadcastGames();
  }

  setView(ws, view) {
    const v = view && typeof view === 'object' ? view : { type: 'home' };
    if (v.type === 'lobby' && this.games.has(v.gameId)) ws.view = { type: 'lobby', gameId: v.gameId };
    else if (v.type === 'table' && typeof v.tableId === 'string') ws.view = { type: 'table', tableId: v.tableId };
    else ws.view = { type: 'home' };
    if (ws.view.type === 'lobby') this.send(ws, this.lobbyMsg(ws.view.gameId));
    if (ws.view.type === 'table') {
      const t = this.tables.get(ws.view.tableId);
      this.send(ws, t ? this.tableMsg(t, ws.player) : { type: 'table', tableId: ws.view.tableId, missing: true });
    }
    if (ws.view.type === 'home') this.send(ws, { type: 'mine', tables: this.myTables(ws.player.id) });
    this.broadcastGames();
  }

  // ---------- tables ----------
  parseOptions(game, raw) {
    const out = {};
    for (const o of game.options) {
      const v = raw?.[o.key];
      out[o.key] = o.choices.some((c) => c.value === v) ? v : o.default;
    }
    return out;
  }

  newTable(game, host, options) {
    const now = Date.now();
    const t = {
      id: newId(6), gameId: game.id, status: 'waiting', options,
      seats: [{ playerId: host.id, name: host.name }], hostId: host.id,
      state: null, deadline: null, createdAt: now, updatedAt: now, startedAt: null, finishedAt: null,
    };
    this.tables.set(t.id, t);
    return t;
  }

  createTable(ws, msg, err) {
    const game = this.games.get(msg.gameId);
    if (!game) return err('Unknown game');
    const t = this.newTable(game, ws.player, this.parseOptions(game, msg.options));
    this.log(`${ws.player.name} opened table ${t.id} (${game.id})`);
    // A one-player game (Solitaire) has nobody to wait for, so it starts at once.
    if (game.maxPlayers === 1) this.startTable(ws.player, t, err);
    this.send(ws, { type: 'tableCreated', tableId: t.id, ref: msg.ref });
    if (game.maxPlayers !== 1) this.changed(t);
  }

  // One human against N bots, started straight away.
  quickPlay(ws, msg, err) {
    const game = this.games.get(msg.gameId);
    if (!game) return err('Unknown game');
    if (typeof game.bot !== 'function') return err('This game has no computer players');
    // watch: computers only, the creator looks on (and still counts as host).
    const watch = !!msg.watch;
    const humans = watch ? 0 : 1;
    const bots = Math.max(game.minPlayers - humans, Math.min(game.maxPlayers - humans, Number(msg.bots) || 1));
    const t = this.newTable(game, ws.player, this.parseOptions(game, msg.options));
    if (watch) t.seats = [];
    for (let i = 0; i < bots; i++) this.addBot(ws.player, t, msg.level, err, true);
    this.startTable(ws.player, t, err);
    this.send(ws, { type: 'tableCreated', tableId: t.id, ref: msg.ref });
  }

  joinTable(me, t, err) {
    const game = this.games.get(t.gameId);
    if (t.status !== 'waiting') return err('That game has already started');
    if (t.seats.some((s) => s.playerId === me.id)) return this.changed(t);
    if (t.seats.length >= game.maxPlayers) return err('That table is full');
    t.seats.push({ playerId: me.id, name: me.name });
    this.changed(t);
  }

  leaveTable(me, t, err) {
    const seat = t.seats.findIndex((s) => s.playerId === me.id);
    if (seat < 0) return err('You are not at that table');
    if (t.status === 'playing') {
      return this.playerAction(me, t, { type: 'resign' }, err);
    }
    if (t.status === 'over') return;
    t.seats.splice(seat, 1);
    if (!t.seats.some((s) => s.playerId)) { this.removeTable(t); this.broadcastAll(); this.sendMine(me); return; }
    if (t.hostId === me.id) t.hostId = t.seats.find((s) => s.playerId).playerId;
    this.changed(t);
    this.sendMine(me);
  }

  addBot(me, t, level, err, quiet = false) {
    const game = this.games.get(t.gameId);
    if (typeof game.bot !== 'function') return err('This game has no computer players');
    if (t.hostId !== me.id) return err('Only the host can add computer players');
    if (t.status !== 'waiting') return err('The game has already started');
    if (t.seats.length >= game.maxPlayers) return err('The table is full');
    const levels = game.botLevels.map((l) => l.value);
    const lv = levels.includes(level) ? level : levels[levels.length - 1] ?? 'normal';
    const label = game.botLevels.find((l) => l.value === lv)?.label ?? lv;
    const n = t.seats.filter((s) => s.bot).length + 1;
    t.seats.push({ playerId: null, bot: lv, name: `Bot ${n} (${label})` });
    if (!quiet) this.changed(t);
  }

  removeSeat(me, t, seat, err) {
    if (t.hostId !== me.id) return err('Only the host can do that');
    if (t.status !== 'waiting') return err('The game has already started');
    const s = t.seats[seat];
    if (!s || !s.bot) return err('Only computer players can be removed');
    t.seats.splice(seat, 1);
    this.changed(t);
  }

  startTable(me, t, err) {
    const game = this.games.get(t.gameId);
    if (t.hostId !== me.id) return err('Only the host can start');
    if (t.status !== 'waiting') return err('Already started');
    if (t.seats.length < game.minPlayers) return err(`Needs at least ${game.minPlayers} players`);
    t.state = game.setup(t.seats.length, t.options);
    t.status = 'playing';
    t.startedAt = Date.now();
    this.log(`Table ${t.id} started: ${t.seats.map((s) => s.name).join(', ')}`);
    this.afterMove(t);
  }

  playerAction(me, t, action, err) {
    const seat = t.seats.findIndex((s) => s.playerId === me.id);
    if (seat < 0) return err('You are not playing at this table');
    if (t.status !== 'playing') return err('The game is not in progress');
    const r = this.applyAt(t, seat, action);
    if (!r.ok) return err(r.error);
  }

  // Single entry point for every change to game state: the plug-in validates it.
  applyAt(t, seat, action) {
    const game = this.games.get(t.gameId);
    const r = game.applyAction(t.state, seat, action);
    if (!r.ok) return r;
    t.state = r.state;
    this.afterMove(t);
    return r;
  }

  afterMove(t) {
    const game = this.games.get(t.gameId);
    t.movedAt = Date.now();
    if (game.isOver(t.state)) {
      t.status = 'over';
      t.finishedAt = Date.now();
      t.deadline = null;
      this.log(`Table ${t.id} finished: ${JSON.stringify(game.result(t.state)?.ranking ?? null)}`);
    }
    this.schedule(t);
    this.changed(t);
  }

  // Arrange the next automatic move: a bot's turn or a human's turn timer.
  schedule(t) {
    const game = this.games.get(t.gameId);
    const seat = t.status === 'playing' ? game.currentSeat(t.state) : null;
    const occupant = seat === null || seat === undefined ? null : t.seats[seat];
    // A move made out of turn (a person racing on a shared puzzle, or daubing at Bingo) leaves the same bot on turn:
    // keep its pending move rather than restarting the delay, so quick tapping can't hold the computers back.
    const pending = this.timerSeat.get(t.id);
    if (occupant?.bot && this.timers.has(t.id) && pending === seat) return;
    clearTimeout(this.timers.get(t.id));
    this.timers.delete(t.id);
    this.timerSeat.delete(t.id);
    t.deadline = null;
    if (!occupant) return;
    if (occupant.bot) {
      const h = setTimeout(() => this.runAuto(t.id, seat, (s) => game.bot(s, seat, occupant.bot)), this.botDelayMs);
      this.timers.set(t.id, h);
      this.timerSeat.set(t.id, seat);
      return;
    }
    const secs = t.options.turnSeconds;
    if (secs > 0 && typeof game.autoAction === 'function') {
      t.deadline = Date.now() + secs * 1000;
      const h = setTimeout(() => this.runAuto(t.id, seat, (s) => game.autoAction(s, seat)), secs * 1000);
      this.timers.set(t.id, h);
    }
  }

  runAuto(tableId, seat, pick) {
    this.timers.delete(tableId);
    this.timerSeat.delete(tableId);
    const t = this.tables.get(tableId);
    if (!t || t.status !== 'playing') return;
    const game = this.games.get(t.gameId);
    if (game.currentSeat(t.state) !== seat) return;
    const action = pick(t.state);
    const r = action && this.applyAt(t, seat, action);
    if (!r?.ok) {
      this.log(`Automatic move failed at ${tableId}: ${r?.error ?? 'no legal move'}; resigning seat ${seat}`);
      this.applyAt(t, seat, { type: 'resign' });
    }
  }

  removeTable(t) {
    clearTimeout(this.timers.get(t.id));
    this.timerSeat.delete(t.id);
    this.timers.delete(t.id);
    this.tables.delete(t.id);
    this.save();
  }

  // ---------- views & broadcasting ----------
  isOnline(playerId) {
    return (this.players.get(playerId)?.sockets.size ?? 0) > 0;
  }

  seatInfo(t) {
    return t.seats.map((s, i) => ({
      seat: i, name: s.name, bot: s.bot ?? null, host: !!s.playerId && s.playerId === t.hostId,
      online: s.bot ? true : this.isOnline(s.playerId),
    }));
  }

  tableSummary(t) {
    const g = this.games.get(t.gameId);
    return {
      id: t.id, gameId: t.gameId, status: t.status, options: t.options,
      seats: this.seatInfo(t), minPlayers: g.minPlayers, maxPlayers: g.maxPlayers,
      createdAt: t.createdAt,
    };
  }

  tableMsg(t, player) {
    const game = this.games.get(t.gameId);
    const yourSeat = player ? t.seats.findIndex((s) => s.playerId === player.id) : -1;
    return {
      type: 'table',
      table: {
        ...this.tableSummary(t),
        yourSeat,
        isHost: !!player && t.hostId === player.id,
        view: t.state ? game.view(t.state, yourSeat) : null,
        currentSeat: t.state ? game.currentSeat(t.state) : null,
        deadline: t.deadline,
        serverNow: Date.now(),
        result: t.state ? game.result(t.state) : null,
      },
    };
  }

  lobbyMsg(gameId) {
    const tables = [...this.tables.values()].filter((t) => t.gameId === gameId)
      .sort((a, b) => a.createdAt - b.createdAt).map((t) => this.tableSummary(t));
    return { type: 'lobby', gameId, tables };
  }

  gamesSummary() {
    const out = [];
    for (const g of this.games.values()) {
      const waiting = new Set();
      for (const p of this.players.values()) {
        for (const ws of p.sockets) if (ws.view.type === 'lobby' && ws.view.gameId === g.id) waiting.add(p.id);
      }
      let playing = 0, open = 0;
      for (const t of this.tables.values()) {
        if (t.gameId !== g.id) continue;
        if (t.status === 'playing') playing++;
        if (t.status === 'waiting') {
          open++;
          for (const s of t.seats) if (s.playerId && this.isOnline(s.playerId)) waiting.add(s.playerId);
        }
      }
      out.push({ ...publicInfo(g), waiting: waiting.size, playing, open });
    }
    return out;
  }

  // Who is connected and what each is doing, for the home page's "who's online" strip:
  // playing (seated at a running table) > waiting (seated at an open table) > watching a table > in a lobby > browsing.
  onlineSummary() {
    // A running game counts only while it's open on one of the player's screens or had a move in the last
    // 10 minutes, so games left unfinished against the computer don't make someone look busy forever.
    const rank = { playing: 4, waiting: 3, watching: 2, lobby: 1, home: 0 };
    const now = Date.now();
    const out = [];
    for (const p of this.players.values()) {
      if (!p.sockets.size) continue;
      const doing = [];
      const viewing = new Set([...p.sockets].filter((ws) => ws.view.type === 'table').map((ws) => ws.view.tableId));
      for (const t of this.tables.values()) {
        if (t.status === 'over' || !t.seats.some((s) => s.playerId === p.id)) continue;
        if (t.status === 'playing' && !viewing.has(t.id) && now - (t.movedAt ?? t.startedAt ?? 0) > ACTIVE_MS) continue;
        doing.push({ what: t.status === 'playing' ? 'playing' : 'waiting', gameId: t.gameId, tableId: t.id,
          people: t.seats.filter((s) => s.playerId).length, bots: t.seats.filter((s) => s.bot).length });
      }
      for (const ws of p.sockets) {
        const v = ws.view;
        if (v.type === 'table' && this.tables.has(v.tableId) && !doing.some((d) => d.tableId === v.tableId)) {
          const t = this.tables.get(v.tableId);
          doing.push({ what: 'watching', gameId: t.gameId, tableId: t.id });
        } else if (v.type === 'lobby' && !doing.some((d) => d.what === 'lobby' && d.gameId === v.gameId)) {
          doing.push({ what: 'lobby', gameId: v.gameId });
        }
      }
      doing.sort((a, b) => rank[b.what] - rank[a.what]);
      out.push({ tag: publicTag(p.id), name: p.name, doing });
    }
    return out.sort((a, b) => (rank[b.doing[0]?.what ?? 'home'] - rank[a.doing[0]?.what ?? 'home']) || a.name.localeCompare(b.name));
  }

  myTables(playerId) {
    return [...this.tables.values()]
      .filter((t) => t.status !== 'over' && t.seats.some((s) => s.playerId === playerId))
      .map((t) => ({ ...this.tableSummary(t), gameName: this.games.get(t.gameId).name }));
  }

  *sockets() {
    for (const p of this.players.values()) for (const ws of p.sockets) yield ws;
  }

  changed(t) {
    t.updatedAt = Date.now();
    this.save();
    const lobby = this.lobbyMsg(t.gameId);
    for (const ws of this.sockets()) {
      if (ws.view.type === 'table' && ws.view.tableId === t.id) this.send(ws, this.tableMsg(t, ws.player));
      else if (ws.view.type === 'lobby' && ws.view.gameId === t.gameId) this.send(ws, lobby);
    }
    for (const s of t.seats) {
      const p = s.playerId && this.players.get(s.playerId);
      if (p) this.sendMine(p);
    }
    this.broadcastGames();
  }

  sendMine(p) {
    const msg = { type: 'mine', tables: this.myTables(p.id) };
    for (const ws of p.sockets) this.send(ws, msg);
  }

  touchPlayerTables(playerId) {
    for (const t of this.tables.values()) if (t.seats.some((s) => s.playerId === playerId)) this.changed(t);
  }

  broadcastGames() {
    const msg = { type: 'games', games: this.gamesSummary(), online: this.onlineSummary() };
    const json = JSON.stringify(msg);
    if (json === this.lastGamesJson) return;
    this.lastGamesJson = json;
    for (const ws of this.sockets()) if (ws.readyState === 1) ws.send(json);
  }

  broadcastAll() {
    const byGame = new Map();
    for (const ws of this.sockets()) {
      if (ws.view.type === 'lobby') {
        if (!byGame.has(ws.view.gameId)) byGame.set(ws.view.gameId, this.lobbyMsg(ws.view.gameId));
        this.send(ws, byGame.get(ws.view.gameId));
      } else if (ws.view.type === 'table' && !this.tables.has(ws.view.tableId)) {
        this.send(ws, { type: 'table', tableId: ws.view.tableId, missing: true });
      }
    }
    this.broadcastGames();
  }
}
