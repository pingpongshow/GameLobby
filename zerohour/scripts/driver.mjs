// Test driver: headless Chromium pages controlled over a tiny HTTP API, so a
// person (or a script) can play several Zero Hour clients at once from a shell.
//
//   docker run --rm -d --name zh-driver --cpus 8 --shm-size 2g -p 127.0.0.1:9400:9400 \
//     -v $PWD/zerohour/scripts:/drv -w /drv mcr.microsoft.com/playwright:v1.49.1-jammy \
//     sh -c "npm i --no-save playwright@1.49.1 >/dev/null && node driver.mjs"
//
//   curl 'localhost:9400/open?p=0&url=http://my-server:8687/?stats'
//   curl 'localhost:9400/click?p=0&x=640&y=130'      (page CSS pixels)
//   curl 'localhost:9400/key?p=0&k=Escape'   curl 'localhost:9400/type?p=0&t=hello'
//   curl -o s.png 'localhost:9400/shot?p=0'
//   curl --data-binary 'gxStats' 'localhost:9400/eval?p=0'
//
// Rendering is software WebGL (SwiftShader), so frame rates are a CPU-only
// lower bound, not what a GPU-equipped player sees.
import http from 'node:http';
import { chromium } from 'playwright';

const W = Number(process.env.W || 1024), H = Number(process.env.H || 768);
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
});
const pages = [];
const logs = [];

async function page(i) {
  while (pages.length <= i) pages.push(null);
  if (!pages[i]) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } }); // separate storage per player
    const p = await ctx.newPage();
    const n = i;
    logs[n] = [];
    p.on('console', (m) => { logs[n].push(m.text()); if (logs[n].length > 3000) logs[n].splice(0, 1000); });
    p.on('pageerror', (e) => logs[n].push('PAGEERROR ' + e.message));
    pages[i] = p;
  }
  return pages[i];
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const q = Object.fromEntries(u.searchParams);
  const i = Number(q.p || 0);
  let body = '';
  for await (const c of req) body += c;
  try {
    const p = await page(i);
    let out = 'ok';
    switch (u.pathname) {
      case '/open': await p.goto(q.url, { waitUntil: 'load' }); break;
      case '/click': // the engine samples input once per frame: move first, hold the button briefly
        await p.mouse.move(Number(q.x), Number(q.y), { steps: 3 });
        await p.waitForTimeout(150);
        await p.mouse.click(Number(q.x), Number(q.y), { button: q.b || 'left', clickCount: Number(q.n || 1), delay: Number(q.hold || 150) });
        break;
      case '/move': await p.mouse.move(Number(q.x), Number(q.y), { steps: 4 }); break;
      case '/drag':
        await p.mouse.move(Number(q.x), Number(q.y)); await p.mouse.down();
        await p.mouse.move(Number(q.x2), Number(q.y2), { steps: 8 }); await p.mouse.up(); break;
      case '/key': await p.keyboard.press(q.k); break;
      case '/type': await p.keyboard.type(q.t, { delay: 60 }); break;
      case '/shot': {
        const png = await p.screenshot({ type: q.jpg ? 'jpeg' : 'png', quality: q.jpg ? 70 : undefined });
        res.writeHead(200, { 'Content-Type': q.jpg ? 'image/jpeg' : 'image/png' });
        res.end(png);
        return;
      }
      case '/eval': out = JSON.stringify(await p.evaluate(`(async () => (${body || q.js}))()`), null, 1); break;
      case '/log': out = logs[i].filter((l) => !q.grep || l.includes(q.grep)).slice(-Number(q.n || 50)).join('\n'); break;
      case '/close': await p.context().close(); pages[i] = null; break;
      default: res.writeHead(404); res.end('?'); return;
    }
    res.end(out + '\n');
  } catch (e) {
    res.writeHead(500); res.end(String(e && e.stack || e) + '\n');
  }
});
server.listen(9400, () => console.log('driver on :9400'));
