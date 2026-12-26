// Game Lobby server: static files + one WebSocket endpoint (/ws).
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { loadGames, publicInfo } from './registry.js';
import { Lobby } from './lobby.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Zero Hour runs in its own container (see zerohour/). The browser builds the
// link from the address it used for Game Night plus this port, and reads live
// counts from that server's /api/status. ZEROHOUR_PORT=0 hides the tile.
export function externalLinks(env = process.env) {
  const port = env.ZEROHOUR_PORT === undefined ? 8687 : Number(env.ZEROHOUR_PORT);
  if (!port) return [];
  return [{
    id: 'zerohour',
    name: 'C&C Generals: Zero Hour',
    tagline: 'The original real-time strategy game, in the browser. Skirmish the computer or battle over the network.',
    port,
    statusPath: '/api/status',
    icon: '/icon.svg',
    players: '1–8 players',
  }];
}

export async function startServer({ port = 8686, host = '0.0.0.0', dataDir = null, botDelayMs = 900, quiet = false } = {}) {
  const log = quiet ? () => {} : (...a) => console.log(new Date().toISOString(), ...a);
  const games = await loadGames(path.join(root, 'games'));
  const lobby = new Lobby({ games, dataDir, botDelayMs, log });

  const app = express();
  app.disable('x-powered-by');
  app.get('/healthz', (req, res) => res.json({ ok: true, games: games.size, tables: lobby.tables.size }));
  app.get('/api/games', (req, res) => res.json(lobby.gamesSummary()));
  // Games hosted by sibling containers on the same server (shown as extra tiles).
  app.get('/api/links', (req, res) => res.json(externalLinks()));
  // Each game's browser code (board UI and shared rules) is served from its own folder.
  // Shared helpers (cards, dice) that several games' browser code imports.
  app.use('/games/_lib', express.static(path.join(root, 'games', '_lib'), { index: false }));
  for (const g of games.values()) {
    app.use(`/games/${g.id}`, express.static(path.join(root, 'games', g.id), { index: false }));
  }
  app.use(express.static(path.join(root, 'public'), { extensions: ['html'] }));
  app.get('/api/game/:id', (req, res) => {
    const g = games.get(req.params.id);
    return g ? res.json(publicInfo(g)) : res.status(404).json({ error: 'not found' });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    lobby.connect(ws);
  });
  // Drop dead connections (phones that went to sleep) so presence stays accurate.
  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, 20000);
  ping.unref();

  await new Promise((resolve) => server.listen(port, host, resolve));
  const actualPort = server.address().port;
  log(`Game Lobby listening on http://${host}:${actualPort} (${[...games.keys()].join(', ')})`);

  const close = () => new Promise((resolve) => {
    lobby.flush();
    for (const h of lobby.timers.values()) clearTimeout(h);
    for (const ws of wss.clients) ws.terminate();
    wss.close();
    server.close(() => resolve());
  });
  return { port: actualPort, lobby, close };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const srv = await startServer({
    port: Number(process.env.PORT) || 8686,
    dataDir: process.env.DATA_DIR || path.join(root, 'data'),
    botDelayMs: Number(process.env.BOT_DELAY_MS) || 900,
  });
  const stop = async () => { await srv.close(); process.exit(0); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
