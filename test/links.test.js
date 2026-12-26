import { test } from 'node:test';
import assert from 'node:assert/strict';
import { externalLinks, startServer } from '../server/index.js';

test('Zero Hour tile is listed on port 8687 by default and can be hidden', () => {
  const [zh] = externalLinks({});
  assert.equal(zh.id, 'zerohour');
  assert.equal(zh.port, 8687);
  assert.equal(zh.statusPath, '/api/status');
  assert.equal(externalLinks({ ZEROHOUR_PORT: '9000' })[0].port, 9000);
  assert.deepEqual(externalLinks({ ZEROHOUR_PORT: '0' }), []);
});

test('/api/links serves the tile list', async () => {
  const srv = await startServer({ port: 0, quiet: true });
  try {
    const links = await (await fetch(`http://127.0.0.1:${srv.port}/api/links`)).json();
    assert.ok(Array.isArray(links));
  } finally { await srv.close(); }
});
