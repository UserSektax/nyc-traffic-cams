// Route to a camera: drive from your location, cameras on the way, Apple Maps handoff.
// Uses the real OSRM routing service, so it needs internet.
const { BASE, launch, check, run, trackErrors, openSearch, shot, camId } = require('./lib');

const DEST = 'Flatbush Ave @ Eastern Pkwy';
const TIMES_SQ = { latitude: 40.7580, longitude: -73.9855 };

run(async () => {
  const browser = await launch();
  async function newPage(opts = {}) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...opts });
    // record copied links instead of using the clipboard
    await ctx.addInitScript(() => {
      window.__copied = [];
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__copied.push(t); return Promise.resolve(); } } });
      Object.defineProperty(navigator, 'share', { value: undefined });
    });
    const page = await ctx.newPage();
    page.errors = [];
    trackErrors(page, page.errors);
    await page.goto(BASE);
    await page.waitForFunction(() => document.querySelectorAll('#grid .tile').length > 0);
    return page;
  }
  // wait for the message that ends a route attempt, not the "Planning a route…" that starts it
  const settled = page => page.waitForFunction(() => {
    const t = document.querySelector('#vmsg').textContent;
    return t && t !== 'Planning a route…';
  }, null, { timeout: 15000 });
  async function openCamera(page, name) {
    const id = await camId(page, name);
    await page.evaluate(i => { location.hash = '#cam-' + i; }, id);
    await page.waitForFunction(() => document.querySelector('#viewer').open);
  }

  // --- a planned route ---
  const page = await newPage({ geolocation: TIMES_SQ, permissions: ['geolocation'] });
  await openSearch(page);
  await page.click('[data-filter="Brooklyn"]');
  const before = await page.locator('#grid .tile').count();
  await openCamera(page, DEST);
  check(await page.locator('#vroute').count() === 1, 'viewer has a Route button');
  await page.click('#vroute');
  await page.waitForFunction(() => !document.querySelector('#routebar').hidden, null, { timeout: 20000 });
  const info = (await page.textContent('#routeinfo')).trim();
  const m = info.match(/^Route to Flatbush Ave @ Eastern Pkwy: \d+\.\d mi, about \d+ min without traffic, (\d+) cameras on the way$/);
  check(m && +m[1] >= 3, `route planned: "${info}"`);
  check(!(await page.evaluate(() => document.querySelector('#viewer').open)), 'viewer closes to show the route');
  check(await page.isHidden('#searchPanel') && (await page.getAttribute('#searchBtn', 'aria-expanded')) === 'false', 'open panels close when a route starts');

  const names = await page.locator('#grid .tile .name').allTextContents();
  check(names.length === +m[1] && names[names.length - 1] === DEST, `grid shows the cameras on the way, ending at the destination:\n      ${names.join(' → ')}`);
  const [d0, d1] = await page.evaluate(([a, b]) => {
    const cams = window.NYC_CAMERAS.cameras, f = n => cams.find(c => c.name === n);
    const dist = c => Math.hypot(c.lat - 40.758, (c.lng + 73.9855) * 0.76);
    return [dist(f(a)), dist(f(b))];
  }, [names[0], names[names.length - 1]]);
  check(d0 < d1, 'cameras are in driving order (first is nearest the start)');
  const href = await page.getAttribute('#routeApple', 'href');
  check(href.startsWith('https://maps.apple.com/?saddr=40.758,-73.9855&daddr=') && href.endsWith('&dirflg=d'), `Drive in Apple Maps link: ${href}`);
  check(!(await page.isVisible('#filterline')), 'filter line steps aside during a route');
  await shot(page, 'route-grid');

  await page.locator('#grid .tile .shot').first().click();
  await page.waitForFunction(() => document.querySelector('#viewer').open);
  await page.keyboard.press('ArrowRight');
  check((await page.textContent('#vname')) === names[1], 'viewer steps through the route in driving order');
  await page.keyboard.press('Escape');

  await page.click('#routeView');
  await page.waitForSelector('#map path.route-line', { timeout: 30000 });
  check(true, 'route line drawn on the map');
  check((await page.textContent('#routeView')).trim() === 'Show cameras', 'route bar offers the way back to the cameras');
  await page.waitForTimeout(2000);
  await shot(page, 'route-map');
  await page.click('#routeView');
  for (let i = 0; i < 3; i++) { await page.click('#routeView'); await page.waitForTimeout(300); }
  check(await page.evaluate(() => document.querySelectorAll('#map .leaflet-overlay-pane svg').length) === 1,
    'switching between map and cameras keeps one route drawing layer');
  await page.click('#routeView');
  await page.click('#routeEnd');
  check(await page.isHidden('#routebar') && (await page.locator('#grid .tile').count()) === before,
    `End route brings back the Brooklyn list (${before} cameras)`);
  await openCamera(page, DEST);
  await page.click('#vroute');
  await page.waitForFunction(() => !document.querySelector('#routebar').hidden, null, { timeout: 20000 });
  await openSearch(page);
  await page.click('[data-filter="Queens"]');
  const queens = await page.evaluate(() => window.NYC_CAMERAS.cameras.filter(c => c.area === 'Queens').length);
  check(await page.isHidden('#routebar') && (await page.locator('#grid .tile').count()) === queens,
    `choosing a borough during a route ends it and shows that borough (Queens ${queens})`);
  check(page.errors.length === 0, 'no script errors' + (page.errors.length ? ': ' + page.errors.join(' / ') : ''));

  // --- saved routes ---
  const sv = await newPage({ geolocation: TIMES_SQ, permissions: ['geolocation'] });
  const ready = async () => { await sv.reload(); await sv.waitForFunction(() => document.querySelectorAll('#grid .tile').length > 0); };
  const routeNames = async () => (await sv.locator('#savedRoutes [data-route]').allTextContents()).map(t => t.trim());
  await openCamera(sv, DEST);
  await sv.click('#vroute');
  await sv.waitForFunction(() => !document.querySelector('#routebar').hidden, null, { timeout: 20000 });
  check(await sv.isVisible('#routeSave') && (await sv.textContent('#routeSave')).trim() === 'Save route', 'route bar offers Save route');
  let asked = null;
  sv.once('dialog', d => { asked = { message: d.message(), def: d.defaultValue() }; d.accept('Home to Flatbush'); });
  await sv.click('#routeSave');
  check(asked && asked.message === 'Name this route' && asked.def === `To ${DEST}`, `Save route asks for a name (${JSON.stringify(asked)})`);
  const destId = await camId(sv, DEST);
  await sv.click('#routeShare');
  await sv.waitForTimeout(100);
  const routeLink = await sv.evaluate(() => window.__copied[window.__copied.length - 1]);
  check(new RegExp(`#route=40\\.758\\d*,-73\\.9855\\d*,${destId}$`).test(routeLink || ''), `Share copies a link to the route (${routeLink})`);
  const shared = await newPage(); // no location permission: the link carries the start
  await shared.evaluate(h => { location.hash = h; }, routeLink.slice(routeLink.indexOf('#')));
  await shared.waitForFunction(() => !document.querySelector('#routebar').hidden, null, { timeout: 20000 }).catch(() => {});
  const sharedApple = await shared.getAttribute('#routeApple', 'href');
  check(await shared.isVisible('#routebar') && sharedApple.includes('saddr=40.758,-73.9855'), `a shared route opens from the sharer's start (${sharedApple})`);
  await sv.click('#routeEnd');
  await sv.click('#savedBtn');
  check(await sv.isVisible('#savedRoutes') && (await routeNames()).join() === 'Home to Flatbush', 'the Saved list shows the saved route');
  await ready();
  await sv.click('#savedBtn');
  check((await routeNames()).join() === 'Home to Flatbush', 'saved routes are kept after a reload');
  await sv.context().setGeolocation({ latitude: 40.7282, longitude: -73.7949 }); // now in Queens
  await sv.click('#savedRoutes [data-route]');
  await sv.waitForFunction(() => !document.querySelector('#routebar').hidden, null, { timeout: 20000 });
  const again = { info: (await sv.textContent('#routeinfo')).trim(), apple: await sv.getAttribute('#routeApple', 'href') };
  check(again.info.startsWith(`Route to ${DEST}:`) && again.apple.includes('saddr=40.758,-73.9855'),
    `a saved route plans again from where it was saved, not from here (${again.apple})`);
  check(await sv.isHidden('#savedRoutes'), 'saved routes step aside while a route shows');
  await sv.click('#routeEnd');
  let confirmText = null;
  sv.once('dialog', d => { confirmText = d.message(); d.accept(); });
  await sv.click('#savedRoutes [data-del]');
  check(confirmText === 'Delete “Home to Flatbush”?' && (await routeNames()).length === 0, `✕ deletes a saved route after asking (${confirmText})`);
  await ready();
  await sv.click('#savedBtn');
  check((await routeNames()).length === 0, 'a deleted route stays deleted');
  await sv.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('nyc-cams') || '{}');
    s.routes = [{ name: 'Gone', from: { lat: 40.758, lng: -73.9855 }, to: 'no-such-id' },
      { name: 'To Times Square', from: { lat: 40.7, lng: -73.95 }, to: 'yt-ZxCeWQ3Lcig' }];
    localStorage.setItem('nyc-cams', JSON.stringify(s));
  });
  await ready();
  await sv.click('#savedBtn');
  check((await routeNames()).join() === 'To Times Square', 'a saved route to a camera that no longer exists is skipped; one to a stream shows');
  await sv.click('#savedBtn');
  check(await sv.isHidden('#savedRoutes'), 'saved routes show only in the Saved list');
  check(sv.errors.length === 0, 'no script errors with saved routes' + (sv.errors.length ? ': ' + sv.errors.join(' / ') : ''));

  // --- a huge route from the routing service ---
  const huge = await newPage({ geolocation: TIMES_SQ, permissions: ['geolocation'] });
  await huge.route('**/router.project-osrm.org/**', r => {
    const n = 200000, a = [-73.9855, 40.758], b = [-73.969278, 40.672796];
    const coordinates = Array.from({ length: n }, (_, i) => [a[0] + (b[0] - a[0]) * i / (n - 1), a[1] + (b[1] - a[1]) * i / (n - 1)]);
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 'Ok', routes: [{ distance: 16000, duration: 1300, geometry: { type: 'LineString', coordinates } }] }) });
  });
  await openCamera(huge, DEST);
  await huge.click('#vroute');
  await huge.waitForFunction(() => !document.querySelector('#routebar').hidden ||
    (document.querySelector('#vmsg').textContent && document.querySelector('#vmsg').textContent !== 'Planning a route…'), null, { timeout: 30000 })
    .catch(() => {});
  const hugeState = await huge.evaluate(() => ({ bar: !document.querySelector('#routebar').hidden, msg: document.querySelector('#vmsg').textContent }));
  check(hugeState.bar || hugeState.msg === 'Couldn’t plan a route right now.', `a 200,000-point route doesn't get stuck (${hugeState.bar ? 'route shown' : `message: "${hugeState.msg}"`})`);

  // --- location denied ---
  const denied = await newPage();
  await openCamera(denied, DEST);
  await denied.click('#vroute');
  await settled(denied);
  check((await denied.textContent('#vmsg')) === 'Location permission was denied.' && await denied.isVisible('#vmsg') && await denied.isHidden('#routebar'),
    'location denied: the viewer says so and no route starts');
  check(denied.errors.length === 0, 'no script errors when location is denied');

  // --- routing service down ---
  const down = await newPage({ geolocation: TIMES_SQ, permissions: ['geolocation'] });
  await down.route('**/router.project-osrm.org/**', r => r.abort());
  await openCamera(down, DEST);
  await down.click('#vroute');
  await settled(down);
  check((await down.textContent('#vmsg')) === 'Couldn’t plan a route right now.' && await down.isHidden('#routebar'),
    `routing service down: the viewer says so and the page stays as it was (message: "${await down.textContent('#vmsg')}")`);

  await browser.close();
});
