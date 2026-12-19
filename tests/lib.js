// Shared helpers for the browser tests. They drive real Chromium (Playwright)
// against the real NYC DOT camera service, so they need internet access.
//
//   node tests/app.test.js file://$PWD/index.html
//   SHOTS=/some/dir node tests/iphone.test.js http://localhost:8000/   (also saves screenshots)
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.argv[2];
if (!BASE) {
  console.error('usage: node tests/<name>.test.js <url of index.html>');
  process.exit(2);
}

function launch() {
  // Use the environment's proxy when there is one, but never for localhost.
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
  return chromium.launch({ proxy });
}

function check(cond, label) {
  if (!cond) throw new Error('FAIL: ' + label);
  console.log('ok  ' + label);
}

function run(fn) {
  fn().catch(e => { console.error(e.message); process.exit(1); });
}

function trackErrors(page, list) {
  page.on('pageerror', e => list.push(e.message));
  page.on('console', m => m.type() === 'error' && list.push(m.text()));
}

async function openSearch(page) {
  if ((await page.getAttribute('#searchBtn', 'aria-expanded')) !== 'true') await page.click('#searchBtn');
}

async function shot(page, name) {
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, name + '.png') });
}

// A solid-colour 352x240 JPEG (the size of an NYC DOT picture), for tests that stub picture downloads.
async function makeJpeg(browser, color) {
  const page = await browser.newPage();
  const b64 = await page.evaluate(c => {
    const cv = Object.assign(document.createElement('canvas'), { width: 352, height: 240 });
    const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 352, 240);
    return cv.toDataURL('image/jpeg').split(',')[1];
  }, color);
  await page.close();
  return Buffer.from(b64, 'base64');
}

// Stand-in for YouTube's IFrame Player API. Records what the page asked for in window.__yt
// (every player in window.__ytAll) and lets a test raise a player error with window.__ytError(code).
const FAKE_YT = `window.YT = { Player: function (el, opts) {
  const node = typeof el === 'string' ? document.getElementById(el) : el;
  const f = document.createElement('iframe');
  f.id = 'fakeyt'; f.style.cssText = 'display:block;width:100%;height:100%;border:0;background:#123';
  node.replaceWith(f);
  const me = { videoId: opts.videoId, vars: opts.playerVars || {}, host: opts.host, destroyed: false };
  window.__yt = me; (window.__ytAll = window.__ytAll || []).push(me);
  window.__ytError = code => opts.events && opts.events.onError && opts.events.onError({ data: code });
  this.destroy = () => { me.destroyed = true; f.remove(); };
} };
if (window.onYouTubeIframeAPIReady) window.onYouTubeIframeAPIReady();`;
const fakeYouTube = ctx => ctx.route('**/www.youtube.com/iframe_api', r => r.fulfill({ contentType: 'text/javascript', body: FAKE_YT }));

// Serves this folder at the web address `site` (ending in /) inside `ctx`, so a page can be loaded from that
// address without a server running. Like server.py it answers api/cameras, with the saved list. Returns `site`.
const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
async function serveSite(ctx, site) {
  const base = new URL(site).pathname;
  await ctx.route(site + '**', route => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.slice(base.length)) || 'index.html';
    if (rel === 'api/cameras') {
      const saved = require('vm').runInNewContext(fs.readFileSync(path.join(ROOT, 'cameras.js'), 'utf8') + ';window.NYC_CAMERAS', { window: {} });
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(saved.cameras) });
    }
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
  });
  return site;
}

// Traffic lights: keeps lights.js's list but swaps its relay address for `relay` ('' turns the feature off),
// optionally adding `extra` entries. Relay requests are answered from `pictures[id]`, looked up as each
// request arrives so a test can swap pictures mid-run: a Buffer (a JPEG), or an async function returning
// {status, body, contentType} (one that never resolves leaves the request hanging). Other ids get a gray
// picture. NYC DOT pictures are stubbed gray too. The app's lights stay off on a page opened from a file, so this
// also serves the folder at http://localhost:8000/ (what server.py serves). Returns {requests, url}: every camera
// id the relay was asked for, and the address to load the page from.
async function lightsSetup(ctx, { relay = 'https://relay.invalid', pictures = {}, extra = [] } = {}) {
  const requests = [];
  const gray = await makeJpeg(ctx.browser(), 'rgb(128,128,128)');
  await ctx.addInitScript(([r, more]) => {
    let v;
    Object.defineProperty(window, 'NYC_LIGHTS', { configurable: true, get: () => v,
      set: x => { v = { ...x, relay: r, lights: [...x.lights, ...more] }; } });
  }, [relay, extra]);
  await ctx.route('**/webcams.nyctmc.org/api/cameras/**', route => route.fulfill({ contentType: 'image/jpeg', body: gray }));
  if (relay) {
    await ctx.route(relay + '/**', async route => {
      const id = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
      requests.push(id);
      const p = pictures[id];
      const res = !p ? { status: 200, body: gray, contentType: 'image/jpeg' }
        : Buffer.isBuffer(p) ? { status: 200, body: p, contentType: 'image/jpeg' } : await p();
      await route.fulfill({ ...res, headers: { 'access-control-allow-origin': '*' } }).catch(() => {});
    });
  }
  return { requests, url: await serveSite(ctx, 'http://localhost:8000/') };
}

const camId = (page, name) => page.evaluate(n => window.NYC_CAMERAS.cameras.find(c => c.name === n).id, name);

module.exports = { BASE, devices, launch, check, run, trackErrors, openSearch, shot, camId, makeJpeg, fakeYouTube, lightsSetup, serveSite };
