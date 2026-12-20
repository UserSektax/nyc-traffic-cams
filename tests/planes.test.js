// Planes on the map: a switch (off at first, remembered), every plane pointed the way it flies and coloured by
// height, call signs once zoomed in, gliding between answers, and a tap for the flight, its route and the cameras
// under a low one. The Planes Worker and adsbdb.com are stubbed; Leaflet and map tiles load for real.
//   node tests/planes.test.js file://$PWD/index.html
const { BASE, launch, check, run, trackErrors, shot } = require('./lib');
const fs = require('fs');
const path = require('path');

const cams = require('vm').runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'cameras.js'), 'utf8') + ';window.NYC_CAMERAS', { window: {} }).cameras;
const near = (lat, lng) => cams.map(c => [c, Math.hypot(c.lat - lat, (c.lng - lng) * 0.76)]).sort((a, b) => a[1] - b[1])[0][0];
const below = near(40.758, -73.9855); // the helicopter hovers over this camera
const json = body => ({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const PLANES = [
  { hex: 'a1b2c3', cs: 'JBU1234', reg: 'N123JB', type: 'A320', lat: 40.70, lng: -73.90, alt: 8000, gs: 250, trk: 90, vr: -900, cat: 'A3', gnd: false, seen: 0 },
  { hex: 'a9e001', cs: 'N911NY', reg: 'N911NY', type: 'B429', lat: below.lat, lng: below.lng, alt: 1200, gs: 0, trk: 0, vr: 0, cat: 'A7', gnd: false, seen: 0 },
  { hex: 'ab0001', cs: 'DAL22', reg: 'N1', type: 'B763', lat: 40.6413, lng: -73.7781, alt: 0, gs: 5, trk: 310, cat: 'A5', gnd: true, seen: 0 },
];

run(async () => {
  const browser = await launch(), errors = [], asked = { now: 0, route: 0 };
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 850 } });
  await ctx.addInitScript(() => {
    if (!localStorage.getItem('nyc-cams')) localStorage.setItem('nyc-cams', JSON.stringify({ view: 'map', layers: { alerts: false } }));
    let v;
    Object.defineProperty(window, 'L', { configurable: true, get: () => v, set: x => { v = x; x.Map.addInitHook(function () { window.__map = this; }); } });
  });
  let list = PLANES;
  await ctx.route(/nyc-planes\.nyc-cams-pukt/, r => { asked.now++; r.fulfill(json({ now: Date.now(), src: 'adsb.lol', planes: list })); });
  await ctx.route(/api\.adsbdb\.com/, r => {
    const u = r.request().url();
    if (/callsign\/JBU1234/.test(u)) { asked.route++; return r.fulfill(json({ response: { flightroute: { callsign: 'JBU1234', callsign_iata: 'B61234', airline: { name: 'JetBlue Airways' },
      origin: { iata_code: 'BOS', municipality: 'Boston', latitude: 42.36, longitude: -71.01 }, destination: { iata_code: 'JFK', municipality: 'New York', latitude: 40.64, longitude: -73.78 } } } })); }
    if (/aircraft\/a1b2c3/.test(u)) return r.fulfill(json({ response: { aircraft: { type: 'A320 232', manufacturer: 'Airbus', registration: 'N123JB', registered_owner: 'JetBlue', url_photo_thumbnail: null } } }));
    r.fulfill({ status: 404, ...json({ response: 'unknown aircraft' }) }); // what adsbdb.com answers for a plane it doesn't know
  });
  await ctx.route(/winter-wood-6781/, r => r.fulfill(json([])));
  const page = await ctx.newPage();
  trackErrors(page, errors);
  await page.goto(BASE);
  await page.waitForFunction(() => window.__map);
  await page.waitForSelector('#lyPlanes');
  check(await page.getAttribute('#lyPlanes', 'aria-pressed') === 'false' && !(await page.$('.plane')), 'a Planes switch, off at first, and no planes');
  await page.waitForTimeout(300);
  check(!asked.now, 'nothing is asked for while it’s off');

  await page.click('#lyPlanes');
  await page.waitForFunction(() => document.querySelectorAll('.leaflet-marker-icon.plane').length === 3);
  check(await page.innerText('#plcount') === '3', 'switched on: three planes, and the switch counts them');
  const turns = await page.$$eval('.plane svg', s => s.map(x => x.style.transform));
  check(turns.includes('rotate(90deg)') && turns.includes('rotate(310deg)'), `each plane points the way it flies (${turns.join(', ')})`);
  const fills = await page.$$eval('.plane path', s => s.map(x => x.getAttribute('fill')));
  check(new Set(fills).size === 3, `coloured by height: low, middle and on the ground differ (${fills.join(', ')})`);
  check(!(await page.$('.planelabel')), 'zoomed out: no call signs');

  // between answers a moving plane keeps going along its heading; one standing still stays put
  const at = () => page.evaluate(() => { const o = {}; window.__map.eachLayer(l => { if (l.options?.title && l.getLatLng && l.options.pane === 'planes') o[l.options.title] = l.getLatLng(); }); return o; });
  const a = await at();
  await page.waitForTimeout(2300);
  const b = await at();
  check(b.JBU1234.lng > a.JBU1234.lng && Math.abs(b.JBU1234.lat - a.JBU1234.lat) < 1e-4, `a plane flying east glides east between answers (${a.JBU1234.lng.toFixed(5)} → ${b.JBU1234.lng.toFixed(5)})`);
  check(b.N911NY.lat === a.N911NY.lat && b.N911NY.lng === a.N911NY.lng, 'a hovering helicopter stays put');

  await page.evaluate(() => { window.__map.setView([40.70, -73.92], 13, { animate: false }); });
  await page.waitForSelector('.planelabel');
  const lbl = await page.$$eval('.planelabel', s => s.map(x => x.innerText.replace(/\s+/g, ' ')));
  check(lbl.some(t => /JBU1234/.test(t) && /8\.0k/.test(t)), `zoomed in: call sign and height beside the plane (${lbl.join(' | ')})`);

  // tap the airliner: its flight, airline, where from and to, height, speed and what it is
  await page.evaluate(() => { window.__map.eachLayer(l => { if (l.options?.title === 'JBU1234') l.fire('click'); }); });
  await page.waitForFunction(() => /Boston/.test(document.querySelector('.planepop')?.innerText || ''));
  const pop = (await page.$eval('.planepop .leaflet-popup-content', e => e.textContent)).replace(/\n+/g, ' / ');
  check(/JetBlue Airways/.test(pop) && /Boston \(BOS\) → New York \(JFK\)/.test(pop) && /8,000 ft/.test(pop) && /288 mph/.test(pop) && /descending/.test(pop) && /Airbus A320/.test(pop),
    `tapping a plane shows its flight, route, height and speed (“${pop}”)`);
  check(!/out of date/.test(pop), 'a plane heading for its destination gets no doubt about its route');
  check(await page.$('.plane.chosen') && await page.evaluate(() => { let n = 0; window.__map.eachLayer(l => { if (l.options?.dashArray === '2 6') n++; }); return n; }) <= 1, 'the tapped plane is highlighted');
  if (process.env.SHOTS) { await page.waitForTimeout(800); await shot(page, 'planes-popup'); }

  // tap the low helicopter: the cameras under it, which open in the viewer
  await page.evaluate(([lat, lng]) => { window.__map.setView([lat, lng], 15, { animate: false }); }, [below.lat, below.lng]);
  await page.evaluate(() => { window.__map.eachLayer(l => { if (l.options?.title === 'N911NY') l.fire('click'); }); });
  await page.waitForSelector('.planepop [data-cam]');
  await page.waitForTimeout(400);
  const hp = await page.$eval('.planepop .leaflet-popup-content', e => e.textContent);
  check(await page.$$eval('.planepop', s => s.length) === 1, 'one plane’s card at a time');
  check(/Helicopter/.test(hp) && /1,200 ft · hovering/.test(hp) && /Cameras below/.test(hp) && hp.includes(below.name), `a low helicopter lists the cameras below it (${below.name}: “${hp}”)`);
  await page.click('.planepop [data-cam]');
  await page.waitForFunction(() => document.querySelector('#viewer').open);
  check(await page.innerText('#vname') === below.name, 'tapping one opens it in the viewer');
  await page.click('#vclose');

  // a plane that stops being reported is dropped after a minute, not straight away
  list = PLANES.slice(0, 2);
  await page.evaluate(() => new Promise(r => setTimeout(r, 5600)));
  check(await page.$$eval('.leaflet-marker-icon.plane', s => s.length) === 3, 'a plane missing from one answer stays for now');
  check(asked.now >= 2, `it asks again every 5 seconds (${asked.now} asks)`);

  check(await page.evaluate(() => JSON.parse(localStorage.getItem('nyc-cams')).layers.planes === true), 'the switch is remembered');
  await page.click('#lyPlanes');
  await page.waitForTimeout(200);
  check(!(await page.$('.plane')) && await page.innerText('#plcount') === '', 'switched off: the planes go');
  const real = errors.filter(e => !/status of 404/.test(e)); // adsbdb.com's “unknown aircraft” answer is a 404, which the browser logs
  check(!real.length, `no script errors ${real.join(' / ')}`);
  await browser.close();
});
