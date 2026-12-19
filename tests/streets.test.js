// Street facts from NYC's Street Centerline: the viewer's "Looking south on 7 Ave · one-way southbound" line, and
// tapping a street on the map. NYC Open Data is stubbed: every ask gets a one-way avenue through the middle of the
// box it asked about, running along Manhattan's grid (29° east of north), southbound.
//   node tests/streets.test.js file://$PWD/index.html
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { BASE, launch, check, run, trackErrors } = require('./lib');

const w = {};
for (const f of ['cameras.js', 'directions.js']) vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), { window: w });
const cam = w.NYC_CAMERAS.cameras.find(c => c.name === '7 Ave @ 34 St');
const json = body => ({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
// the box's middle, from its POLYGON((w s, e s, e n, w n, w s))
function avenue(url) {
  const m = decodeURIComponent(url.replace(/\+/g, ' ')).match(/POLYGON\(\(([-\d.]+) ([-\d.]+), ([-\d.]+) [-\d.]+, [-\d.]+ ([-\d.]+)/);
  if (!m) return [];
  const lng = (+m[1] + +m[3]) / 2, lat = (+m[2] + +m[4]) / 2, r = 29 * Math.PI / 180, d = 0.0008;
  const k = Math.cos(lat * Math.PI / 180);
  return [{ physicalid: '1', stname_label: '7 AVE', trafdir: 'TF', posted_speed: '25', number_travel_lanes: '4', number_park_lanes: '2', bike_lane: '2',
    the_geom: { type: 'MultiLineString', coordinates: [[[lng - d * Math.sin(r) / k, lat - d * Math.cos(r)], [lng + d * Math.sin(r) / k, lat + d * Math.cos(r)]]] } }];
}

run(async () => {
  check(w.NYC_DIRECTIONS.facing[cam.id] === 209, `the test camera faces down 7 Ave (${cam.name}: ${w.NYC_DIRECTIONS.facing[cam.id]}°)`);
  const browser = await launch(), errors = [];
  let down = false;
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  await ctx.addInitScript(() => {
    let v;
    Object.defineProperty(window, 'L', { configurable: true, get: () => v, set: x => { v = x; x.Map.addInitHook(function () { window.__map = this; }); } });
  });
  await ctx.route('**/data.cityofnewyork.us/resource/inkn-q76z.json**', r => down ? r.fulfill({ status: 503, body: 'down' }) : r.fulfill(json(avenue(r.request().url()))));
  const page = await ctx.newPage();
  trackErrors(page, errors);

  // ---- the viewer's street line ----
  await page.goto(BASE + '#cam-' + cam.id);
  await page.waitForSelector('#vstreet:not([hidden])');
  const line = await page.textContent('#vstreet');
  check(line === 'Looking south on 7 Ave · one-way southbound · 25 mph', `the viewer says which street the camera looks along (“${line}”)`);
  const noFacing = w.NYC_CAMERAS.cameras.find(c => w.NYC_DIRECTIONS.facing[c.id] === undefined && !c.kind);
  await page.evaluate(id => { location.hash = 'cam-' + id; }, noFacing.id);
  await page.waitForFunction(n => document.querySelector('#vname').textContent === n, noFacing.name);
  await page.waitForTimeout(500);
  check(await page.isHidden('#vstreet'), 'a camera with no known direction gets no street line');
  await page.keyboard.press('Escape');

  // ---- tap a street ----
  await page.click('#viewBtn');
  await page.waitForFunction(() => window.__map);
  await page.evaluate(() => { window.__map.setView([40.7795, -73.9600], 15, { animate: false }); });
  await page.waitForTimeout(400);
  await page.mouse.click(500, 500);
  await page.waitForTimeout(800);
  check(!await page.locator('.streetpop').count(), 'zoomed out, tapping the map shows nothing');
  await page.evaluate(() => { window.__map.setZoom(17, { animate: false }); });
  await page.waitForTimeout(400);
  await page.mouse.click(500, 500);
  await page.waitForSelector('.streetpop');
  const pop = await page.innerText('.streetpop');
  check(/7 Ave/.test(pop) && /One-way southbound/.test(pop) && /25 mph/.test(pop) && /4 travel lanes, 2 parking/.test(pop) && /Bike lane/.test(pop),
    `at street level, tapping a street shows its name, direction, speed limit and lanes (“${pop.replace(/\n/g, ' / ')}”)`);
  await page.mouse.click(500, 300);
  await page.waitForTimeout(800);
  check(!await page.locator('.streetpop').count(), 'tapping again just closes it');

  // ---- the city's data down ----
  down = true;
  await page.mouse.click(400, 400);
  await page.waitForTimeout(800);
  check(!await page.locator('.streetpop').count(), 'with the city’s data down, a tap shows nothing and breaks nothing');
  check(!errors.filter(e => !/503/.test(e)).length, `no script errors ${errors.join(' / ')}`);
  await browser.close();
});
