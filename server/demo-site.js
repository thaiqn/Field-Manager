// demo-site.js: the public demo (DEMO_SITE=1). Every visitor gets a private copy of the sample meets, so nobody
// sees what someone else typed. Copies live in a temporary folder and are erased after a while without use.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const COOKIE = /(?:^|;\s*)fel_demo=([0-9a-f]{32})(?:;|$)/;
const HOUR = 60 * 60e3;

export async function createDemoSite({ dir, createServer, idleMs = 2 * HOUR, maxCopies = 150, maxNewPerHour = 150 }) {
  // Only ever a folder of its own: everything in it is erased at every start.
  const root = path.join(dir, 'field-events-demo');
  fs.rmSync(root, { recursive: true, force: true });
  const firstDir = path.join(root, 'first');
  const first = await createServer({ dataDir: firstDir, demo: true, temporary: true }); // also serves the pages
  const copies = new Map(); // id -> { server: Promise, dir, used, sockets }, least recently used first
  const made = new Map();   // address -> [times it was given a copy]

  const drop = async id => {
    const c = copies.get(id); if (!c) return;
    copies.delete(id);
    try { (await c.server).stop(); } catch (e) { console.error(e); }
    fs.rmSync(c.dir, { recursive: true, force: true });
  };
  const sweep = (now = Date.now()) => {
    for (const [id, c] of copies) if (!c.sockets && now - c.used > idleMs) drop(id);
    for (const [ip, times] of made) if (now - times.at(-1) > HOUR) made.delete(ip);
  };
  const ipOf = req => (process.env.FLY_APP_NAME && req.headers['fly-client-ip']) || req.socket.remoteAddress;

  // This visitor's copy, made the first time it is needed. null when the demo is full.
  function copyFor(id, req) {
    let c = copies.get(id);
    if (!c) {
      const now = Date.now(), ip = ipOf(req), times = (made.get(ip) || []).filter(t => now - t < HOUR);
      if (times.length >= maxNewPerHour) return null;
      if (copies.size >= maxCopies) {
        const idle = [...copies].find(([, x]) => !x.sockets);
        if (!idle) return null;
        drop(idle[0]);
      }
      made.set(ip, [...times, now]);
      const copyDir = path.join(root, id + '-' + crypto.randomBytes(4).toString('hex'));
      fs.cpSync(firstDir, copyDir, { recursive: true });
      c = { dir: copyDir, sockets: 0, server: createServer({ dataDir: copyDir, demo: true, temporary: true, demoId: id }) };
    }
    c.used = Date.now();
    copies.delete(id); copies.set(id, c); // newest last
    return c;
  }

  const idOf = req => (COOKIE.exec(req.headers.cookie || '') || [])[1];
  const giveId = id => `fel_demo=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400` + (process.env.FLY_APP_NAME ? '; Secure' : '');
  const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
  const go = (res, to, headers) => { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex', ...headers }); res.end(); };

  async function handle(req, res) {
    const url = new URL(req.url, 'http://x'), page = url.pathname, id = idOf(req);
    if (page === '/' || page === '/index.html') return go(res, '/demo.html');
    // A second phone joins this visitor's copy: /join/ID?to=/scoring.html%23code=ABCDEF. Only ever leads to our own pages.
    const join = /^\/join\/([0-9a-f]{32})$/.exec(page);
    if (join) {
      const to = url.searchParams.get('to') || '';
      return go(res, /^\/[a-z-]+\.html(#[\w=&-]*)?$/.test(to) ? to : '/demo.html', { 'Set-Cookie': giveId(join[1]) });
    }
    if (!page.startsWith('/api/')) {
      if (!id && /\.html$/.test(page)) res.setHeader('Set-Cookie', giveId(crypto.randomBytes(16).toString('hex')));
      return first.emit('request', req, res);
    }
    if (!id) return json(res, 400, { error: 'The demo needs cookies. Turn them on and reload this page.' });
    if (page === '/api/demo/start-over') {
      if (req.method !== 'POST' || !/^application\/json\b/.test(req.headers['content-type'] || '')) return json(res, 415, { error: 'Send JSON' });
      req.resume();
      await drop(id);
      return json(res, 200, { ok: true });
    }
    const c = copyFor(id, req);
    if (!c) return json(res, 503, { error: 'The demo is busy right now. Try again in a few minutes.' });
    (await c.server).emit('request', req, res);
  }

  const server = http.createServer((req, res) => handle(req, res).catch(e => { console.error(e); if (!res.headersSent) json(res, 500, { error: 'Something went wrong. Try again.' }); else res.destroy(); }));
  server.on('upgrade', async (req, socket, head) => {
    socket.on('error', () => {});
    const id = idOf(req), c = id && copyFor(id, req);
    if (!c) return socket.destroy();
    c.sockets++;
    socket.on('close', () => { c.sockets--; c.used = Date.now(); });
    try { (await c.server).emit('upgrade', req, socket, head); } catch (e) { console.error(e); socket.destroy(); }
  });
  const timer = setInterval(sweep, 5 * 60e3);
  timer.unref();
  server.stop = () => {
    clearInterval(timer);
    server.close(); first.stop();
    for (const id of [...copies.keys()]) drop(id);
    server.closeAllConnections();
  };
  Object.assign(server, { copies, sweep }); // for the tests
  return server;
}
