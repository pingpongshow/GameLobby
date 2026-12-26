// Zero Hour host for Game Night (plain http on the home network).
//
// - Serves the single-threaded WebAssembly engine (no SharedArrayBuffer, so no
//   HTTPS or certificates are needed) and a small English launcher page.
// - Serves the user's game files read-only from GAMEDATA_DIR in fixed 1 MiB
//   chunks at stable URLs (/gd/<path>?c=<n>&v=<version>). The engine reads them
//   on demand and the browser's normal HTTP cache keeps them, so the ~2.2 GB of
//   data is never downloaded up front or held in memory.
// - /lan is a WebSocket "virtual LAN switch": each browser in a room gets a
//   virtual IP 10.77.0.N and the server forwards the engine's UDP datagrams
//   (unicast and broadcast) between them, so the game's own Network (LAN)
//   screens and lockstep netcode work unchanged.
// - /api/status feeds the Game Night home page (players online, LAN rooms).
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8687);
const WEB_DIR = process.env.WEB_DIR || '/app/web';
const GAMEDATA_DIR = process.env.GAMEDATA_DIR || '/gamedata';
const FONTS_DIR = process.env.FONTS_DIR || '/app/fonts';
const MAPS_DIR = process.env.MAPS_DIR || '/maps';
const CHUNK = 1 << 20;
const LOBBY_PORT = 8086; // the engine's LAN lobby (discovery/chat) UDP port
const log = (...a) => console.log(new Date().toISOString(), ...a);

// ---------- game data manifest ----------
// The engine expects Zero Hour in GameData/ and the base game in
// GameDataGenerals/ (ZH reuses Generals' terrain, models and textures). Only
// what the engine reads is published: top-level *.big archives plus Data/ and
// Maps/. Everything else in the install (installers, readmes, mod leftovers
// such as *.gib) is ignored.
const ROOTS = [
  { prefix: 'GameData/', dir: 'ZeroHour' },
  { prefix: 'GameDataGenerals/', dir: 'Generals' },
];
export const REQUIRED = [
  'GameData/INIZH.big', 'GameData/W3DZH.big', 'GameData/TexturesZH.big', 'GameData/WindowZH.big', 'GameData/EnglishZH.big',
  'GameDataGenerals/INI.big', 'GameDataGenerals/Terrain.big', 'GameDataGenerals/W3D.big', 'GameDataGenerals/Textures.big',
  'GameData/fonts/arial.ttf',
];

function walk(dir, rel, out) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(abs, r, out);
    else if (e.isFile()) out.push({ rel: r, abs });
  }
}

export function buildManifest(gamedataDir = GAMEDATA_DIR, fontsDir = FONTS_DIR) {
  const files = [];
  for (const root of ROOTS) {
    const found = [];
    walk(path.join(gamedataDir, root.dir), '', found);
    for (const f of found) {
      const top = !f.rel.includes('/');
      const keep = (top && /\.big$/i.test(f.rel)) || /^(Data|Maps)\//i.test(f.rel);
      if (keep) files.push({ path: root.prefix + f.rel, abs: f.abs });
    }
  }
  // Fonts: the game ships none; the engine looks for fonts/arial.ttf etc.
  const fonts = [];
  walk(fontsDir, '', fonts);
  for (const f of fonts) if (/\.ttf$/i.test(f.rel)) files.push({ path: 'GameData/fonts/' + f.rel, abs: f.abs });

  for (const f of files) {
    const st = fs.statSync(f.abs);
    f.size = st.size;
    f.v = `${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}`;
  }
  const byPath = new Map(files.map((f) => [f.path, f]));
  const totalBytes = files.reduce((a, f) => a + f.size, 0);
  const missing = REQUIRED.filter((p) => !byPath.has(p));
  return { files, byPath, totalBytes, missing };
}

// ---------- custom maps ----------
// One folder per map: <maps>/<Name>/<Name>.map plus its optional preview and
// text files. The launcher copies these into the player's own Maps folder
// before the engine starts, because that is the only folder it scans for maps.
const MAP_PREFIX = 'CustomMaps/';
const MAP_EXTRAS = new Set(['map.ini', 'map.str', 'solo.ini', 'assetusage.txt']);

export function buildMaps(mapsDir = MAPS_DIR) {
  const maps = [], skipped = [], byPath = new Map(), seen = new Set();
  let dirs = [];
  try { dirs = fs.readdirSync(mapsDir, { withFileTypes: true }); } catch { /* no maps folder: no custom maps */ }
  dirs = dirs.filter((d) => d.isDirectory() && !/^[.@]/.test(d.name)).sort((a, b) => a.name.localeCompare(b.name));
  for (const d of dirs) {
    const lower = d.name.toLowerCase();
    if (seen.has(lower)) { skipped.push({ name: d.name, why: 'same name as another map' }); continue; }
    try {
      const dir = path.join(mapsDir, d.name);
      const files = [];
      let hasMap = false;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const n = e.name.toLowerCase();
        const isMap = n === lower + '.map';
        if (!e.isFile() || !(isMap || n === lower + '.tga' || MAP_EXTRAS.has(n))) continue;
        const abs = path.join(dir, e.name);
        const st = fs.statSync(abs);
        if (isMap && st.size > 0) hasMap = true;
        files.push({ path: `${MAP_PREFIX}${d.name}/${e.name}`, abs, size: st.size, v: `${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}` });
      }
      if (!hasMap) { skipped.push({ name: d.name, why: `no ${d.name}.map inside` }); continue; }
      seen.add(lower);
      maps.push({ name: d.name, files });
      for (const f of files) byPath.set(f.path, f);
    } catch (e) { skipped.push({ name: d.name, why: e.code || e.message }); }
  }
  return { maps, skipped, byPath };
}

// ---------- virtual LAN ----------
const VNET = (10 << 24) | (77 << 16);
const RELAY_VIP = (VNET | 1) >>> 0;
const BROADCAST = 0xffffffff;
const HDR = 12;

const vipStr = (v) => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255].join('.');
const cleanRoom = (s) => (String(s || 'lan').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'lan');
const cleanName = (s) => String(s || '').replace(/[^\p{L}\p{N} _.'-]/gu, '').trim().slice(0, 24);

export class VirtualLan {
  constructor() { this.rooms = new Map(); }

  join(ws, roomName, name) {
    roomName = cleanRoom(roomName);
    let room = this.rooms.get(roomName);
    if (!room) { room = { name: roomName, members: new Map() }; this.rooms.set(roomName, room); }
    let n = 2; // .1 is the relay itself
    while (room.members.has((VNET | n) >>> 0) && n < 250) n++;
    if (n >= 250) return null;
    const vip = (VNET | n) >>> 0;
    const member = { ws, vip, name: cleanName(name) || `Player ${n - 1}`, lastGame: 0 };
    room.members.set(vip, member);
    return { room, member };
  }

  leave(room, member) {
    room.members.delete(member.vip);
    if (!room.members.size) this.rooms.delete(room.name);
  }

  // Forward one datagram frame: u32 srcIP | u16 srcPort | u32 dstIP | u16 dstPort | payload
  relay(room, from, buf) {
    if (buf.length < HDR) return 0;
    buf.writeUInt32LE(from.vip, 0); // never trust the sender's own address
    const dst = buf.readUInt32LE(6) >>> 0;
    if (buf.readUInt16LE(10) !== LOBBY_PORT) from.lastGame = Date.now();
    let sent = 0;
    const send = (m) => {
      if (m.ws.readyState === 1 && m.ws.bufferedAmount < 4 * 1024 * 1024) { m.ws.send(buf, { binary: true }); sent++; }
    };
    if (dst === BROADCAST || (dst & 0xff) === 0xff) {
      for (const m of room.members.values()) if (m !== from) send(m);
    } else {
      const m = room.members.get(dst);
      if (m && m !== from) send(m);
    }
    return sent;
  }

  peers(room) {
    return [...room.members.values()].map((m) => ({ name: m.name, ip: vipStr(m.vip) }));
  }

  summary() {
    const now = Date.now();
    return [...this.rooms.values()].map((r) => ({
      name: r.name,
      players: [...r.members.values()].map((m) => ({ name: m.name, ip: vipStr(m.vip), inGame: now - m.lastGame < 5000 })),
    }));
  }
}

// ---------- HTTP ----------
export function start({ port = PORT, webDir = WEB_DIR, gamedataDir = GAMEDATA_DIR, fontsDir = FONTS_DIR, mapsDir = MAPS_DIR, quiet = false } = {}) {
  const say = quiet ? () => {} : log;
  let manifest = buildManifest(gamedataDir, fontsDir);
  say(`Game data: ${manifest.files.length} files, ${(manifest.totalBytes / 1e9).toFixed(2)} GB` +
    (manifest.missing.length ? `; MISSING: ${manifest.missing.join(', ')}` : ''));
  let custom, mapsLogged = '';
  // Read again on every page load, so a new map needs no restart.
  const scanMaps = () => {
    custom = buildMaps(mapsDir);
    const line = `Custom maps: ${custom.maps.length}` + custom.skipped.map((s) => `; skipped "${s.name}" (${s.why})`).join('');
    if (line !== mapsLogged) say(mapsLogged = line);
  };
  scanMaps();
  const lan = new VirtualLan();

  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);

  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.get('/api/status', (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store');
    const rooms = lan.summary();
    const players = rooms.flatMap((r) => r.players);
    res.json({
      ok: true,
      dataReady: manifest.missing.length === 0,
      missing: manifest.missing,
      customMaps: custom.maps.length,
      skippedMaps: custom.skipped,
      online: players.length,
      inGame: players.filter((p) => p.inGame).length,
      rooms,
    });
  });

  app.get('/gd/manifest.json', (req, res) => {
    if (req.query.rescan) manifest = buildManifest(gamedataDir, fontsDir);
    scanMaps();
    res.setHeader('Cache-Control', 'no-cache');
    res.json({
      chunk: CHUNK,
      totalBytes: manifest.totalBytes,
      missing: manifest.missing,
      files: manifest.files.map((f) => ({ p: f.path, s: f.size, v: f.v })),
      maps: custom.maps.map((m) => ({ name: m.name, files: m.files.map((f) => ({ p: f.path, s: f.size, v: f.v })) })),
    });
  });

  // One fixed-size chunk of one game file, at a stable URL per (file
  // version, chunk), so the browser caches it like any static file.
  app.get(/^\/gd\/(.+)$/, (req, res) => {
    const f = manifest.byPath.get(req.params[0]) || custom.byPath.get(req.params[0]);
    const c = Number(req.query.c);
    if (!f || !Number.isInteger(c) || c < 0 || (c > 0 && c * CHUNK >= f.size)) return res.status(404).end();
    if (req.query.v !== f.v) return res.status(409).type('text').send('stale file version; reload');
    const startAt = c * CHUNK;
    const len = Math.max(0, Math.min(CHUNK, f.size - startAt));
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(len));
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    if (len === 0) return res.end();
    fs.createReadStream(f.abs, { start: startAt, end: startAt + len - 1 }).on('error', () => res.destroy()).pipe(res);
  });

  // Engine and launcher files change with each image build: always revalidate.
  app.use(express.static(webDir, {
    index: 'index.html',
    etag: true,
    setHeaders(res) { res.setHeader('Cache-Control', 'no-cache'); },
  }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/lan', maxPayload: 64 * 1024 });
  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://x');
    const joined = lan.join(ws, url.searchParams.get('room'), url.searchParams.get('name'));
    if (!joined) { ws.close(1013, 'room full'); return; }
    const { room, member } = joined;
    say(`LAN ${room.name}: ${member.name} joined as ${vipStr(member.vip)} (${room.members.size} in room)`);
    ws.send(JSON.stringify({ t: 'hello', vip: member.vip, relay: RELAY_VIP, ip: vipStr(member.vip), room: room.name, name: member.name }));
    const announce = () => {
      const msg = JSON.stringify({ t: 'peers', peers: lan.peers(room) });
      for (const m of room.members.values()) if (m.ws.readyState === 1) m.ws.send(msg);
    };
    announce();
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', (data, isBinary) => {
      if (isBinary) lan.relay(room, member, Buffer.isBuffer(data) ? data : Buffer.concat(data));
    });
    ws.on('close', () => {
      lan.leave(room, member);
      say(`LAN ${room.name}: ${member.name} (${vipStr(member.vip)}) left`);
      if (room.members.size) announce();
    });
  });
  // A tab loading a map runs that load on its main thread and can't answer
  // pings for a while, so allow about a minute before dropping it.
  const pinger = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) ws.missed = (ws.missed || 0) + 1; else ws.missed = 0;
      if (ws.missed >= 4) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, 15000);
  pinger.unref();
  server.on('close', () => clearInterval(pinger));

  server.listen(port, () => say(`Zero Hour listening on http://0.0.0.0:${server.address().port}/`));
  return server;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) start();
