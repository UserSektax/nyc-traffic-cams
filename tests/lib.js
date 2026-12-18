// Shared helpers for the browser tests. They drive real Chromium (Playwright)
// against the real NYC DOT camera service, so they need internet access.
//
//   node tests/app.test.js file://$PWD/index.html
//   SHOTS=/some/dir node tests/iphone.test.js http://localhost:8000/   (also saves screenshots)
const { chromium, devices } = require('playwright');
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

const camId = (page, name) => page.evaluate(n => window.NYC_CAMERAS.cameras.find(c => c.name === n).id, name);

module.exports = { BASE, devices, launch, check, run, trackErrors, openSearch, shot, camId };
