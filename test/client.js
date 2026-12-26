// Scripted WebSocket player used by the end-to-end tests and scripts/e2e.js.
import WebSocket from 'ws';

export class Client {
  constructor(baseUrl, { name, playerId = null, label = name } = {}) {
    this.url = baseUrl.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws';
    this.name = name;
    this.playerId = playerId;
    this.label = label;
    this.tables = new Map();
    this.games = [];
    this.lobby = null;
    this.mine = [];
    this.errors = [];
    this.waiters = [];
    this.ref = 0;
  }

  async connect(view) {
    this.ws = new WebSocket(this.url);
    this.ws.on('message', (raw) => this.onMessage(JSON.parse(raw)));
    await new Promise((resolve, reject) => { this.ws.once('open', resolve); this.ws.once('error', reject); });
    this.send({ type: 'hello', playerId: this.playerId, name: this.name, view });
    await this.waitFor(() => this.welcomed, 'welcome');
    return this;
  }

  onMessage(m) {
    if (m.type === 'welcome') { this.playerId = m.playerId; this.name = m.name; this.welcomed = true; }
    if (m.type === 'games') { this.games = m.games; this.online = m.online; }
    if (m.type === 'welcome') this.tag = m.tag;
    if (m.type === 'lobby') this.lobby = m;
    if (m.type === 'mine') this.mine = m.tables;
    if (m.type === 'table' && m.table) this.tables.set(m.table.id, m.table);
    if (m.type === 'error') this.errors.push(m);
    for (const w of [...this.waiters]) w.check(m);
  }

  send(msg) { this.ws.send(JSON.stringify(msg)); }

  // Wait until predicate() is truthy (checked now and after every message).
  waitFor(pred, what = 'condition', ms = 10000) {
    return new Promise((resolve, reject) => {
      const v = pred();
      if (v) return resolve(v);
      const w = {
        check: () => { const r = pred(); if (r) { clearTimeout(timer); this.waiters.splice(this.waiters.indexOf(w), 1); resolve(r); } },
      };
      const timer = setTimeout(() => { this.waiters.splice(this.waiters.indexOf(w), 1); reject(new Error(`${this.label}: timed out waiting for ${what}`)); }, ms);
      this.waiters.push(w);
    });
  }

  // Send with a ref; resolves with the reply ({type:'ok'|'error'|'tableCreated', ...}).
  request(msg, ms = 10000) {
    const ref = ++this.ref;
    return new Promise((resolve, reject) => {
      const w = { check: (m) => { if (m.ref === ref) { clearTimeout(timer); this.waiters.splice(this.waiters.indexOf(w), 1); resolve(m); } } };
      const timer = setTimeout(() => { this.waiters.splice(this.waiters.indexOf(w), 1); reject(new Error(`${this.label}: no reply to ${msg.type}`)); }, ms);
      this.waiters.push(w);
      this.send({ ...msg, ref });
    });
  }

  table(id) { return this.tables.get(id); }

  close() {
    return new Promise((resolve) => {
      if (this.ws.readyState === WebSocket.CLOSED) return resolve();
      this.ws.once('close', resolve);
      this.ws.close();
    });
  }
}
