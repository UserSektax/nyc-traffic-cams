// Traffic light colours read from the camera pictures. The relay is stubbed with real NYC DOT
// pictures saved in tests/fixtures/lights, so no relay or Cloudflare account is needed. The page is served from
// this folder at http://localhost:8000/ (no server needed); the address given is only used as a file.
//   node tests/lights.test.js file://$PWD/index.html
const fs = require('fs');
const path = require('path');
const { BASE, devices, launch, check, run, trackErrors, openSearch, makeJpeg, fakeYouTube, lightsSetup } = require('./lib');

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
// The page as a file (the address given, when it is one); the other checks load it from a web address.
const FILE = BASE.startsWith('file:') ? BASE : '';

const sig = id => `.tile[data-id="${id}"] .sig`;
// Waits until the element's data-light is `color`; true if it got there in time.
async function reaches(page, sel, color, ms = 8000) {
  try {
    await page.waitForFunction(([s, c]) => document.querySelector(s)?.dataset.light === c, [sel, color], { timeout: ms });
    return true;
  } catch { return false; }
}
// Waits until the element's text is `text`; true if it got there in time.
async function textReaches(page, sel, text, ms = 6000) {
  try {
    await page.waitForFunction(([s, t]) => document.querySelector(s)?.textContent === t, [sel, text], { timeout: ms });
    return true;
  } catch { return false; }
}
// Pixels of the map (not the page around it) within ±10 per channel of [r, g, b].
async function mapPixels(page, [r, g, b]) {
  const png = await page.locator('#map').screenshot();
  return page.evaluate(async ([b64, r, g, b]) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const cv = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    const x = cv.getContext('2d');
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) <= 10 && Math.abs(d[i + 1] - g) <= 10 && Math.abs(d[i + 2] - b) <= 10) n++;
    return n;
  }, [png.toString('base64'), r, g, b]);
}
const PIN_RED = [236, 74, 44], PIN_GREEN = [63, 191, 95];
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
    const { requests, url } = await lightsSetup(ctx, opts);
    const page = await ctx.newPage();
    if (!opts.quiet) trackErrors(page, errors);
    await page.goto(url);
    await page.waitForSelector('.tile');
    return { ctx, page, requests };
  }

  // ---- off without a relay ----
  {
    const { ctx, page, requests } = await open({ relay: '' });
    await page.waitForTimeout(5000);
    await openSearch(page);
    check(!(await page.$('[data-filter=lights]')), 'feature off without a relay: no Lights chip');
    check(!(await page.$('#grid .sig, #chips .sig')), 'feature off without a relay: no light squares');
    await page.evaluate(id => { location.hash = '#cam-' + id; }, R);
    await page.waitForFunction(() => document.querySelector('#viewer').open);
    await page.waitForTimeout(3000);
    check(!(await page.isVisible('#vlight')) && await page.$eval('#vland .sig', e => e.hidden), 'feature off without a relay: no light line in the viewer');
    check(requests.length === 0, 'feature off without a relay: nothing asked of a relay');
    await ctx.close();
  }

  // ---- off when opened from a file: the relay only answers web addresses ----
  if (FILE) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const { requests } = await lightsSetup(ctx, {});
    const page = await ctx.newPage();
    trackErrors(page, errors);
    await page.goto(FILE);
    await page.waitForSelector('.tile');
    await page.waitForTimeout(5000);
    await openSearch(page);
    check(!(await page.$('[data-filter=lights]')) && !(await page.$('#grid .sig')), 'opened from a file: no Lights chip or light squares');
    check(requests.length === 0, `opened from a file: nothing asked of the relay (${requests.length})`);
    await ctx.close();
  } else console.log('--  skipped the opened-from-a-file check (run it with a file:// address)');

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
    const { requests, url } = await lightsSetup(ctx, {});
    const page = await ctx.newPage();
    await page.goto(url);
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

  // ---- the viewer ----
  const VNOTE = 'Read from the camera picture, about 2 s behind';
  const STREAM = 'yt-ZYQlLQHz2Mg';
  {
    const vp = { [R]: pic(fixture(R, 'red')), [G]: pic(fixture(G, 'green')) };
    const { ctx, page, requests } = await open({ pictures: vp });
    await fakeYouTube(ctx);
    const dir = await page.evaluate(id => window.NYC_LIGHTS.lights.find(l => l.id === id).dir, R);
    await page.click(`.tile[data-id="${R}"] .shot`);
    await page.waitForFunction(() => document.querySelector('#viewer').open);
    const red = await textReaches(page, '#vlcolor', 'Red');
    check(await page.isVisible('#vlight') && red && await page.textContent('#vldir') === dir &&
      (await page.textContent('#vlight small')).trim() === VNOTE && await page.getAttribute('#vlight .sig', 'data-light') === 'red',
      `viewer shows the light, its direction and the note (${await page.textContent('#vlight')})`);

    requests.length = 0;
    await page.waitForTimeout(7000);
    const n = requests.filter(id => id === R).length;
    check(n >= 3, `viewer reads about every 2 s (${n} in 7 s)`);

    vp[R] = pic(fixture(R, 'green'));
    check(await textReaches(page, '#vlcolor', 'Green') && await page.getAttribute('#vlight .sig', 'aria-label') === 'Light: green',
      'viewer line follows a change');

    // A light whose controlled traffic isn't known names no street: the line says a signal is in view.
    const blank = await page.evaluate(() => window.NYC_LIGHTS.lights.find(l => l.dir === '')?.id);
    check(!!blank, 'lights.js has a light with no direction');
    await page.evaluate(id => { location.hash = '#cam-' + id; }, blank);
    check(await page.waitForFunction(id => document.querySelector('#vname').textContent === window.NYC_CAMERAS.cameras.find(c => c.id === id).name, blank) &&
      await page.isVisible('#vlight') && await page.textContent('#vldir') === 'Signal in view',
      `a light with no direction reads "Signal in view" (${await page.textContent('#vldir')})`);

    // A camera with no light, and a stream: no light line.
    const order = await page.$$eval('#grid .tile', ts => ts.map(t => t.dataset.id));
    const isLight = id => lightIds.includes(id);
    const plain = order.find(id => !isLight(id) && !id.startsWith('yt-'));
    await page.evaluate(id => { location.hash = '#cam-' + id; }, plain);
    await page.waitForFunction(id => document.querySelector('#vname').textContent === window.NYC_CAMERAS.cameras.find(c => c.id === id).name, plain);
    const plainHidden = !(await page.isVisible('#vlight'));
    await page.evaluate(id => { location.hash = '#cam-' + id; }, STREAM);
    await page.waitForFunction(() => document.querySelector('#viewer').classList.contains('stream'));
    check(plainHidden && !(await page.isVisible('#vlight')), 'viewer line hides for other cameras and for streams');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    // A reading that lands after the viewer moved on must not paint the next camera.
    const i = order.indexOf(R);
    const [key, next] = !isLight(order[i + 1]) ? ['ArrowRight', order[i + 1]] : ['ArrowLeft', order[i - 1]];
    const late = pic(fixture(R, 'red'));
    vp[R] = () => new Promise(res => setTimeout(() => res({ status: 200, body: late, contentType: 'image/jpeg' }), 3000));
    await page.waitForTimeout(2500); // any earlier reading of R has finished
    await page.evaluate(id => { location.hash = '#cam-' + id; }, R);
    await page.waitForFunction(() => document.querySelector('#viewer').open);
    await page.waitForTimeout(200);
    await page.keyboard.press(key);
    await page.waitForFunction(id => document.querySelector('#vname').textContent === window.NYC_CAMERAS.cameras.find(c => c.id === id).name, next);
    const movedHidden = !(await page.isVisible('#vlight'));
    await page.evaluate(id => { location.hash = '#cam-' + id; }, G);
    const seen = new Set();
    for (let t = 0; t < 20; t++) { seen.add(await page.textContent('#vlcolor')); await page.waitForTimeout(200); }
    check(movedHidden && !seen.has('Red') && seen.has('Green'), `a late reading doesn't paint the next camera (saw ${[...seen].join(', ')})`);
    check(await page.getAttribute(sig(R), 'data-light') === 'red', '…though it still paints its own camera’s square');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    // Replay: the live light must not sit beside an old picture.
    vp[R] = pic(fixture(R, 'red'));
    await page.evaluate(id => { location.hash = '#cam-' + id; }, R);
    await page.waitForFunction(() => !document.querySelector('#vreplay').hidden, null, { timeout: 15000 });
    await page.evaluate(() => { const r = document.querySelector('#vscrub'); r.value = 0; r.dispatchEvent(new Event('input', { bubbles: true })); });
    const replayHidden = !(await page.isVisible('#vlight'));
    await page.click('#vlive');
    check(replayHidden && await page.isVisible('#vlight'), 'replay hides the live light; Live brings it back');
    await ctx.close();
  }

  // ---- phone turned sideways: the light sits on the picture ----
  {
    const { ctx, page } = await open({ pictures: { [R]: pic(fixture(R, 'red')) } }, { viewport: { width: 844, height: 390 } });
    await page.evaluate(id => { location.hash = '#cam-' + id; }, R);
    check(await reaches(page, '#vland .sig', 'red', 6000) && await page.isVisible('#vland .sig'), 'landscape shows the light on the picture');
    await ctx.close();
  }

  // ---- map pins take the light's colour ----
  {
    const GREEN_ALL = await makeJpeg(browser, 'rgb(40,220,120)');
    const p = Object.fromEntries(lightIds.map(id => [id, RED_ALL]));
    const { ctx, page } = await open({ pictures: p, live: true });
    await showLights(page);
    await page.click('#viewBtn');
    await page.waitForSelector('#map .leaflet-overlay-pane canvas', { timeout: 20000 });
    await page.waitForTimeout(8000);
    const reds = await mapPixels(page, PIN_RED);
    check(reds >= 20, `map pins take the light's colour (${reds} red pixels)`);
    for (const id of lightIds) p[id] = GREEN_ALL;
    let r2 = reds, g2 = 0;
    for (let t = 0; t < 18 && !(r2 < 20 && g2 >= 20); t++) {
      await page.waitForTimeout(500);
      [r2, g2] = [await mapPixels(page, PIN_RED), await mapPixels(page, PIN_GREEN)];
    }
    check(r2 < 20 && g2 >= 20, `…and change with it (${r2} red, ${g2} green pixels)`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ relay: '' });
    await page.click('#viewBtn');
    await page.waitForSelector('#map .leaflet-overlay-pane canvas', { timeout: 20000 });
    await page.waitForTimeout(3000);
    const reds = await mapPixels(page, PIN_RED);
    check(reds === 0, `map pins stay ink with the feature off (${reds} red pixels)`);
    await ctx.close();
  }

  check(!errors.length, 'no script errors ' + errors.join(' | '));
  await browser.close();
});
