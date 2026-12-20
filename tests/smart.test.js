// The Smart wall: a Smart chip that picks the cameras worth watching now (by live alerts, then your routes, your
// subway stations, near you and your saved cameras), each tile saying why, in that order, and looking again when
// something changes. The Alerts Worker, the Subway Board Worker and OSRM are stubbed; camera pictures are live.
//   node tests/smart.test.js file://$PWD/index.html
const { BASE, launch, check, run, trackErrors, openSearch, shot } = require('./lib');
const { api } = require('./fixtures/subway');
const fs = require('fs');
const path = require('path');

const cams = require('vm').runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'cameras.js'), 'utf8') + ';window.NYC_CAMERAS', { window: {} }).cameras;
const near = (lat, lng) => cams.map(c => [c, Math.hypot(c.lat - lat, (c.lng - lng) * 0.76)]).sort((a, b) => a[1] - b[1])[0][0];
const FIRE = [40.758, -73.9855];
const fireCam = near(...FIRE);
const saved = cams.find(c => c.area === 'Queens');
const dest = near(40.6928, -73.9903); // a route in Brooklyn, far from the fire
const json = body => ({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

run(async () => {
  const browser = await launch(), errors = [];
  const now = Date.now();
  let items = [
    { id: 'notify:fire', kind: 'fire', title: '3 alarm fire, 7 Av & W 45 St', lat: FIRE[0], lng: FIRE[1], r: 150, sev: 3, start: now - 5 * 60e3, first: now - 5 * 60e3, src: 'Notify NYC' },
    { id: 'nws:1', kind: 'weather', title: 'Wind Advisory', lat: 40.6, lng: -74.1, r: 0, sev: 2, start: now - 3600e3,
      poly: { type: 'Polygon', coordinates: [[[-74.2, 40.5], [-74.0, 40.5], [-74.0, 40.7], [-74.2, 40.7], [-74.2, 40.5]]] }, src: 'National Weather Service' },
  ];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, geolocation: { latitude: 40.7128, longitude: -74.006 }, permissions: ['geolocation'] });
  await ctx.addInitScript(([fav, to]) => {
    if (!localStorage.getItem('nyc-cams'))
      localStorage.setItem('nyc-cams', JSON.stringify({ fav: [fav], routes: [{ name: 'Home → Work', from: { lat: 40.6865, lng: -73.9775 }, to }] }));
  }, [saved.id, dest.id]);
  let asks = 0;
  await ctx.route(/nyc-alerts\.nyc-cams-pukt/, r => { asks++; r.fulfill(json({ updated: Date.now(), items, sources: {} })); });
  await ctx.route(/winter-wood-6781/, r => r.fulfill(json(api(new URL(r.request().url())))));
  await ctx.route('**/router.project-osrm.org/**', r => r.fulfill(json({ code: 'Ok', routes: [{ distance: 2000, duration: 400,
    geometry: { coordinates: [[-73.9775, 40.6865], [-73.9850, 40.6900], [dest.lng, dest.lat]] } }] })));
  const page = await ctx.newPage();
  trackErrors(page, errors);
  await page.goto(BASE);
  await page.waitForSelector('#grid .tile');
  await openSearch(page);
  check(await page.$('#chips [data-filter="smart"]'), 'a Smart chip next to All');
  await page.click('#chips [data-filter="smart"]');
  await page.waitForFunction(() => document.querySelector('#grid .tile .why'));
  const tiles = await page.$$eval('#grid .tile', ts => ts.map(t => ({ id: t.dataset.id, name: t.querySelector('.name').textContent, why: t.querySelector('.why')?.textContent || '' })));
  check(tiles.length > 5 && tiles.length <= 48 && tiles.every(t => t.why), `the wall shows a short pick, each tile with a reason (${tiles.length} cameras)`);
  check(tiles[0].why.startsWith('🔥 Fire · 3 alarm fire') && tiles.slice(0, 4).some(t => t.id === fireCam.id), `cameras by the live fire come first (“${tiles[0].why}”, ${tiles[0].name})`);
  check(tiles.filter(t => /Fire/.test(t.why)).length <= 4, 'at most four cameras per alert');
  check(!tiles.some(t => /Wind Advisory/.test(t.why)), 'a weather warning over a whole area picks no cameras');
  const order = tiles.map(t => /Fire/.test(t.why) ? 0 : /^On Home → Work/.test(t.why) ? 1 : /station/.test(t.why) ? 2 : /Saved/.test(t.why) ? 4 : 3);
  check(order.every((x, i) => !i || x >= order[i - 1]), `then your route, your stations and your saved cameras, in that order (${order.join('')})`);
  check(tiles.some(t => /^On Home → Work/.test(t.why)), 'cameras along your saved route');
  check(tiles.some(t => /By Bedford Av station/.test(t.why)) && tiles.some(t => /By 14 St-Union Sq station/.test(t.why)), 'cameras by your saved subway stations');
  check(tiles.some(t => t.id === saved.id && /Saved/.test(t.why)), 'your saved cameras');
  check(!tiles.some(t => /stream/i.test(t.name)), 'no video streams');
  const line = await page.innerText('#filtertext');
  check(/Smart/.test(line) && new RegExp(`${tiles.length} cameras`).test(line), `the line under the bar says so (“${line}”)`);
  check(await page.innerText('#chips [data-filter="smart"] small') === String(tiles.length), 'the chip counts them');
  if (process.env.SHOTS) await shot(page, 'smart-wall');

  // Nearest first adds the cameras near you, straight away
  await page.click('#near');
  await page.waitForFunction(() => [...document.querySelectorAll('#grid .why')].some(w => /Near you/.test(w.textContent)));
  check(true, 'turning on Nearest first adds cameras near you');

  // the viewer and the tour go through the Smart list in its order
  const [first, second] = await page.$$eval('#grid .tile .name', n => n.slice(0, 2).map(x => x.textContent));
  await page.click('#grid .tile .shot');
  await page.waitForFunction(() => document.querySelector('#viewer').open);
  check(await page.innerText('#vname') === first, 'opening the first tile opens that camera');
  await page.keyboard.press('ArrowRight');
  check(await page.innerText('#vname') === second, 'next goes to the second Smart pick');
  await page.click('#vclose');

  // a new alert lands: it looks again and the wall changes by itself
  items = [{ id: 'notify:water', kind: 'water', title: 'Water main break, Bedford Av', lat: 40.7173, lng: -73.9569, r: 200, sev: 2, start: Date.now(), first: Date.now(), src: 'Notify NYC' }];
  await page.evaluate(() => { const real = Date.now; Date.now = () => real() + 3 * 60e3; }); // the 2-minute look again
  await page.evaluate(() => document.querySelector('#chips [data-filter="all"]').click());
  await page.click('#chips [data-filter="smart"]');
  await page.waitForFunction(() => /Water main break/.test(document.querySelector('#grid .tile .why')?.textContent || ''), null, { timeout: 15000 });
  check(true, 'a new alert changes the wall');
  check(!(await page.$$eval('#grid .why', w => w.some(x => /3 alarm fire/.test(x.textContent)))), 'an alert that has ended drops off');

  // the reason only shows on the Smart wall
  await page.click('#chips [data-filter="all"]');
  check(!(await page.$('#grid .why')), 'All shows no reasons');
  check(!errors.length, `no script errors ${errors.join(' / ')}`);
  await browser.close();
});
