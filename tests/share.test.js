// Share: a camera, the Saved list, and opening shared links.
// The clipboard and the share sheet are recorded instead of used (window.__copied, window.__shared).
const { BASE, launch, check, run, trackErrors, openSearch, fakeYouTube } = require('./lib');

run(async () => {
  const browser = await launch();
  const pages = [];
  async function newPage(url = BASE, { webShare = false } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    await fakeYouTube(ctx);
    await ctx.addInitScript(ws => {
      window.__copied = []; window.__shared = [];
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__copied.push(t); return Promise.resolve(); } } });
      Object.defineProperty(navigator, 'share', { value: ws ? d => { window.__shared.push(d); return Promise.resolve(); } : undefined });
    }, webShare);
    const page = await ctx.newPage();
    page.errors = [];
    trackErrors(page, page.errors);
    pages.push(page);
    await page.goto(url);
    await page.waitForFunction(() => document.querySelectorAll('#grid .tile').length > 0);
    return page;
  }
  const open = (page, id) => page.evaluate(i => { location.hash = '#cam-' + i; }, id);
  const copied = page => page.evaluate(() => window.__copied[window.__copied.length - 1]);
  const tileIds = page => page.$$eval('#grid .tile', ts => ts.map(t => t.dataset.id));
  const base = BASE.split('#')[0];

  // --- one camera ---
  const a = await newPage();
  const [c1, c2] = await a.evaluate(() => window.NYC_CAMERAS.cameras.slice(0, 2).map(c => c.id));
  await open(a, c1);
  await a.waitForFunction(() => document.querySelector('#viewer').open);
  await a.click('#vshare');
  await a.waitForTimeout(100);
  check((await copied(a)) === `${base}#cam-${c1}` && (await a.textContent('#vmsg')) === 'Link copied.', `Share copies the camera's link (${await copied(a)})`);

  const b = await newPage(BASE, { webShare: true });
  await open(b, c1);
  await b.waitForFunction(() => document.querySelector('#viewer').open);
  await b.click('#vshare');
  const sh = await b.evaluate(() => ({ shared: window.__shared[0], copied: window.__copied.length }));
  check(sh.shared && sh.shared.url === `${base}#cam-${c1}` && sh.copied === 0, 'on a phone, Share opens the share sheet');

  // --- the Saved list ---
  await a.keyboard.press('Escape');
  await a.locator(`.tile[data-id="${c1}"] .star`).click();
  await a.locator(`.tile[data-id="${c2}"] .star`).click();
  await open(a, 'yt-ZxCeWQ3Lcig');
  await a.waitForFunction(() => document.querySelector('#viewer').open);
  await a.click('#vstar');
  await a.keyboard.press('Escape');
  await a.click('#savedBtn');
  const savedIds = await tileIds(a);
  check(savedIds.length === 3 && await a.isVisible('#shareSaved'), 'the Saved list offers Share list');
  await a.click('#shareSaved');
  await a.waitForTimeout(100);
  const listUrl = `${base}#saved=${savedIds.map(encodeURIComponent).join(',')}`;
  check((await copied(a)) === listUrl, `Share list copies a link to the list (${await copied(a)})`);

  // --- opening a shared list ---
  const c = await newPage(listUrl);
  check(await c.isVisible('#sharedbar') && (await c.textContent('#sharedtext')).trim() === 'Shared list · 3 cameras' &&
    (await tileIds(c)).join() === savedIds.join(), 'a shared list opens showing just those cameras');
  await c.click('#sharedAdd');
  check((await c.textContent('#savedCount')).trim() === '3' && (await c.getAttribute('#savedBtn', 'aria-pressed')) === 'true' &&
    await c.isHidden('#sharedbar') && (await c.evaluate(() => location.hash)) === '', 'Add to my Saved stars them and shows Saved');

  const d = await newPage(listUrl);
  await d.click('#sharedClose');
  check((await d.locator('#grid .tile').count()) > 900 && (await d.textContent('#savedCount')).trim() === '0' && await d.isHidden('#sharedbar'),
    'Close leaves your own lists as they were');

  const e = await newPage(listUrl);
  await openSearch(e);
  await e.click('[data-filter="Brooklyn"]');
  const bk = await e.evaluate(() => window.NYC_CAMERAS.cameras.filter(c => c.area === 'Brooklyn').length);
  check(await e.isHidden('#sharedbar') && (await e.locator('#grid .tile').count()) === bk, 'choosing a borough ends the shared list');

  // --- links that don't work ---
  const f = await newPage(`${base}#saved=no-such-id`);
  check((await f.textContent('#msg')) === 'None of the shared cameras are available anymore.' && (await f.locator('#grid .tile').count()) > 900,
    'a shared list of cameras that are gone says so and shows everything');
  const g = await newPage(`${base}#saved=`);
  check((await g.locator('#grid .tile').count()) > 900 && await g.isHidden('#sharedbar'), 'an empty shared list is ignored');
  const h = await newPage(`${base}#route=abc,def,x`);
  check((await h.textContent('#msg')) === 'That route link doesn’t work.' && await h.isHidden('#routebar') && (await h.locator('#grid .tile').count()) > 900,
    'a broken route link says so');
  const i = await newPage(`${base}#saved=%E0%A4%A`);
  check((await i.locator('#grid .tile').count()) > 900, 'a garbled link is ignored');

  const errs = pages.flatMap(p => p.errors);
  check(errs.length === 0, 'no script errors' + (errs.length ? ': ' + errs.join(' / ') : ''));
  await browser.close();
});
