// The real relay, with real NYC DOT pictures: the app's Lights list reads its lights through it.
// The page is served from this folder but under the hosted site's address, so the relay sees the app's real
// Origin. It never checks which colour a light is (that changes all the time), only that readings work.
//   node tests/relay-live.test.js "https://usersektax.github.io/nyc-traffic-cams/"
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { BASE, launch, check, run, openSearch, serveSite } = require('./lib');

const ROOT = path.join(__dirname, '..');
const SITE = 'https://usersektax.github.io/nyc-traffic-cams/';
const ORIGIN = new URL(SITE).origin;
const COLORS = ['red', 'yellow', 'green', 'unknown'];
const lights = vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'lights.js'), 'utf8') + ';window.NYC_LIGHTS', { window: {} });

run(async () => {
  if (BASE !== SITE) console.log(`--  serving this folder as ${SITE} (asked for ${BASE})`);
  check(/^https:\/\/[^/]+$/.test(lights.relay), `lights.js has a relay address (${lights.relay || 'none'})`);
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await serveSite(ctx, SITE);
  const page = await ctx.newPage();
  const errors = [], answers = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && !/favicon/.test(m.text()) && errors.push(m.text()));
  page.on('response', r => {
    if (lights.relay && r.url().startsWith(lights.relay + '/')) {
      answers.push({ id: decodeURIComponent(new URL(r.url()).pathname.slice(1)), status: r.status(),
        acao: r.headers()['access-control-allow-origin'], type: r.headers()['content-type'] || '' });
    }
  });
  await page.goto(SITE);
  await page.waitForSelector('.tile');
  await openSearch(page);
  const chip = await page.$('[data-filter=lights]');
  check(!!chip, 'the Lights chip is there');
  if (!chip) { await browser.close(); return; }
  await chip.click();

  // The light tiles on screen, each read through the relay within 15 s.
  const onScreen = await page.$$eval('.tile', ts => ts.filter(t => {
    const r = t.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight;
  }).map(t => t.dataset.id));
  const end = Date.now() + 15000;
  while (Date.now() < end && !onScreen.every(id => answers.some(a => a.id === id))) await page.waitForTimeout(250);
  await page.waitForTimeout(500); // the last readings get painted
  const missing = onScreen.filter(id => !answers.some(a => a.id === id));
  check(onScreen.length > 0 && !missing.length, `every light on screen was read through the relay (${onScreen.length} on screen, ${missing.length} not read)`);
  const bad = answers.filter(a => a.status !== 200 || a.acao !== ORIGIN || !a.type.startsWith('image/'));
  check(answers.length > 0 && !bad.length,
    `every relay answer is a picture the app may read (${answers.length} answers; ${bad.length} not: ${JSON.stringify(bad.slice(0, 3))})`);
  const shown = await page.$$eval('.tile .sig', (ss, ids) => ss.filter(s => ids.includes(s.dataset.for)).map(s => s.dataset.light), onScreen);
  check(shown.length === onScreen.length && shown.every(c => COLORS.includes(c)), `each square shows a reading (${shown.join(', ')})`);
  check(!errors.length, 'no script errors ' + errors.join(' | '));
  await browser.close();
});
