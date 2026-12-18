// Route to a camera: drive from your location, cameras on the way, Apple Maps handoff.
// Uses the real OSRM routing service, so it needs internet.
const { BASE, launch, check, run, trackErrors, openSearch, shot, camId } = require('./lib');

const DEST = 'Flatbush Ave @ Eastern Pkwy';
const TIMES_SQ = { latitude: 40.7580, longitude: -73.9855 };

run(async () => {
  const browser = await launch();
  async function newPage(opts = {}) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...opts });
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
  await page.click('#routeEnd');
  check(await page.isHidden('#routebar') && (await page.locator('#grid .tile').count()) === before,
    `End route brings back the Brooklyn list (${before} cameras)`);
  check(page.errors.length === 0, 'no script errors' + (page.errors.length ? ': ' + page.errors.join(' / ') : ''));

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
