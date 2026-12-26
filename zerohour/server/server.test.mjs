import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { start, buildManifest, buildMaps, REQUIRED } from './server.mjs';

let tmp, server, base;
const CH = 1 << 20;

function put(rel, bytes) {
  const p = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, bytes);
}

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zh-'));
  for (const r of REQUIRED) {
    const [root, ...rest] = r.split('/');
    const dir = root === 'GameData' ? (rest[0] === 'fonts' ? 'fonts' : 'gamedata/ZeroHour') : 'gamedata/Generals';
    put(path.join(dir, rest[0] === 'fonts' ? rest.slice(1).join('/') : rest.join('/')), Buffer.from(r));
  }
  // A file spanning three chunks with a known pattern.
  const big = Buffer.alloc(2 * CH + 123);
  for (let i = 0; i < big.length; i++) big[i] = (i * 7) & 0xff;
  put('gamedata/ZeroHour/Big.big', big);
  put('gamedata/ZeroHour/Data/Scripts/SkirmishScripts.scb', Buffer.from('scb'));
  put('gamedata/ZeroHour/00swpatch.gib', Buffer.from('mod leftover'));
  put('gamedata/ZeroHour/Install/readme.txt', Buffer.from('no'));
  put('gamedata/ZeroHour/sub/Nested.big', Buffer.from('nested'));
  put('web/index.html', '<!doctype html><title>t</title>');
  put('maps/Desert Duel/Desert Duel.map', Buffer.from('a map'));
  put('maps/Desert Duel/desert duel.TGA', Buffer.from('preview'));
  put('maps/Desert Duel/map.ini', Buffer.from('ini'));
  put('maps/Desert Duel/setup.exe', Buffer.from('no'));
  put('maps/Wrong Name/Other.map', Buffer.from('x'));
  server = start({ mapsDir: path.join(tmp, 'maps'), port: 0, webDir: path.join(tmp, 'web'), gamedataDir: path.join(tmp, 'gamedata'), fontsDir: path.join(tmp, 'fonts'), quiet: true });
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('manifest publishes top-level .big files, Data/ and fonts only', () => {
  const m = buildManifest(path.join(tmp, 'gamedata'), path.join(tmp, 'fonts'));
  const paths = m.files.map((f) => f.path);
  assert.ok(paths.includes('GameData/Big.big'));
  assert.ok(paths.includes('GameData/Data/Scripts/SkirmishScripts.scb'));
  assert.ok(paths.includes('GameDataGenerals/INI.big'));
  assert.ok(paths.includes('GameData/fonts/arial.ttf'));
  assert.ok(!paths.some((p) => p.endsWith('.gib') || p.includes('readme') || p.includes('Nested')));
  assert.deepEqual(m.missing, []);
});

test('manifest reports missing required files', () => {
  const m = buildManifest(path.join(tmp, 'nothing-here'), path.join(tmp, 'fonts'));
  assert.ok(m.missing.includes('GameData/INIZH.big'));
  assert.ok(!m.missing.includes('GameData/fonts/arial.ttf'));
});

test('chunks are served whole, cacheable and version-checked', async () => {
  const man = await (await fetch(base + '/gd/manifest.json')).json();
  assert.equal(man.chunk, CH);
  const f = man.files.find((x) => x.p === 'GameData/Big.big');
  assert.equal(f.s, 2 * CH + 123);
  const r1 = await fetch(`${base}/gd/GameData/Big.big?c=1&v=${f.v}`);
  assert.equal(r1.status, 200);
  assert.match(r1.headers.get('cache-control'), /immutable/);
  const b1 = Buffer.from(await r1.arrayBuffer());
  assert.equal(b1.length, CH);
  assert.equal(b1[0], (CH * 7) & 0xff);
  const last = Buffer.from(await (await fetch(`${base}/gd/GameData/Big.big?c=2&v=${f.v}`)).arrayBuffer());
  assert.equal(last.length, 123);
  assert.equal(last[122], ((2 * CH + 122) * 7) & 0xff);
  assert.equal((await fetch(`${base}/gd/GameData/Big.big?c=3&v=${f.v}`)).status, 404);
  assert.equal((await fetch(`${base}/gd/GameData/Big.big?c=0&v=stale`)).status, 409);
  assert.equal((await fetch(`${base}/gd/GameData/00swpatch.gib?c=0&v=x`)).status, 404);
  assert.equal((await fetch(`${base}/gd/..%2F..%2Fetc%2Fpasswd?c=0&v=x`)).status, 404);
});

test('custom maps: listed with their own files, picked up without a restart', async () => {
  const get = async () => (await fetch(base + '/gd/manifest.json')).json();
  let man = await get();
  assert.deepEqual(man.maps.map((m) => m.name), ['Desert Duel']);
  assert.deepEqual(man.maps[0].files.map((f) => f.p).sort(),
    ['CustomMaps/Desert Duel/Desert Duel.map', 'CustomMaps/Desert Duel/desert duel.TGA', 'CustomMaps/Desert Duel/map.ini']);
  assert.ok(!man.files.some((f) => f.p.startsWith('CustomMaps/')), 'not mixed into the game files');
  const f = man.maps[0].files.find((x) => x.p.endsWith('.map'));
  assert.equal(await (await fetch(`${base}/gd/${encodeURI(f.p)}?c=0&v=${f.v}`)).text(), 'a map');
  assert.equal((await fetch(`${base}/gd/CustomMaps/Desert%20Duel/setup.exe?c=0&v=x`)).status, 404);

  put('maps/New One/New One.map', Buffer.from('new'));
  man = await get();
  assert.deepEqual(man.maps.map((m) => m.name), ['Desert Duel', 'New One']);
  const status = await (await fetch(base + '/api/status')).json();
  assert.equal(status.customMaps, 2);
  assert.deepEqual(status.skippedMaps.map((s) => s.name), ['Wrong Name']);
  assert.deepEqual(buildMaps(path.join(tmp, 'no-such-folder')).maps, []);
});

test('the maps in this project are all served, each with a preview', () => {
  const dir = path.join(import.meta.dirname, '..', 'maps');
  const { maps, skipped } = buildMaps(dir);
  assert.deepEqual(maps.map((m) => m.name).sort(), fs.readdirSync(dir).filter((n) => !n.startsWith('.')).sort());
  assert.equal(skipped.length, 0);
  for (const m of maps) {
    assert.equal(m.files.length, 2, m.name);
    assert.equal(fs.readFileSync(path.join(dir, m.name, m.name + '.map')).toString('latin1', 0, 4), 'EAR\0', m.name);
  }
});

function client(room, name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/lan?room=${room}&name=${encodeURIComponent(name)}`);
    ws.binaryType = 'arraybuffer';
    const c = { ws, inbox: [], peers: [] };
    ws.on('message', (data, isBinary) => {
      if (isBinary) { c.inbox.push(Buffer.from(data)); return; }
      const m = JSON.parse(data.toString());
      if (m.t === 'hello') { c.vip = m.vip; c.relay = m.relay; resolve(c); }
      if (m.t === 'peers') c.peers = m.peers;
    });
    ws.on('error', reject);
  });
}
function frame(src, srcPort, dst, dstPort, text) {
  const b = Buffer.alloc(12 + text.length);
  b.writeUInt32LE(src >>> 0, 0); b.writeUInt16LE(srcPort, 4); b.writeUInt32LE(dst >>> 0, 6); b.writeUInt16LE(dstPort, 10);
  b.write(text, 12);
  return b;
}
const settle = () => new Promise((r) => setTimeout(r, 150));

test('virtual LAN: addresses, broadcast, unicast, rooms and spoofing', async () => {
  const a = await client('lan', 'Alice');
  const b = await client('lan', 'Bob');
  const c = await client('lan', 'Cara');
  const other = await client('upstairs', 'Dan');
  assert.equal(a.vip >>> 0, ((10 << 24) | (77 << 16) | 2) >>> 0);
  assert.equal(b.vip >>> 0, ((10 << 24) | (77 << 16) | 3) >>> 0);
  assert.equal(other.vip >>> 0, a.vip >>> 0, 'rooms have their own address space');

  // Broadcast reaches everyone else in the room, with the real source address.
  a.ws.send(frame(0x01020304, 8086, 0xffffffff, 8086, 'hello lan'));
  await settle();
  for (const x of [b, c]) {
    assert.equal(x.inbox.length, 1);
    assert.equal(x.inbox[0].readUInt32LE(0), a.vip >>> 0, 'source is rewritten to the sender');
    assert.equal(x.inbox[0].subarray(12).toString(), 'hello lan');
  }
  assert.equal(a.inbox.length, 0, 'no echo to the sender');
  assert.equal(other.inbox.length, 0, 'other rooms hear nothing');

  // Unicast reaches only its destination.
  b.ws.send(frame(b.vip, 8088, c.vip, 8088, 'just you'));
  await settle();
  assert.equal(c.inbox.length, 2);
  assert.equal(c.inbox[1].subarray(12).toString(), 'just you');
  assert.equal(a.inbox.length, 0);

  const status = await (await fetch(base + '/api/status')).json();
  assert.equal(status.online, 4);
  assert.equal(status.rooms.find((r) => r.name === 'lan').players.length, 3);
  assert.equal(status.inGame, 1, 'Bob sent game (non-lobby) traffic');
  assert.equal(b.peers.length, 3);

  // A leaving player frees their address for the next one.
  a.ws.close();
  await settle();
  const e = await client('lan', 'Eve');
  assert.equal(e.vip >>> 0, ((10 << 24) | (77 << 16) | 2) >>> 0);
  for (const x of [b, c, e, other]) x.ws.close();
});
