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
  const src1 = await page.getAttribute('#vstage img', 'src');
  await page.waitForTimeout(4500);
  check(src1 !== (await page.getAttribute('#vstage img', 'src')), 'viewer keeps swapping in fresh pictures');
  await shot(page, 'desktop-viewer');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  const second = await page.textContent('#vname');
  check(second !== first, `→ key goes to the next camera ("${second}")`);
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
