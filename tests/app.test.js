// Desktop browser checks: grid, search, filters, viewer, Saved, map, links.
const { BASE, launch, check, run, trackErrors, openSearch, shot } = require('./lib');

const TIMES_SQ = { latitude: 40.7580, longitude: -73.9855 };
const PHILLY = { latitude: 39.9526, longitude: -75.1652 }; // far enough from every camera to keep the status line up

// Where the blue "you" dot (#2e8bff) sits on the map, in px from the middle of the map's box; null if it isn't drawn.
async function dotFromMiddle(page) {
  const png = await page.locator('#map').screenshot();
  return page.evaluate(async b64 => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const cv = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    const x = cv.getContext('2d');
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0, sx = 0, sy = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 0x2e) < 12 && Math.abs(d[i + 1] - 0x8b) < 12 && Math.abs(d[i + 2] - 0xff) < 12) { n++; sx += (i / 4) % cv.width; sy += Math.floor(i / 4 / cv.width); }
    return n ? { dx: sx / n - cv.width / 2, dy: sy / n - cv.height / 2 } : null;
  }, png.toString('base64'));
}
// The dot's place once the map has stopped moving (a fly-to can take a few seconds).
async function settledDot(page) {
  let last = null;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(400);
    const now = await dotFromMiddle(page);
    if (now && last && Math.hypot(now.dx - last.dx, now.dy - last.dy) < 0.5) return now;
    last = now;
  }
  return last;
}
const where = p => p ? `${p.dx.toFixed(1)}, ${p.dy.toFixed(1)} px from the middle` : 'no dot drawn';
const centered = p => p && Math.hypot(p.dx, p.dy) < 4;

run(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, geolocation: TIMES_SQ, permissions: ['geolocation'] });
  const page = await ctx.newPage();
  const errors = [];
  trackErrors(page, errors);
  let imgReqs = 0;
  page.on('request', r => { if (r.url().includes('/image?t=')) imgReqs++; });
  const count = () => page.locator('#grid .tile').count();

  await page.goto(BASE);
  await page.waitForFunction(() => document.querySelectorAll('#grid .tile').length > 0);
  const total = await count();
  check(total > 900, `grid renders all cameras (${total})`);

  const headerH = (await page.locator('header').boundingBox()).height;
  const panelsClosed = !(await page.isVisible('#searchPanel')) && !(await page.isVisible('#setPanel'));
  check(panelsClosed && headerH < 90, `slim bar: panels closed, header ${Math.round(headerH)}px tall`);

  await page.waitForFunction(() => document.querySelectorAll('.shot.ok img').length >= 8, null, { timeout: 30000 });
  check(true, 'camera images display');
  check(imgReqs < 80, `only on-screen cameras fetched at start (${imgReqs} image requests for ${total} cameras)`);

  // instant open and swipe: with every picture download held, only pictures already in hand can show
  check(await page.evaluate(() => !!document.querySelector('link[rel=preconnect][href="https://webcams.nyctmc.org"]')), 'page connects to NYC early (preconnect)');
  const isPicture = u => u.pathname.endsWith('/image');
  const stageState = () => page.evaluate(() => {
    const note = document.querySelector('#vstage .note');
    return {
      pics: document.querySelectorAll('#vstage > img, #vstage > canvas.ph').length,
      loading: !note.hidden && getComputedStyle(note).display !== 'none',
      name: document.querySelector('#vname').textContent,
    };
  });
  await page.route(isPicture, () => {});
  await page.locator('#grid .tile .shot.ok').first().click();
  await page.waitForTimeout(50);
  let st = await stageState();
  check(st.pics === 1 && !st.loading, `opening a camera shows its picture instantly, no download needed (${st.name})`);
  await page.unroute(isPicture);
  await page.waitForTimeout(2000);
  await page.route(isPicture, () => {});
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(50);
  st = await stageState();
  check(st.pics === 1 && !st.loading, `swiping shows the next camera instantly (${st.name})`);
  await page.unroute(isPicture);
  await page.waitForTimeout(1500);
  check((await stageState()).pics === 1, 'the stage holds exactly one picture after live updates');
  await page.keyboard.press('Escape');
  // a camera from the middle of the list: off screen, and not next to anything opened so far
  const farId = await page.evaluate(() => window.NYC_CAMERAS.cameras[Math.floor(window.NYC_CAMERAS.cameras.length / 2)].id);
  await page.evaluate(id => { location.hash = '#cam-' + id; }, farId);
  await page.waitForFunction(() => document.querySelector('#viewer').open);
  check((await stageState()).loading, 'a camera with no picture yet shows Loading…');
  await page.waitForFunction(() => document.querySelector('#vstage > img')?.naturalWidth > 0, null, { timeout: 20000 });
  check(true, '…then its live picture');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  const nb = await page.locator('#grid .tile .name').first().boundingBox();
  const sb = await page.locator('#grid .tile .shot').first().boundingBox();
  check(nb.y >= sb.y + sb.height - 1 && nb.x >= sb.x && nb.x + nb.width <= sb.x + sb.width + 1,
    'camera name sits under the picture');
  await shot(page, 'desktop-grid');

  // search panel
  await openSearch(page);
  check(await page.isVisible('#q') && await page.isVisible('#chips'), 'Search opens the search box and borough filters');
  await page.fill('#q', 'york avenue east 60th');
  await page.waitForTimeout(400);
  const york = await page.locator('#grid .tile .name').allTextContents();
  check(york.some(n => /york av.*60/i.test(n)), `search normalizes words: ${york.slice(0, 2).join(' | ')}`);
  await page.fill('#q', '');
  await page.waitForTimeout(400);

  await page.click('[data-filter="Brooklyn"]');
  const bk = await count();
  const allBk = await page.evaluate(() => [...document.querySelectorAll('#grid .tile .bullet')].every(b => b.textContent === 'BK'));
  check(bk > 150 && bk < 300 && allBk, `Brooklyn filter (${bk} cameras, all BK)`);
  const line = (await page.textContent('#filterline')).replace(/\s+/g, ' ').trim();
  check(await page.isVisible('#filterline') && line.includes(`Brooklyn · ${bk}`), `filter line says what's showing ("${line}")`);
  await page.click('#clear');
  check(!(await page.isVisible('#filterline')) && (await count()) === total, 'Clear brings back every camera');

  // viewer
  const first = await page.locator('#grid .tile .name').first().textContent();
  await page.locator('#grid .tile .shot').first().click();
  await page.waitForFunction(() => document.querySelector('#viewer').open && document.querySelector('#vstage img')?.naturalWidth > 0, null, { timeout: 20000 });
  check(true, `viewer opens with live image for "${first}"`);
  check(/^#cam-/.test(await page.evaluate(() => location.hash)), 'viewer sets a shareable #cam- link');
  let viewerReqs = 0;
  const countViewer = r => { if (r.url().includes('/image?t=')) viewerReqs++; };
  page.on('request', countViewer);
  await page.waitForTimeout(5000);
  page.off('request', countViewer);
  check(viewerReqs >= 4 && viewerReqs <= 7, `viewer checks for a new picture every second (${viewerReqs} checks in 5s)`);
  check(/^Live · checked /.test(await page.textContent('#vstatus')), `status says when it last checked ("${(await page.textContent('#vstatus')).trim()}")`);
  const src1 = await page.getAttribute('#vstage img', 'src');
  await page.waitForTimeout(4500);
  check(src1 !== (await page.getAttribute('#vstage img', 'src')), 'viewer keeps swapping in fresh pictures');
  await shot(page, 'desktop-viewer');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  const second = await page.textContent('#vname');
  check(second !== first, `→ key goes to the next camera ("${second}")`);
  for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150); }
  await page.waitForTimeout(3000);
  const shownId = await page.evaluate(() => decodeURIComponent(location.hash.slice(5)));
  check((await page.getAttribute('#vstage img', 'src')).includes(shownId), 'after quick switching, the picture belongs to the camera named');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(300);
  await page.click('#vstar');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check(!(await page.evaluate(() => document.querySelector('#viewer').open)), 'Esc closes the viewer');
  check((await page.evaluate(() => location.hash)) === '', 'closing clears the link');

  // Saved
  await page.click('#savedBtn');
  const favNames = await page.locator('#grid .tile .name').allTextContents();
  check(favNames.length === 1 && favNames[0] === second, `Saved shows the starred camera (${favNames})`);
  check((await page.textContent('#savedCount')).trim() === '1', 'Saved button shows the count');
  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll('#grid .tile').length > 0);
  check((await count()) === 1 && (await page.getAttribute('#savedBtn', 'aria-pressed')) === 'true', 'opens to Saved when cameras are starred');
  await page.locator('#grid .tile .star').first().click();
  await page.waitForTimeout(200);
  check(await page.isVisible('#empty') && (await page.textContent('#empty')).includes('Tap ★ on any camera to save it'),
    'empty Saved explains how to save a camera');
  await page.click('#savedBtn');
  check((await count()) === total, 'Saved toggles back to every camera');

  // Live grid refresh
  await page.click('#setBtn');
  const note = 'Live uses about 60 MB an hour for each camera on screen. The big viewer uses about 60 MB an hour. Video streams use about 1 GB an hour while open.';
  check((await page.textContent('#datanote')).trim() === note, 'settings show how much data Live uses');
  await page.selectOption('#rate', '1');
  const firstId = await page.locator('#grid .tile').first().getAttribute('data-id');
  let tileReqs = 0;
  const countTile = r => { if (r.url().includes(firstId + '/image?t=')) tileReqs++; };
  page.on('request', countTile);
  await page.waitForTimeout(5000);
  page.off('request', countTile);
  check(tileReqs >= 4, `Live grid refreshes on-screen cameras every second (${tileReqs} in 5s)`);
  await page.selectOption('#rate', '10');
  await page.click('#setBtn');

  // map
  await page.click('#viewBtn');
  await page.waitForFunction(() => window.L && document.querySelector('#map .leaflet-tile-loaded'), null, { timeout: 30000 });
  await page.waitForTimeout(1000);
  check(await page.evaluate(() => document.querySelectorAll('#map canvas').length > 0), 'map loads with camera markers');
  check(!(await page.isVisible('#grid')), 'grid is hidden while the map is shown');
  const mapH = (await page.locator('#map').boundingBox()).height;
  check(mapH > 600, `map fills the screen (${Math.round(mapH)}px tall)`);
  check((await page.textContent('#viewBtn')).trim() === 'Grid', 'view button offers the way back');
  await shot(page, 'desktop-map');

  // The map re-measures itself when the bar above it changes height, so Nearest first lands you
  // in the middle of what's on screen, with the Search panel (and the status line) pushing the map down.
  await openSearch(page);
  await page.click('#near');
  let dot = await settledDot(page);
  check(centered(dot), `Nearest first puts you in the middle of the map under the open Search panel (${where(dot)})`);
  await page.click('#searchBtn');
  dot = await settledDot(page);
  check(centered(dot), `closing Search keeps you in the middle (${where(dot)})`);
  await openSearch(page);
  await page.click('#near'); // back to the usual order
  await page.click('#searchBtn');
  await page.click('#viewBtn');
  // From far away the status line stays up under the panel, pushing the map down further.
  // (A new context: the page asks for a location up to a minute old, so moving this one wouldn't be seen.)
  const far = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, geolocation: PHILLY, permissions: ['geolocation'] })).newPage();
  trackErrors(far, errors);
  await far.goto(BASE);
  await far.click('#viewBtn');
  await far.waitForFunction(() => window.L && document.querySelector('#map .leaflet-tile-loaded'), null, { timeout: 30000 });
  await openSearch(far);
  await far.click('#near');
  await far.waitForFunction(() => /miles from the nearest camera/.test(document.querySelector('#msg').textContent));
  dot = await settledDot(far);
  check(centered(dot), `…and with the status line showing too (${where(dot)})`);
  await far.close();

  // deep link
  const id = await page.evaluate(() => window.NYC_CAMERAS.cameras[5].id);
  await page.goto(BASE + '#cam-' + id);
  await page.waitForFunction(() => document.querySelector('#viewer').open, null, { timeout: 10000 });
  check(true, 'a #cam- link opens straight to that camera');

  check(errors.length === 0, 'no script errors' + (errors.length ? ': ' + errors.join(' / ') : ''));
  await browser.close();
});
