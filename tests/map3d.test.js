// The 3D view: opens over the map from its 3D button, tilted, with every camera as a pin you can tap, and goes back
// to the flat map at the same place. Building tiles (OpenFreeMap) are stubbed out; MapLibre and Esri tiles load for real.
//   node tests/map3d.test.js file://$PWD/index.html
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { BASE, launch, check, run, trackErrors } = require('./lib');

const w = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'cameras.js'), 'utf8'), { window: w });
const cam = w.NYC_CAMERAS.cameras.find(c => c.name === '7 Ave @ 34 St');

run(async () => {
  const browser = await launch(), errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 } });
  await ctx.addInitScript(() => {
    if (!localStorage.getItem('nyc-cams')) localStorage.setItem('nyc-cams', JSON.stringify({ view: 'map', layers: { alerts: false, oneway: false } }));
    let v;
    Object.defineProperty(window, 'L', { configurable: true, get: () => v, set: x => { v = x; x.Map.addInitHook(function () { window.__map = this; }); } });
  });
  await ctx.route('**/tiles.openfreemap.org/**', r => r.fulfill({ status: 404, body: '' }));
  await ctx.route('**/data.cityofnewyork.us/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
  const page = await ctx.newPage();
  trackErrors(page, errors);
  await page.goto(BASE);
  await page.waitForFunction(() => window.__map);
  check(!await page.evaluate(() => !!window.maplibregl), 'the 3D library isn’t loaded until 3D is opened');
  await page.evaluate(([lat, lng]) => { window.__map.setView([lat, lng], 17, { animate: false }); }, [cam.lat, cam.lng]);
  await page.click('#go3d');
  await page.waitForFunction(() => window.__map3d && window.__map3d.loaded() && window.__map3d.isStyleLoaded(), null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const v = await page.evaluate(() => ({ pitch: window.__map3d.getPitch(), zoom: window.__map3d.getZoom(), c: window.__map3d.getCenter() }));
  check(v.pitch === 60 && Math.abs(v.zoom - 16) < .01 && Math.abs(v.c.lat - cam.lat) < .0005, `3D opens tilted at the same place (${JSON.stringify(v)})`);
  check(await page.isVisible('#map3d') && await page.isVisible('#go2d'), 'over the flat map, with a 2D button');
  const pins = await page.evaluate(() => window.__map3d.queryRenderedFeatures({ layers: ['cams'] }).map(f => f.properties.id));
  check(pins.includes(cam.id), `the cameras are pins (${pins.length} in view)`);
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/map3d.png' });
  const pt = await page.evaluate(([lat, lng]) => { const p = window.__map3d.project([lng, lat]), r = document.querySelector('#gl3d').getBoundingClientRect(); return [r.left + p.x, r.top + p.y]; }, [cam.lat, cam.lng]);
  await page.mouse.click(pt[0] + 3, pt[1] + 2);
  await page.waitForFunction(n => document.querySelector('#viewer').open && document.querySelector('#vname').textContent === n, cam.name, { timeout: 5000 });
  check(true, 'tapping a pin opens that camera');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { window.__map3d.jumpTo({ center: [-73.9855, 40.758] }); });
  await page.click('#go2d');
  check(await page.isHidden('#map3d'), '2D goes back to the flat map');
  const c = await page.evaluate(() => window.__map.getCenter());
  check(Math.abs(c.lat - 40.758) < .0005 && Math.abs(c.lng + 73.9855) < .0005, 'where the 3D view was looking');
  await page.click('#go3d');
  await page.waitForTimeout(500);
  check(await page.isVisible('#map3d'), 'and 3D opens again');
  check(!errors.filter(e => !/404|openfreemap/i.test(e)).length, `no script errors ${errors.join(' / ')}`);
  await browser.close();
});
