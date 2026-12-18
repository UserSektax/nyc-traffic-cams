// Desktop browser checks: grid, search, filters, viewer, Saved, map, links.
const { BASE, launch, check, run, trackErrors, openSearch, shot } = require('./lib');

run(async () => {
  const browser = await launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 } })).newPage();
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
  check(nb.y >= sb.y && nb.y + nb.height <= sb.y + sb.height + 1 && nb.x >= sb.x && nb.x + nb.width <= sb.x + sb.width + 1,
    'camera name sits on the picture');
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
  await page.click('#viewBtn');

  // deep link
  const id = await page.evaluate(() => window.NYC_CAMERAS.cameras[5].id);
  await page.goto(BASE + '#cam-' + id);
  await page.waitForFunction(() => document.querySelector('#viewer').open, null, { timeout: 10000 });
  check(true, 'a #cam- link opens straight to that camera');

  check(errors.length === 0, 'no script errors' + (errors.length ? ': ' + errors.join(' / ') : ''));
  await browser.close();
});
