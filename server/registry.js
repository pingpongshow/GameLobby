// Finds game plug-ins: every folder in games/ with an index.js default export.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const REQUIRED = ['id', 'name', 'minPlayers', 'maxPlayers', 'setup', 'applyAction', 'currentSeat', 'isOver', 'result', 'view'];

export async function loadGames(dir) {
  const games = new Map();
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = path.join(dir, entry.name, 'index.js');
    if (!fs.existsSync(file)) continue;
    const mod = (await import(pathToFileURL(file).href)).default;
    const missing = REQUIRED.filter((k) => mod?.[k] === undefined);
    if (missing.length) throw new Error(`Game ${entry.name} is missing: ${missing.join(', ')}`);
    if (mod.id !== entry.name) throw new Error(`Game folder ${entry.name} must match its id (${mod.id})`);
    games.set(mod.id, { options: [], botLevels: [], rulesHtml: '', tagline: '', ...mod });
  }
  return games;
}

// What the browser needs to know about a game (no functions).
export function publicInfo(g) {
  return {
    id: g.id, name: g.name, tagline: g.tagline, accent: g.accent,
    minPlayers: g.minPlayers, maxPlayers: g.maxPlayers,
    options: g.options, rulesHtml: g.rulesHtml,
    botLevels: typeof g.bot === 'function' ? g.botLevels : [],
  };
}
