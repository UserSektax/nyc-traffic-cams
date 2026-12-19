// One-way streets on the map: arrows along one-way streets at street level, from NYC's Street Centerline (CSCL).
// NYC Open Data is stubbed with three blocks near Times Square; Leaflet and map tiles load for real.
//   node tests/oneway.test.js file://$PWD/index.html
const { BASE, launch, check, run, trackErrors, shot } = require('./lib');

const json = body => ({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const seg = (id, trafdir, coords) => ({ physicalid: id, trafdir, the_geom: { type: 'MultiLineString', coordinates: [coords] } });
// Points run north, as they do in the real data for these avenues. 7 Av goes south (TF), 6 Av north (FT).
const ROWS = [
  seg('1', 'TF', [[-73.9866, 40.7568], [-73.9855, 40.7583]]),  // 7 Av, W 44 to W 45 St
  seg('2', 'FT', [[-73.9839, 40.7556], [-73.9828, 40.7571]]),  // 6 Av, W 44 to W 45 St
  seg('3', 'FT', [[-73.9825, 40.7583], [-73.9845, 40.7591]]),  // W 46 St, running west
];

run(async () => {
  const browser = await launch(), errors = [], asked = [];
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  await ctx.addInitScript(() => {
    if (!localStorage.getItem('nyc-cams')) localStorage.setItem('nyc-cams', JSON.stringify({ view: 'map', layers: { alerts: false } }));
  });
  await ctx.route('**/data.cityofnewyork.us/resource/inkn-q76z.json**', r => { asked.push(decodeURIComponent(r.request().url().replace(/\+/g, ' '))); r.fulfill(json(ROWS)); });
  const page = await ctx.newPage();
  trackErrors(page, errors);
  await page.goto(BASE);
  await page.waitForSelector('#lyOneway[aria-pressed="true"]');
  check(true, 'the map has a One-way switch, on from the start');
  await page.waitForTimeout(800);
  check(!asked.length && !await page.locator('path.oneway').count(), 'zoomed out, no street data is fetched and no arrows drawn');

  // zoom in to street level with the + button
  for (let i = 0; i < 5; i++) { await page.click('.leaflet-control-zoom-in'); await page.waitForTimeout(350); }
  await page.waitForFunction(() => document.querySelector('path.oneway'), null, { timeout: 8000 }).catch(() => {});
  // the stub answers wherever the map is, so look at what was asked and what was drawn
  check(asked.length >= 1, 'at street level it asks for the one-way streets in view');
  check(asked.every(u => /trafdir in \('FT','TF'\)/.test(u) && /intersects\(the_geom, 'POLYGON\(\(/.test(u)), 'only one-way segments, inside the map');
  await shot(page, 'oneway');
  await ctx.close();

  // Directions, checked against a page centred on the stubbed blocks
  const ctx2 = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  await ctx2.addInitScript(() => {
    if (!localStorage.getItem('nyc-cams')) localStorage.setItem('nyc-cams', JSON.stringify({ view: 'map', layers: { alerts: false } }));
    let v; // keep hold of the Leaflet map so the test can centre it
    Object.defineProperty(window, 'L', { configurable: true, get: () => v, set: x => { v = x; x.Map.addInitHook(function () { window.__map = this; }); } });
  });
  await ctx2.route('**/data.cityofnewyork.us/resource/inkn-q76z.json**', r => r.fulfill(json(ROWS)));
  const p2 = await ctx2.newPage();
  trackErrors(p2, errors);
  await p2.goto(BASE);
  await p2.waitForSelector('#lyOneway');
  await p2.evaluate(() => { window.__map.setView([40.7575, -73.9848], 17, { animate: false }); });
  await p2.waitForSelector('path.oneway', { state: 'attached', timeout: 8000 });
  // each chevron is "M back-left L tip L back-right"; its tip lies past the middle of its two back points in the way traffic goes
  const ways = await p2.evaluate(() => {
    const m = window.__map, d = document.querySelector('path.oneway').getAttribute('d');
    return d.split('M').filter(Boolean).map(part => {
      const [l, t, r] = part.trim().split('L').map(xy => xy.trim().split(/[ ,]+/).map(Number));
      const tip = m.layerPointToLatLng(t), mid = m.layerPointToLatLng([(l[0] + r[0]) / 2, (l[1] + r[1]) / 2]);
      return [tip.lat - mid.lat, tip.lng - mid.lng, tip.lat, tip.lng];
    });
  });
  const near = (lat, lng) => ways.filter(w => Math.abs(w[2] - lat) < .0012 && Math.abs(w[3] - lng) < .0012);
  const sev = near(40.7575, -73.9860), six = near(40.7563, -73.9833), w46 = near(40.7587, -73.9835);
  check(ways.length >= 3, `arrows are drawn on each one-way block (${ways.length})`);
  check(sev.length && sev.every(([dl]) => dl < 0), '7 Av (TF: against its point order) points south');
  check(six.length && six.every(([dl]) => dl > 0), '6 Av (FT: with its point order) points north');
  check(w46.length && w46.every(([, dg]) => dg < 0), 'W 46 St points west');
  check(await p2.$eval('path.oneway', p => p.getAttribute('pointer-events') !== 'visiblePainted' && getComputedStyle(p).pointerEvents === 'none'), 'the arrows never get in the way of a tap');

  await p2.evaluate(() => { window.__map.setZoom(14, { animate: false }); });
  await p2.waitForFunction(() => !document.querySelector('path.oneway'));
  check(true, 'zoomed back out, the arrows go away');
  await p2.evaluate(() => { window.__map.setZoom(17, { animate: false }); });
  await p2.waitForSelector('path.oneway', { state: 'attached' });
  await p2.click('#lyOneway');
  check(await p2.getAttribute('#lyOneway', 'aria-pressed') === 'false' && !await p2.locator('path.oneway').count(), 'the switch takes them away');
  const saved = await p2.evaluate(() => localStorage.getItem('nyc-cams'));
  const kept = JSON.parse(saved).layers.oneway;
  // a second visit, starting from what the first one saved (a fresh browser, so no write can still be on its way)
  const ctx3 = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  await ctx3.addInitScript(([v]) => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('nyc-cams', v); sessionStorage.setItem('seeded', '1'); }
    let l;
    Object.defineProperty(window, 'L', { configurable: true, get: () => l, set: x => { l = x; x.Map.addInitHook(function () { window.__map = this; }); } });
  }, [saved]);
  await ctx3.route('**/data.cityofnewyork.us/resource/inkn-q76z.json**', r => r.fulfill(json(ROWS)));
  const p3 = await ctx3.newPage();
  trackErrors(p3, errors);
  await p3.goto(BASE);
  await p3.waitForFunction(() => window.__map);
  await p3.evaluate(() => { window.__map.setView([40.7575, -73.9848], 17, { animate: false }); });
  await p3.waitForTimeout(1000);
  check(kept === false && await p3.getAttribute('#lyOneway', 'aria-pressed') === 'false' && !await p3.locator('path.oneway').count(), 'and is remembered');

  check(!errors.length, `no script errors ${errors.join(' / ')}`);
  await browser.close();
});
