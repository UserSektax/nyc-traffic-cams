// Traffic light colours read from the camera pictures. The relay is stubbed with real NYC DOT
// pictures saved in tests/fixtures/lights, so no relay or Cloudflare account is needed.
//   node tests/lights.test.js file://$PWD/index.html
const fs = require('fs');
const path = require('path');
const { BASE, devices, launch, check, run, trackErrors, openSearch, makeJpeg, lightsSetup } = require('./lib');

const FX = path.join(__dirname, 'fixtures', 'lights');
const fixtures = JSON.parse(fs.readFileSync(path.join(FX, 'index.json'), 'utf8'));
const pic = f => fs.readFileSync(path.join(FX, f.file));
const fixture = (id, color) => fixtures.find(f => f.id === id && f.color === color);
// R: a camera with both a red and a green picture; G: another camera with a green picture.
const R = fixtures.find(f => f.color === 'red' && fixture(f.id, 'green')).id;
const G = fixtures.find(f => f.color === 'green' && f.id !== R).id;
const Y = fixtures.find(f => f.color === 'yellow');
const NOTE = 'Read from the camera picture, about 2 s behind. Gray: can’t tell right now. Always go by the real light.';
const SIG = { red: 'rgb(236, 74, 44)', yellow: 'rgb(242, 182, 48)', green: 'rgb(63, 191, 95)', off: 'rgb(87, 83, 74)' };

const sig = id => `.tile[data-id="${id}"] .sig`;
// Waits until the element's data-light is `color`; true if it got there in time.
async function reaches(page, sel, color, ms = 8000) {
  try {
    await page.waitForFunction(([s, c]) => document.querySelector(s)?.dataset.light === c, [sel, color], { timeout: ms });
    return true;
  } catch { return false; }
}
async function showLights(page) {
  await openSearch(page);
  await page.click('[data-filter=lights]');
}

run(async () => {
  const browser = await launch();
  const RED_ALL = await makeJpeg(browser, 'rgb(255,40,30)'); // reads red in any box
  const errors = [];
  // A fresh page with the relay stubbed; returns {page, ctx, requests}.
  async function open(opts = {}, ctxOpts = { viewport: { width: 1280, height: 900 } }) {
    const ctx = await browser.newContext(ctxOpts);
    // Refresh: Live, so tile lights are read every 4 s (the default 10 s Refresh reads them every 10 s)
    if (opts.live) await ctx.addInitScript(() => localStorage.setItem('nyc-cams', JSON.stringify({ rate: 1 })));
    const { requests } = await lightsSetup(ctx, opts);
    const page = await ctx.newPage();
    if (!opts.quiet) trackErrors(page, errors);
    await page.goto(BASE);
    await page.waitForSelector('.tile');
    return { ctx, page, requests };
  }

  // ---- off without a relay ----
  {
    const { ctx, page, requests } = await open({ relay: '' });
    await page.waitForTimeout(5000);
    await openSearch(page);
    check(!(await page.$('[data-filter=lights]')), 'feature off without a relay: no Lights chip');
    check(!(await page.$('.sig')), 'feature off without a relay: no light squares');
    check(requests.length === 0, 'feature off without a relay: nothing asked of a relay');
    await ctx.close();
  }

  // ---- the Lights list ----
  const pictures = { [R]: pic(fixture(R, 'red')), [G]: pic(fixture(G, 'green')) };
  const { ctx, page, requests } = await open({ pictures, live: true });
  const lightIds = await page.evaluate(() => window.NYC_LIGHTS.lights.map(l => l.id)
    .filter(id => window.NYC_CAMERAS.cameras.some(c => c.id === id)).sort());
  await openSearch(page);
  check(await page.textContent('[data-filter=lights] small') === String(lightIds.length),
    `Lights chip counts the light cameras (${lightIds.length})`);
  await page.click('[data-filter=lights]');
  const tileIds = (await page.$$eval('.tile', ts => ts.map(t => t.dataset.id))).sort();
  check(JSON.stringify(tileIds) === JSON.stringify(lightIds), 'Lights lists only light cameras');
  check(await page.isVisible('#lightnote') && (await page.textContent('#lightnote')).trim() === NOTE, 'and shows the note');
  check((await page.textContent('#filtertext')).startsWith('Lights'), 'the filter line says Lights');

  check(await reaches(page, sig(R), 'red'), 'tiles read red from the camera picture');
  check(await page.getAttribute(sig(R), 'aria-label') === 'Light: red', 'a red square is labelled Light: red');
  check(await reaches(page, sig(G), 'green'), 'tiles read green from the camera picture');
  const cells = await page.$$eval(`${sig(R)} i`, is => is.map(i => getComputedStyle(i).backgroundColor));
  check(JSON.stringify(cells) === JSON.stringify([SIG.red, SIG.off, SIG.off]), 'square shows the lit cell in the right place (red on top)');
  const gcells = await page.$$eval(`${sig(G)} i`, is => is.map(i => getComputedStyle(i).backgroundColor));
  check(JSON.stringify(gcells) === JSON.stringify([SIG.off, SIG.off, SIG.green]), 'green lights the bottom cell');
  const order = await page.$$eval('.tile', ts => ts.map(t => t.dataset.id)); // on screen first
  const other = order.find(id => id !== R && id !== G);
  for (let t = 0; t < 40 && !requests.includes(other); t++) await page.waitForTimeout(200);
  await page.waitForTimeout(500); // that reading has been painted
  check(requests.includes(other) && await page.getAttribute(sig(other), 'data-light') === 'unknown' &&
    await page.getAttribute(sig(other), 'aria-label') === 'Light: can’t tell', 'a plain gray picture reads can’t tell');

  pictures[R] = pic(fixture(R, 'green'));
  check(await reaches(page, sig(R), 'green'), 'a light that changes is repainted');

  if (Y) {
    pictures[Y.id] = pic(Y);
    check(await reaches(page, sig(Y.id), 'yellow', 10000), 'a yellow picture reads yellow');
    const ycells = await page.$$eval(`${sig(Y.id)} i`, is => is.map(i => getComputedStyle(i).backgroundColor));
    check(JSON.stringify(ycells) === JSON.stringify([SIG.off, SIG.yellow, SIG.off]), 'yellow lights the middle cell');
  } else console.log('--  no yellow fixture: skipped the yellow checks');

  // ---- Paused: no tile readings ----
  await page.click('#setBtn');
  await page.selectOption('#rate', '0');
  await page.waitForTimeout(1500);
  requests.length = 0;
  await page.waitForTimeout(9000);
  check(requests.length === 0, `paused refresh reads no tiles (${requests.length})`);
  check(!errors.length, 'no script errors ' + errors.join(' | '));
  await ctx.close();

  // ---- an entry whose camera has gone ----
  {
    const gone = { id: '00000000-0000-0000-0000-000000000000', dir: 'Nowhere St northbound', box: [10, 10, 5, 5] };
    const { ctx, page } = await open({ extra: [gone] });
    await openSearch(page);
    check(await page.textContent('[data-filter=lights] small') === String(lightIds.length), 'an entry for a camera that has gone is ignored');
    await page.click('[data-filter=lights]');
    check(!(await page.$(`.tile[data-id="${gone.id}"]`)) && !errors.length, '…with no tile and no errors');
    await ctx.close();
  }

  // ---- relay trouble: gray square, picture still shows ----
  {
    const [a, b, c] = [R, G, order.find(id => id !== R && id !== G)];
    const p = { [a]: RED_ALL, [b]: RED_ALL, [c]: RED_ALL };
    const { ctx, page } = await open({ pictures: p, quiet: true, live: true });
    await showLights(page);
    const red = (await Promise.all([a, b, c].map(id => reaches(page, sig(id), 'red')))).every(Boolean);
    p[a] = async () => ({ status: 500, body: 'down', contentType: 'text/plain' });
    p[b] = async () => ({ status: 200, body: '<html>over quota</html>', contentType: 'text/html' });
    p[c] = () => new Promise(() => {}); // never answers
    const gray = (await Promise.all([a, b, c].map(id => reaches(page, sig(id), 'unknown', 11000)))).every(Boolean);
    check(red && gray, 'relay failure, a non-picture or no answer shows gray');
    check(!!(await page.$(`.tile[data-id="${a}"] .shot img`)), 'relay failure leaves the picture showing');
    await ctx.close();
  }

  // ---- hidden tab: nothing read ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(() => {
      Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: () => 'hidden' });
    });
    const { requests } = await lightsSetup(ctx, {});
    const page = await ctx.newPage();
    await page.goto(BASE);
    await page.waitForSelector('.tile');
    await showLights(page);
    await page.waitForTimeout(9000);
    check(requests.length === 0, `hidden tab reads nothing (${requests.length})`);
    await ctx.close();
  }

  // ---- phone: only tiles on screen ----
  {
    const { ctx, page, requests } = await open({}, { ...devices['iPhone 13'] });
    await showLights(page);
    const last = await page.$$eval('.tile', ts => ts[ts.length - 1].dataset.id);
    await page.waitForTimeout(9000);
    check(requests.length > 0 && !requests.includes(last), `only tiles on screen are read (${requests.length} reads, none for the last tile)`);
    await ctx.close();
  }

  check(!errors.length, 'no script errors ' + errors.join(' | '));
  await browser.close();
});
