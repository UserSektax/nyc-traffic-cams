// Camera names on the map at street level, and easier taps on phones: from zoom 17 every pin in view wears its name
// as a label you can tap, and on a touch screen a pin answers a tap a little outside its edge.
//   node tests/labels.test.js file://$PWD/index.html
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { devices } = require('playwright');
const { BASE, launch, check, run, trackErrors } = require('./lib');
const { api } = require('./fixtures/subway');

const w = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'cameras.js'), 'utf8'), { window: w });
const cam = w.NYC_CAMERAS.cameras.find(c => c.name === '7 Ave @ 34 St');

run(async () => {
  const browser = await launch(), errors = [];
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await ctx.addInitScript(() => {
    if (!localStorage.getItem('nyc-cams')) localStorage.setItem('nyc-cams', JSON.stringify({ view: 'map', layers: { alerts: false, oneway: false } }));
    let v;
    Object.defineProperty(window, 'L', { configurable: true, get: () => v, set: x => { v = x; x.Map.addInitHook(function () { window.__map = this; }); } });
  });
  await ctx.route(/winter-wood-6781/, r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(api(new URL(r.request().url()))) }));
  await ctx.route('**/data.cityofnewyork.us/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
  const page = await ctx.newPage();
  trackErrors(page, errors);
  await page.goto(BASE);
  await page.waitForFunction(() => window.__map);
  await page.evaluate(([lat, lng]) => { window.__map.setView([lat, lng], 16, { animate: false }); }, [cam.lat, cam.lng]);
  await page.waitForTimeout(500);
  check(!await page.locator('.pinlabel').count(), 'at zoom 16, no name labels');
  await page.evaluate(() => { window.__map.setZoom(17, { animate: false }); });
  await page.waitForSelector('.pinlabel');
  const names = await page.$$eval('.pinlabel', ls => ls.map(l => l.textContent));
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/labels.png' });
  check(names.includes(cam.name), `at zoom 17, the pins in view wear their names (${names.length}: ${names.slice(0, 4).join(', ')}…)`);
  await page.evaluate(() => { window.__map.panBy([600, 0], { animate: false }); });
  await page.waitForTimeout(300);
  const after = await page.$$eval('.pinlabel', ls => ls.map(l => l.textContent));
  check(!after.includes(cam.name), 'panning away moves the labels with the view');
  await page.evaluate(() => { window.__map.panBy([-600, 0], { animate: false }); });
  await page.waitForSelector(`.pinlabel[data-cam="${cam.id}"]`);
  await page.tap(`.pinlabel[data-cam="${cam.id}"]`);
  await page.waitForFunction(n => document.querySelector('#viewer').open && document.querySelector('#vname').textContent === n, cam.name);
  check(true, 'tapping a label opens that camera');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#viewer').open);

  // a tap 9 px right of the pin's edge (its square is 12 px across) still opens it
  await page.evaluate(() => { window.__map.setZoom(16, { animate: false }); });
  await page.waitForTimeout(300);
  const pt = await page.evaluate(([lat, lng]) => { const p = window.__map.latLngToContainerPoint([lat, lng]), r = document.querySelector('#map').getBoundingClientRect(); return [r.left + p.x, r.top + p.y]; }, [cam.lat, cam.lng]);
  await page.touchscreen.tap(pt[0] + 6 + 9, pt[1]);
  await page.waitForFunction(() => document.querySelector('#viewer').open, null, { timeout: 3000 }).catch(() => {});
  const opened = await page.evaluate(() => document.querySelector('#viewer').open ? document.querySelector('#vname').textContent : '');
  check(!!opened, `on a phone, a tap just outside a pin still opens it (${opened})`);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#viewer').open);

  // ---- subway stops and trains ----
  await page.click('#sublayer');
  await page.evaluate(() => { window.__map.setView([40.7330, -73.9850], 16, { animate: false }); });
  await page.waitForSelector('.train', { state: 'attached' });
  check(!await page.locator('.stoplabel, .trainlabel').count(), 'at zoom 16, stops and trains have no labels');
  await page.evaluate(() => { window.__map.setZoom(17, { animate: false }); });
  await page.waitForSelector('.stoplabel');
  const stopNames = await page.$$eval('.stoplabel', ls => ls.map(l => l.textContent));
  const trainNames = await page.$$eval('.trainlabel', ls => ls.map(l => l.textContent));
  check(stopNames.includes('3 Av') && stopNames.includes('1 Av'), `at zoom 17, stops wear their names (${stopNames.join(', ')})`);
  check(trainNames.some(n => /^to /.test(n)), `and trains say where they're headed (${trainNames.join(', ')})`);
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/sublabels.png' });
  await page.tap('.stoplabel >> text="3 Av"');
  await page.waitForSelector('.leaflet-popup .subpop h2');
  check((await page.textContent('.leaflet-popup .subpop h2')) === '3 Av', 'tapping a stop label opens that stop');
  await page.evaluate(() => { window.__map.closePopup(); });
  await page.tap('.trainlabel >> text="to 8 Av"'); // the L at 3 Av, in view
  await page.waitForFunction(() => /Next stop|At /.test(document.querySelector('.leaflet-popup .subpop')?.textContent || ''));
  check(true, 'tapping a train label opens that train');
  check(await page.locator('.subhit').count() > 0, 'stops have a bigger invisible square to tap');
  check(!errors.length, `no script errors ${errors.join(' / ')}`);
  await browser.close();
});
