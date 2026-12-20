// The map stays light at street level: subway stops, trains and their name labels are drawn only around the part of
// the map on screen, not for the whole city, and a move to somewhere else draws the ones there.
// (With every stop and train labelled city-wide, a zoomed-in map with Subway on fell to about one frame a second.)
//   node tests/mapspeed.test.js file://$PWD/index.html
const { BASE, launch, check, run, trackErrors } = require('./lib');
const { api } = require('./fixtures/subway');

run(async () => {
  const browser = await launch(), errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 } });
  await ctx.addInitScript(() => {
    if (!localStorage.getItem('nyc-cams')) localStorage.setItem('nyc-cams', JSON.stringify({ view: 'map', layers: { alerts: false } }));
    if (!localStorage.getItem('nyc-subway')) localStorage.setItem('nyc-subway', JSON.stringify({ layer: true }));
    let v;
    Object.defineProperty(window, 'L', { configurable: true, get: () => v, set: x => { v = x; x.Map.addInitHook(function () { window.__map = this; }); } });
  });
  await ctx.route(/winter-wood-6781/, r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(api(new URL(r.request().url()))) }));
  await ctx.route('**/data.cityofnewyork.us/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
  const page = await ctx.newPage();
  trackErrors(page, errors);
  await page.goto(BASE);
  await page.waitForFunction(() => window.__map && document.querySelector('#map .substop'));
  const texts = sel => page.$$eval(sel, ls => ls.map(l => l.textContent));

  await page.evaluate(() => { window.__map.setView([40.7553, -73.9874], 17, { animate: false }); }); // Times Sq
  await page.waitForSelector('.stoplabel');
  const stops = await texts('.stoplabel'), trains = await texts('.trainlabel');
  check(stops.some(s => /Times Sq/.test(s)), `Times Sq wears its name at street level (${stops.length} stop labels)`);
  check(!stops.some(s => /St George|Bedford|Botanic/.test(s)), 'stops far off screen get no label (or marker)');
  check(!trains.some(s => /Canarsie/.test(s)), 'a train far off screen (an L in Brooklyn) gets no marker or label');
  const tips = await page.locator('#map .leaflet-tooltip').count();
  check(tips < 60, `only a few dozen labels on the page (${tips})`);

  await page.evaluate(() => { window.__map.setView([40.7173, -73.9569], 17, { animate: false }); }); // Bedford Av
  await page.waitForFunction(() => [...document.querySelectorAll('.stoplabel')].some(l => /Bedford/.test(l.textContent)));
  await page.waitForTimeout(400); // removed labels fade out for 200 ms before they leave the page
  check(!(await texts('.stoplabel')).some(s => /Times Sq/.test(s)), 'after moving to Bedford Av, its stop shows and Times Sq’s is gone');

  await page.evaluate(() => { window.__map.setView([40.73, -73.98], 12, { animate: false }); });
  await page.waitForTimeout(400);
  check(await page.locator('#map .substop').count() >= 10, 'zoomed out, the stops across the view are all drawn');
  check(!errors.length, `no script errors ${errors.join(' / ')}`);
  await browser.close();
});
