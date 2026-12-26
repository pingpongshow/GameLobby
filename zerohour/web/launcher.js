// Game Night launcher for the Zero Hour WebAssembly engine (plain http, single-threaded).
//
// 1. Checks the browser (WebGL2, WebAssembly) and the server's game data.
// 2. On Play: joins the virtual LAN (WebSocket relay), downloads the engine,
//    restores saved settings/saves from IndexedDB and starts the engine with
//    storage mode 2 (game files read lazily over HTTP, see WebMain.cpp).
// 3. Shows the players on the virtual LAN while the game's Network lobby is open.
'use strict';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
const human = (b) => (b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.round(b / 1e3) + ' KB');

const gxLog = window.gxLog = []; // recent engine messages, for diagnostics
window.gxStats = { playClicked: 0, engineLoaded: 0, mainLoop: 0, menuShown: 0, chunksFetched: 0, bytesFetched: 0, fetchMs: 0, fps: 0 };

// ── Game files over HTTP ────────────────────────────────────────────────────
// Every file is split into fixed 1 MiB chunks at stable URLs. Reads are
// synchronous (the engine's fread() can't wait), so they use a synchronous
// XHR. The browser's HTTP cache keeps chunks between visits; a small in-memory
// LRU keeps the hot ones for this session.
const gxFiles = { list: [], chunk: 1 << 20, lru: new Map(), lruBytes: 0, lruMax: 384 << 20 };

function gxFetchChunkSync(entry, ci) {
  const url = 'gd/' + entry.p.split('/').map(encodeURIComponent).join('/') + '?c=' + ci + '&v=' + entry.v;
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const t0 = performance.now();
    try {
      const x = new XMLHttpRequest();
      x.open('GET', url, false);
      // Binary through a synchronous main-thread XHR: responseType can't be
      // set, so read it as x-user-defined text and keep the low byte.
      x.overrideMimeType('text/plain; charset=x-user-defined');
      x.send(null);
      if (x.status !== 200) throw new Error('HTTP ' + x.status + ' for ' + entry.p);
      const s = x.responseText;
      const n = s.length;
      const out = new Uint8Array(n);
      for (let i = 0; i < n; i++) out[i] = s.charCodeAt(i) & 0xff;
      gxStats.chunksFetched++; gxStats.bytesFetched += n; gxStats.fetchMs += performance.now() - t0;
      return out;
    } catch (e) { lastErr = e; }
  }
  console.error('[files] read failed', entry.p, ci, lastErr);
  throw lastErr;
}

function gxChunk(idx, ci) {
  const key = idx * 65536 + ci;
  const hit = gxFiles.lru.get(key);
  if (hit) { gxFiles.lru.delete(key); gxFiles.lru.set(key, hit); return hit; }
  const data = gxFetchChunkSync(gxFiles.list[idx], ci);
  gxFiles.lru.set(key, data);
  gxFiles.lruBytes += data.length;
  while (gxFiles.lruBytes > gxFiles.lruMax) {
    const [k, v] = gxFiles.lru.entries().next().value;
    gxFiles.lru.delete(k); gxFiles.lruBytes -= v.length;
  }
  return data;
}

// The engine's js-file backend only ever uses .length and .subarray() of a
// file's contents when reading, so this object stands in for the bytes.
class GxHttpFile {
  constructor(idx) { this.idx = idx; this.length = gxFiles.list[idx].s; }
  subarray(start, end) {
    end = Math.min(end === undefined ? this.length : end, this.length);
    if (!(end > start)) return new Uint8Array(0);
    const CH = gxFiles.chunk;
    const c0 = Math.floor(start / CH);
    if (Math.floor((end - 1) / CH) === c0) return gxChunk(this.idx, c0).subarray(start - c0 * CH, end - c0 * CH);
    const out = new Uint8Array(end - start);
    let pos = start;
    while (pos < end) {
      const ci = Math.floor(pos / CH);
      const data = gxChunk(this.idx, ci);
      const off = pos - ci * CH;
      const n = Math.min(data.length - off, end - pos);
      out.set(data.subarray(off, off + n), pos - start);
      pos += n;
    }
    return out;
  }
}

// ── Saves and settings (IndexedDB; works on plain http) ─────────────────────
const gxSaves = {
  db: null,
  open() {
    return new Promise((resolve) => {
      let req;
      try { req = indexedDB.open('zerohour-userdata', 1); } catch { resolve(null); return; }
      req.onupgradeneeded = () => req.result.createObjectStore('files');
      req.onsuccess = () => { this.db = req.result; resolve(this.db); };
      req.onerror = () => resolve(null);
    });
  },
  all() {
    return new Promise((resolve) => {
      if (!this.db) { resolve([]); return; }
      const out = [];
      const cur = this.db.transaction('files').objectStore('files').openCursor();
      cur.onsuccess = () => {
        const c = cur.result;
        if (!c) { resolve(out); return; }
        out.push({ path: 'userdata/' + c.key, data: c.value instanceof ArrayBuffer ? c.value : c.value.buffer });
        c.continue();
      };
      cur.onerror = () => resolve(out);
    });
  },
  put(path, bytes) {
    if (!this.db || gxMaps.isServerFile('userdata/' + path)) return;
    try { this.db.transaction('files', 'readwrite').objectStore('files').put(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), path); } catch (e) { console.warn('[saves]', e); }
  },
};

// The engine's LAN lobby takes the player name from UserName in Network.ini
// (quoted-printable UTF-16LE: letters and digits as-is, other bytes as _XX),
// falling back to the machine name ("emscripten"). Put the launcher's name there.
const NETWORK_INI = 'userdata/GeneralsX/GeneralsZH/Network.ini';
function gxEncodeName(name) {
  let out = '';
  const byte = (b) => (/[A-Za-z0-9]/.test(String.fromCharCode(b)) ? String.fromCharCode(b) : '_' + b.toString(16).toUpperCase().padStart(2, '0'));
  for (const ch of name) { const u = ch.charCodeAt(0); out += byte(u & 0xff) + byte(u >> 8); }
  return out;
}
function gxWithLanName(files, name) {
  const i = files.findIndex((f) => f.path === NETWORK_INI);
  const old = i >= 0 ? new TextDecoder().decode(files[i].data) : '';
  const lines = old.split(/\r?\n/).filter((l) => l.trim() && !/^\s*UserName\s*=/.test(l));
  lines.unshift('UserName = ' + gxEncodeName(name));
  const entry = { path: NETWORK_INI, data: new TextEncoder().encode(lines.join('\n') + '\n').buffer };
  return i >= 0 ? files.map((f, j) => (j === i ? entry : f)) : [...files, entry];
}

// ── Custom maps from the server ─────────────────────────────────────────────
// The engine only looks for extra maps in the player's own Maps folder, so the
// server's maps are put there at each start. They are never saved in the
// browser: a map removed or replaced on the server changes for everyone.
const MAPS_ROOT = 'userdata/GeneralsX/GeneralsZH/Maps/';
const PREVIEWS_ROOT = 'userdata/GeneralsX/GeneralsZH/MapPreviews/';
const gxMaps = {
  paths: new Set(), // lower case, as the engine ignores case
  // MapCache.ini is the engine's index of this folder. It spots changes by file
  // size alone, so it is rebuilt each time rather than kept.
  isServerFile(p) { p = p.toLowerCase(); return p === (MAPS_ROOT + 'MapCache.ini').toLowerCase() || this.paths.has(p); },
  async fetchFile(f) {
    const out = new Uint8Array(f.s);
    for (let c = 0; c * gxFiles.chunk < f.s; c++) {
      const r = await fetch('gd/' + f.p.split('/').map(encodeURIComponent).join('/') + '?c=' + c + '&v=' + f.v);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      out.set(new Uint8Array(await r.arrayBuffer()), c * gxFiles.chunk);
    }
    return { path: MAPS_ROOT + f.p.slice('CustomMaps/'.length), data: out.buffer };
  },
  // A map that can't be read is left out whole; it never stops the game.
  async load() {
    this.paths.clear();
    const out = [];
    let maps = [];
    try { maps = (await (await fetch('gd/manifest.json', { cache: 'no-cache' })).json()).maps || []; } catch (e) { console.warn('[maps]', e); }
    const queue = [...maps];
    const worker = async () => {
      for (let m; (m = queue.shift());) {
        try {
          const files = await Promise.all(m.files.map((f) => this.fetchFile(f)));
          // The engine shows a preview from its own MapPreviews copy, but can't
          // write that copy for these maps: it leaves a '/' in the file name, so
          // the copy needs a folder that isn't there. Put it in place ourselves.
          const tga = files.find((f) => /\.tga$/i.test(f.path));
          if (tga) {
            const n = m.name.toLowerCase();
            files.push({ path: `${PREVIEWS_ROOT}userdata_maps_${n}/${n}.tga`, data: tga.data.slice(0) });
          }
          for (const f of files) { out.push(f); this.paths.add(f.path.toLowerCase()); }
        } catch (e) { console.warn('[maps] left out', m.name, e); }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    return out;
  },
};

// ── Virtual LAN over the server's WebSocket relay ───────────────────────────
const gxLan = {
  ws: null, vip: 0, relay: 0, peers: [], room: 'lan', name: '', retry: 0, ready: null,
  connect(name, room) {
    this.name = name; this.room = room;
    this.ready = new Promise((resolve) => { this._resolve = resolve; });
    this._open();
    // Don't hold up the game if the relay is unreachable; LAN play just won't find anyone.
    return Promise.race([this.ready, new Promise((r) => setTimeout(r, 4000))]);
  },
  _open() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/lan?room=${encodeURIComponent(this.room)}&name=${encodeURIComponent(this.name)}`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    const peer = { send: (buf) => { if (ws.readyState === 1) ws.send(buf); }, onMsg: null, destroy() {} };
    ws.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) { if (peer.onMsg) peer.onMsg(ev.data); return; }
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === 'hello') {
        this.vip = m.vip >>> 0; this.relay = m.relay >>> 0; this.retry = 0;
        gxNet.removePeer(this.relay);
        gxNet.setSelf(this.vip, false, this.relay);
        gxNet.addPeer(this.relay, peer);
        gxNet.meshEpoch++;
        console.log('[lan] joined room', m.room, 'as', m.ip);
        if (this._resolve) { this._resolve(); this._resolve = null; }
      } else if (m.t === 'peers') {
        this.peers = m.peers || [];
        gxNet.meshEpoch++; // makes the engine re-announce its game right away
        gxRenderPeers();
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      const wait = Math.min(10000, 1000 * 2 ** this.retry++);
      console.warn('[lan] relay connection closed; retrying in', wait, 'ms');
      setTimeout(() => this._open(), wait);
    };
  },
};

function gxRenderPeers() {
  $('mp-room').textContent = '· room ' + gxLan.room;
  const ul = $('mp-peers');
  ul.textContent = '';
  for (const p of gxLan.peers) {
    const li = document.createElement('li');
    li.textContent = p.name + (p.ip === gxVipToString(gxLan.vip) ? ' (you)' : '');
    ul.appendChild(li);
  }
}
// Called by the engine when its LAN lobby opens/closes.
window.gxShowMultiplayer = () => { gxRenderPeers(); $('gx-mp').hidden = false; };
window.gxHideMultiplayer = () => { $('gx-mp').hidden = true; };

// ── Launcher UI ─────────────────────────────────────────────────────────────
function check(text, cls) {
  const d = document.createElement('div');
  d.className = cls; d.textContent = text;
  $('checks').appendChild(d);
}
function detail(text) { $('detail').textContent = text; }
function progress(frac) { $('bar').style.width = Math.max(0, Math.min(100, frac * 100)).toFixed(1) + '%'; }
function fail(msg) {
  $('error').hidden = false; $('error').textContent = msg;
  $('play').disabled = true; $('play').textContent = 'Can’t start';
}

async function preflight() {
  const hub = new URL(location.href); hub.port = '8686'; hub.pathname = '/'; hub.search = ''; hub.hash = '';
  $('hub-link').href = hub.href;
  $('name').value = store.get('zh-name', '');
  $('fps').value = store.get('zh-fps', '30');
  $('room').value = store.get('zh-room', '');
  let ok = true;

  const gl = document.createElement('canvas').getContext('webgl2');
  if (gl) {
    const s3tc = !!gl.getExtension('WEBGL_compressed_texture_s3tc');
    check('WebGL 2 graphics' + (s3tc ? '' : ' (no S3TC; textures are decoded on the CPU, slower)'), s3tc ? 'ok' : 'warn');
  } else { check('WebGL 2 is not available in this browser', 'bad'); ok = false; }
  if (typeof WebAssembly === 'object') check('WebAssembly', 'ok'); else { check('WebAssembly is not available', 'bad'); ok = false; }
  if (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches) check('Touch-only device: you need a mouse and keyboard', 'warn');

  try {
    const r = await fetch('gd/manifest.json', { cache: 'no-cache' });
    const m = await r.json();
    gxFiles.list = m.files; gxFiles.chunk = m.chunk;
    if (m.missing && m.missing.length) { check('Game files missing on the server: ' + m.missing.join(', '), 'bad'); ok = false; }
    else check(`Game files on the server: ${m.files.length} files, ${human(m.totalBytes)}`, 'ok');
    if (m.maps && m.maps.length) check(`Custom maps: ${m.maps.length}`, 'ok');
  } catch (e) { check('Can’t reach the game files on the server', 'bad'); ok = false; }

  $('play').textContent = ok ? 'Play' : 'Can’t start';
  $('play').disabled = !ok;
  return ok;
}

async function preloadEngine() {
  let buildId = 'dev';
  try { const r = await fetch('engine/build.json', { cache: 'no-cache' }); if (r.ok) buildId = (await r.json()).buildId || buildId; } catch {}
  const resp = await fetch('engine/GeneralsXZH.wasm?v=' + encodeURIComponent(buildId));
  if (!resp.ok) throw new Error('Engine download failed (HTTP ' + resp.status + ')');
  const total = +resp.headers.get('Content-Length') || 0;
  const reader = resp.body.getReader();
  const parts = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.byteLength;
    if (total) progress(0.05 + 0.45 * got / total);
    detail('Downloading the engine… ' + human(got) + (total ? ' of ' + human(total) : ''));
  }
  const bin = new Uint8Array(got); let pos = 0;
  for (const p of parts) { bin.set(p, pos); pos += p.byteLength; }
  return { bin, buildId };
}

function startEngine(wasmBinary, buildId, userFiles) {
  window.gxFiles = userFiles;                      // saves restored into /opfs/userdata
  window.gxIdbPutUserFile = (path, bytes) => gxSaves.put(path, bytes);
  gxInstallKeyGuard();
  gxInstallFocusGuard();
  const args = ['-nologo'];
  const extra = new URLSearchParams(location.search).get('args');
  if (extra) args.push(...extra.split(' ').filter(Boolean));
  const t0 = performance.now();

  return new Promise((resolve, reject) => {
    window.Module = {
      canvas: $('canvas'),
      arguments: args,
      wasmBinary,
      locateFile: (f) => 'engine/' + f + '?v=' + buildId,
      gxStorageMode: 2,
      // The engine puts these under /opfs/GameData/ (Zero Hour, its working
      // directory) or /opfs/GameDataGenerals/ (base game, keeps its prefix).
      gxHttpFiles: gxFiles.list.map((f) => ({ path: f.p.startsWith('GameData/') ? f.p.slice(9) : f.p })),
      gxHttpOpen: (i) => new GxHttpFile(i),
      gxFps: parseInt(store.get('zh-fps', '30'), 10),
      print: (t) => console.log('[game]', t),
      printErr: (t) => {
        if (!t.startsWith('[GX-ISSUE144]')) {
          gxLog.push(t);
          if (gxLog.length > 4000) gxLog.splice(1000, 1000); // keep the start-up log
        }
        if (t.includes('mapping') && t.includes('game files')) detail('Mapping game files…');
        else if (t.includes('Initializing SDL3')) detail('Starting the game…');
        else if (t.includes('main loop armed')) {
          gxStats.mainLoop = performance.now();
          console.log('[launcher] engine running after', Math.round(gxStats.mainLoop - gxStats.playClicked), 'ms');
        }
        if (t.startsWith('[GX-ISSUE144]') || t.startsWith('[INI] ')) return;
        console.warn('[game]', t);
      },
      onRuntimeInitialized: () => {
        gxStats.engineLoaded = performance.now();
        try { gxReleaseBootstrapWasm(); } catch {}
        resolve();
      },
      onAbort: (why) => reject(new Error('The engine stopped: ' + why)),
    };
    const s = document.createElement('script');
    s.src = 'engine/GeneralsXZH.js?v=' + encodeURIComponent(buildId);
    s.onerror = () => reject(new Error('Couldn’t load the engine script'));
    document.body.appendChild(s);
    detail('Starting the engine… (' + Math.round(performance.now() - t0) + ' ms)');
  });
}

function startStats() {
  const show = new URLSearchParams(location.search).has('stats') || store.get('zh-stats', '') === '1';
  let lastFrames = 0, lastT = performance.now();
  setInterval(() => {
    const now = performance.now();
    const frames = (window.Module && Module.gxFrames) | 0;
    gxStats.fps = Math.round(((frames - lastFrames) * 1000 / (now - lastT)) * 10) / 10;
    if (!gxStats.menuShown && frames > 60) gxStats.menuShown = now;
    lastFrames = frames; lastT = now;
    if (show) {
      $('gx-stats').hidden = false;
      $('gx-stats').textContent = `${gxStats.fps} fps · files ${human(gxStats.bytesFetched)} in ${gxStats.chunksFetched} reads` +
        (gxLan.vip ? ` · LAN ${gxVipToString(gxLan.vip)} (${gxLan.peers.length})` : '');
    }
  }, 1000);
}

window.gxOnEngineExit = () => location.reload();

async function play() {
  gxStats.playClicked = performance.now();
  const name = ($('name').value || '').trim().slice(0, 12) || 'Commander';
  const room = ($('room').value || '').trim().toLowerCase() || 'lan';
  store.set('zh-name', $('name').value.trim()); store.set('zh-fps', $('fps').value); store.set('zh-room', $('room').value.trim());
  $('play').disabled = true; $('play').textContent = 'Starting…';
  $('progress').hidden = false; progress(0.02);
  try {
    detail('Joining the network…');
    const lan = gxLan.connect(name, room);
    const engine = preloadEngine();
    await gxSaves.open();
    detail('Loading custom maps…');
    const maps = await gxMaps.load();
    const saved = (await gxSaves.all()).filter((f) => !gxMaps.isServerFile(f.path));
    const userFiles = [...gxWithLanName(saved, name), ...maps];
    const [{ bin, buildId }] = await Promise.all([engine, lan]);
    progress(0.6);
    detail('Starting the engine…');
    // Let the progress paint before the synchronous engine start takes over the page.
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
    await startEngine(bin, buildId, userFiles);
    $('gx-overlay').hidden = true;
    startStats();
    $('canvas').focus();
  } catch (e) {
    console.error(e);
    $('gx-overlay').hidden = false;
    fail((e && e.message) || String(e));
  }
}

$('play').addEventListener('click', play);
preflight();
