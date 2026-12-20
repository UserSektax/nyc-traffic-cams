// The map's Alerts layer: red bubbles over disruptions, your commute checked against them, nearby cameras, the
// 24-hour replay, notifications, 311 reports, work zones and the subway's alerted lines. Every service is stubbed:
// the Alerts Worker, the Subway Board Worker, NYC Open Data and OSRM. Leaflet and map tiles load for real.
//   node tests/alerts.test.js file://$PWD/index.html
const { BASE, launch, check, run, trackErrors, shot } = require('./lib');
const { api } = require('./fixtures/subway');
const fs = require('fs');
const path = require('path');

const cams = require('vm').runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'cameras.js'), 'utf8') + ';window.NYC_CAMERAS', { window: {} }).cameras;
const near = (lat, lng) => cams.map(c => [c, Math.hypot(c.lat - lat, (c.lng - lng) * 0.76)]).sort((a, b) => a[1] - b[1])[0][0];
const TIMES_SQ = [40.758, -73.9855];
const dest = near(40.7614, -73.9776); // the saved route ends at a camera just past Times Square
const json = body => ({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

run(async () => {
  const browser = await launch(), errors = [];
  const now = Date.now();
  const ITEMS = [
    { id: 'notify:fire', kind: 'fire', title: 'Fire <b>7 Av</b> & W 45 St', text: 'FDNY on scene. Expect delays.', lat: TIMES_SQ[0], lng: TIMES_SQ[1], r: 250, sev: 3,
      start: now - 5 * 60e3, first: now - 5 * 60e3, end: now + 3600e3, src: 'Notify NYC', url: 'https://a858-nycnotify.nyc.gov/notifynyc/' },
    { id: 'event:1', kind: 'event', title: 'Block party', text: 'Full Street Closure: Bleecker St', lat: 40.735, lng: -74.0048, r: 250, sev: 2,
      start: now - 5 * 3600e3, end: now + 3600e3, src: 'NYC permitted events', url: 'https://www.nyc.gov/' },
    { id: 'nws:1', kind: 'weather', title: 'Wind Advisory', text: 'Gusts to 50 mph.', lat: 40.6, lng: -74.1, r: 0, sev: 2, start: now - 3600e3, end: now + 7200e3,
      poly: { type: 'Polygon', coordinates: [[[-74.2, 40.5], [-74.0, 40.5], [-74.0, 40.7], [-74.2, 40.7], [-74.2, 40.5]]] }, src: 'National Weather Service', url: 'https://alerts.weather.gov/' },
  ];
  const HIST = [{ ...ITEMS[1], first: now - 5 * 3600e3, last: now }, { id: 'notify:old', kind: 'water', title: 'Water main break', lat: 40.70, lng: -73.95, r: 300, sev: 2,
    first: now - 10 * 3600e3, last: now - 8 * 3600e3, src: 'Notify NYC' }];
  let items = ITEMS;
  const asked = { now: 0, hist: 0, n311: 0, work: 0, osrm: 0 };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(([d]) => {
    if (!localStorage.getItem('nyc-cams')) // the first visit only: later visits keep what the page saved
      localStorage.setItem('nyc-cams', JSON.stringify({ view: 'map', routes: [{ name: 'Home → Work', from: { lat: 40.7505, lng: -73.9934 }, to: d }] }));
    window.__notes = [];
    window.Notification = class { constructor(t, o) { window.__notes.push({ title: t, ...o }); } static requestPermission() { window.Notification.permission = 'granted'; return Promise.resolve('granted'); } };
    window.Notification.permission = 'default';
  }, [dest.id]);
  await ctx.route(/nyc-alerts\.nyc-cams-pukt/, r => {
    const p = new URL(r.request().url()).pathname;
    if (p === '/history') { asked.hist++; return r.fulfill(json({ updated: Date.now(), items: HIST })); }
    asked.now++;
    r.fulfill(json({ updated: Date.now(), items, sources: { weather: { ok: true }, notify: { ok: true }, events: { ok: true }, '511ny': { ok: false } } }));
  });
  await ctx.route(/winter-wood-6781/, r => r.fulfill(json(api(new URL(r.request().url())))));
  await ctx.route('**/router.project-osrm.org/**', r => { asked.osrm++; r.fulfill(json({ code: 'Ok', routes: [{ distance: 2000, duration: 400,
    geometry: { coordinates: [[-73.9934, 40.7505], [-73.9855, 40.7580], [dest.lng, dest.lat]] } }] })); });
  await ctx.route('**/data.cityofnewyork.us/resource/fhrw-4uyv.json**', r => { asked.n311++; r.fulfill(json([
    { latitude: '40.7580', longitude: '-73.9855', complaint_type: 'Street Condition' }, { latitude: '40.7581', longitude: '-73.9856', complaint_type: 'Illegal Parking' },
    { latitude: '40.70', longitude: '-73.95', complaint_type: 'Sewer' }])); });
  await ctx.route('**/data.cityofnewyork.us/resource/inkn-q76z.json**', r => r.fulfill(json([]))); // one-way streets: none here
  await ctx.route('**/data.cityofnewyork.us/resource/478a-yykk.json**', r => r.fulfill(json([ // a closed intersection, off the route
    { the_geom: { type: 'Point', coordinates: [-73.95, 40.70] }, onstreetname: 'BEDFORD AVENUE', fromstreetname: 'GRAND STREET', purpose: 'CORES OR BORINGS', work_end_date: '2027-01-08T00:00:00.000' }])));
  await ctx.route('**/data.cityofnewyork.us/resource/i6b5-j7bu.json**', r => { if (/intersects/.test(decodeURIComponent(r.request().url()))) asked.work++; r.fulfill(json([
    { the_geom: { type: 'MultiLineString', coordinates: [[[-73.98969, 40.75403], [-73.98763, 40.75598]]] }, onstreetname: '7 AVENUE', fromstreetname: 'WEST 37 STREET',
      tostreetname: 'WEST 39 STREET', purpose: 'MAJOR INSTALLATIONS - TELEPHONE', work_end_date: '2027-03-08T00:00:00.000' }])); });
  const page = await ctx.newPage();
  trackErrors(page, errors);
  await page.clock.install();
  await page.goto(BASE);
  await page.waitForSelector('#lyAlerts');

  // ---- bubbles ----
  await page.waitForFunction(() => document.querySelectorAll('path.aoe').length >= 3);
  check(await page.getAttribute('#lyAlerts', 'aria-pressed') === 'true', 'Alerts is on from the start');
  check(await page.textContent('#dzcount') === '3', 'the switch counts the alerts (3)');
  const fill = await page.$eval('path.aoe.sev3', p => [p.getAttribute('fill'), +p.getAttribute('fill-opacity')]);
  check(fill[0] === '#d93025' && fill[1] > 0 && fill[1] < .5, `bubbles are red and see-through (${fill})`);
  check(await page.locator('path.aoe.fresh').count() === 1, 'only the alert from the last 15 minutes pulses');
  check(await page.locator('path.aoe[stroke-dasharray]').count() === 1, 'a weather warning is drawn as its own shape');

  // ---- commute ----
  await page.waitForFunction(() => /Home → Work/.test(document.querySelector('#dzbar')?.textContent || ''));
  const bar = await page.textContent('#dzbar');
  check(/1\s*on Home → Work/.test(bar), `the commute bar names the route with an alert on it (“${bar.trim()}”)`);
  check(/1\s*closed street on Home → Work/.test(bar), `and a street closed for construction on the route (7 Av), not the one in Brooklyn (“${bar.trim()}”)`);
  check(/L/.test(bar) && /service alert/.test(bar), 'and the alert on a saved station’s line (L)');
  check(await page.locator('path.aoe.mine').count() === 1, 'the bubble on the route is outlined heavier');
  check(asked.osrm === 1, 'the route’s line is fetched once');

  // ---- popup and nearby cameras ----
  await page.evaluate(() => document.querySelector('path.aoe.mine').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 0, clientY: 0 })));
  await page.waitForSelector('.dzpop');
  check((await page.textContent('.dzpop h3')).includes('<b>7 Av</b>') && !(await page.locator('.dzpop h3 b').count()), 'the title can’t add HTML to the page');
  check(/on your route/.test(await page.textContent('.dzpop .dzkind')), 'the popup says it’s on your route');
  const camBtns = page.locator('.dzpop [data-cam]');
  check(await camBtns.count() >= 1, `it lists cameras nearby (${await camBtns.count()})`);
  await camBtns.first().click();
  await page.waitForSelector('#viewer[open]');
  check(true, 'tapping one opens it in the viewer');
  await page.click('#vclose');

  // ---- replay ----
  await page.$eval('#dzscrub', el => { el.value = String(288 - 9 * 12); el.dispatchEvent(new Event('input')); }); // 9 hours ago
  await page.waitForFunction(() => document.querySelector('#dzcount').textContent === '1');
  check(asked.hist === 1 && !(await page.isHidden('#dzlive')), 'replay 9 hours back shows what was active then (the water main break), with a Live button');
  await page.click('#dzlive');
  await page.waitForFunction(() => document.querySelector('#dzcount').textContent === '3');
  check(await page.textContent('#dzwhen') === 'Now', 'Live comes back to now');

  // ---- notifications ----
  await page.click('#dznotify');
  await page.waitForFunction(() => document.querySelector('#dznotify')?.getAttribute('aria-pressed') === 'true');
  check(!(await page.evaluate(() => window.__notes.filter(n => !/train/.test(n.title)).length)), 'turning notifications on doesn’t repeat alerts already showing');
  items = [...ITEMS, { id: 'notify:new', kind: 'water', title: 'Water main break', text: 'Broadway & W 40 St', lat: 40.7546, lng: -73.9870, r: 300, sev: 2,
    start: Date.now(), end: Date.now() + 3600e3, src: 'Notify NYC' }];
  await page.clock.runFor(2 * 60e3 + 1000);
  await page.waitForFunction(() => window.__notes.some(n => /Water main/.test(n.title)));
  check(true, 'a new alert on the route sends a notification');

  // ---- 311 and work zones ----
  await page.click('#ly311');
  await page.waitForFunction(() => document.querySelector('#ly311').getAttribute('aria-pressed') === 'true');
  await page.waitForTimeout(500);
  check(asked.n311 === 1, '311 reports are fetched when switched on');
  await page.click('#lyWork');
  await page.waitForFunction(() => /Zoom in/.test(document.querySelector('#dznote')?.textContent || '') || document.querySelectorAll('path.workzone').length);
  check(!asked.work, 'work zones wait until you zoom in');
  await page.evaluate(() => document.querySelector('.leaflet-control-zoom-in').click());
  for (let i = 0; i < 4; i++) { await page.click('.leaflet-control-zoom-in'); await page.clock.runFor(400); await page.waitForTimeout(150); }
  await page.clock.runFor(1000);
  await page.waitForFunction(() => document.querySelectorAll('path.workzone').length === 1, null, { timeout: 8000 });
  check(true, 'zoomed in, the street work zone is drawn');

  // ---- subway lines with alerts ----
  await page.click('#sublayer');
  await page.waitForFunction(() => document.querySelectorAll('path.subtrouble').length > 0, null, { timeout: 8000 });
  check(true, 'with the Subway layer on, lines with alerts get a red band');
  await shot(page, 'alerts-map');

  // ---- off, and remembered ----
  await page.click('#lyAlerts');
  await page.waitForFunction(() => !document.querySelectorAll('path.aoe').length);
  check(await page.isHidden('#dzbar') && !(await page.locator('path.subtrouble').count()), 'Alerts off clears the bubbles, the bar and the red bands');
  const before = await page.evaluate(() => localStorage.getItem('nyc-cams'));
  await page.waitForTimeout(1500); // Chromium writes file:// storage to disk a moment later; a quicker reload can read the older copy
  await page.reload();
  await page.waitForSelector('#ly311', { timeout: 60000 });
  await page.waitForFunction(() => document.querySelector('#ly311')?.getAttribute('aria-pressed') === 'true', null, { timeout: 10000 }).catch(() => {});
  const kept = [await page.getAttribute('#lyAlerts', 'aria-pressed'), await page.getAttribute('#ly311', 'aria-pressed'), await page.evaluate(() => localStorage.getItem('nyc-cams'))];
  check(kept[0] === 'false' && kept[1] === 'true', `the switches are remembered (${kept} / before reload: ${before})`);

  check(!errors.length, `no page errors ${JSON.stringify(errors.slice(0, 3))}`);
  await browser.close();
});
