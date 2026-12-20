// Bus lanes and truck routes: two map switches, off at first, drawn from NYC Open Data once zoomed in. Data is stubbed.
//   node tests/lanes.test.js file://$PWD/index.html
const { BASE, launch, check, run, trackErrors } = require('./lib');

const json = body => ({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const line = (a, b) => ({ type: 'MultiLineString', coordinates: [[a, b]] });
const BUS = [{ street: '34 STREET', facility: '34th Street', hours: '7AM-7PM', days: 'Mon-Fri', lane_type1: 'Bus Lane', lane_type: 'Curbside', sbs_route1: 'M34', the_geom: line([-73.9950, 40.7520], [-73.9850, 40.7480]) }];
const TRUCK = [{ street: '7 AVENUE', routetype: 'Local', restrictio: '', the_geom: line([-73.9900, 40.7500], [-73.9860, 40.7560]) },
  { street: 'WEST 42 STREET', routetype: 'Through', restrictio: '', the_geom: line([-73.9950, 40.7590], [-73.9830, 40.7540]) }];

run(async () => {
  const browser = await launch(), errors = [], asked = { bus: 0, truck: 0 };
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 850 } });
  await ctx.addInitScript(() => {
    if (!localStorage.getItem('nyc-cams')) localStorage.setItem('nyc-cams', JSON.stringify({ view: 'map', layers: { alerts: false } }));
    let v;
    Object.defineProperty(window, 'L', { configurable: true, get: () => v, set: x => { v = x; x.Map.addInitHook(function () { window.__map = this; }); } });
  });
  await ctx.route('**/data.cityofnewyork.us/resource/ycrg-ses3.json**', r => { asked.bus++; r.fulfill(json(BUS)); });
  await ctx.route('**/data.cityofnewyork.us/resource/jjja-shxy.json**', r => { asked.truck++; r.fulfill(json(TRUCK)); });
  await ctx.route('**/data.cityofnewyork.us/resource/inkn-q76z.json**', r => r.fulfill(json([])));
  const page = await ctx.newPage();
  trackErrors(page, errors);
  await page.goto(BASE);
  await page.waitForFunction(() => window.__map);
  await page.waitForSelector('#lyBus');
  check(await page.getAttribute('#lyBus', 'aria-pressed') === 'false' && await page.getAttribute('#lyTruck', 'aria-pressed') === 'false', 'Bus lanes and Truck routes switches, both off at first');
  await page.click('#lyBus');
  await page.waitForTimeout(800);
  const count = cls => page.evaluate(c => { let n = 0; window.__map.eachLayer(l => { if (l.options?.className === c && l.getLatLngs) n++; }); return n; }, cls);
  check(!asked.bus && !await count('buslane'), 'zoomed out, nothing is fetched');
  await page.evaluate(() => { window.__map.setView([40.7520, -73.9890], 15, { animate: false }); });
  await page.waitForFunction(() => { let n = 0; window.__map.eachLayer(l => { if (l.options?.className === 'buslane') n++; }); return n; });
  check(await count('buslane') === 1 && !asked.truck, 'zoomed in, bus lanes are drawn (and only what is switched on is asked for)');
  // a real pointer over the middle of the lane, so this checks it can be reached under the camera pins' canvas
  const pt = await page.evaluate(() => { const p = window.__map.latLngToContainerPoint([40.7500, -73.9900]), r = document.querySelector('#map').getBoundingClientRect(); return [r.left + p.x, r.top + p.y]; });
  await page.mouse.move(pt[0], pt[1]);
  await page.waitForSelector('.leaflet-tooltip');
  const t = await page.innerText('.leaflet-tooltip');
  check(/Bus Lane/.test(t) && /M34/.test(t) && /7AM-7PM · Mon-Fri/.test(t), `a bus lane shows its hours and days (“${t.replace(/\n/g, ' / ')}”)`);
  await page.click('#lyTruck');
  await page.waitForFunction(() => { let n = 0; window.__map.eachLayer(l => { if (l.options?.className === 'truckroute') n++; }); return n === 2; });
  const dashes = await page.evaluate(() => { const d = []; window.__map.eachLayer(l => { if (l.options?.className === 'truckroute') d.push(l.options.dashArray); }); return d; });
  check(dashes.filter(Boolean).length === 1, `truck routes: through solid, local dashed (${JSON.stringify(dashes)})`);
  await page.click('#lyBus');
  await page.waitForTimeout(200);
  check(!await count('buslane') && await count('truckroute') === 2, 'each switch turns off only its own lines');
  check(await page.evaluate(() => JSON.parse(localStorage.getItem('nyc-cams')).layers.truck === true), 'the switches are remembered');
  check(!errors.length, `no script errors ${errors.join(' / ')}`);
  await browser.close();
});
