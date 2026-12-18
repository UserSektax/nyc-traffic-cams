// Auto tour: the viewer steps through the list by itself every 10 seconds.
// Time is faked (page.clock) and picture downloads are answered instantly with a test picture.
const { BASE, launch, check, run, trackErrors, openSearch, makeJpeg, fakeYouTube } = require('./lib');

run(async () => {
  const browser = await launch();
  const pic = await makeJpeg(browser, '#36c');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await fakeYouTube(ctx);
  await ctx.route(u => /webcams\.nyctmc\.org\/api\/cameras\/.+\/image/.test(u.href), r => r.fulfill({ contentType: 'image/jpeg', body: pic }));
  // record screen wake lock use
  await ctx.addInitScript(() => {
    window.__wake = []; window.__released = 0;
    Object.defineProperty(navigator, 'wakeLock', { value: { request: type => {
      window.__wake.push(type);
      return Promise.resolve({ release() { window.__released++; return Promise.resolve(); }, addEventListener() {} });
    } } });
  });
  const page = await ctx.newPage();
  const errors = [];
  trackErrors(page, errors);
  await page.clock.install();
  await page.goto(BASE);

  async function until(fn, arg, ms = 10000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await page.evaluate(fn, arg)) return true; await page.waitForTimeout(50); }
    return false;
  }
  async function seconds(k) { for (let i = 0; i < k; i++) { await page.clock.runFor(1000); await page.waitForTimeout(30); } }
  const name = () => page.textContent('#vname');
  const tour = () => page.evaluate(() => { const b = document.querySelector('#vtour'); return b && { pressed: b.getAttribute('aria-pressed'), text: b.textContent.trim() }; });
  const openId = id => page.evaluate(i => { location.hash = '#cam-' + i; }, id);

  await until(() => document.querySelectorAll('#grid .tile').length > 900);
  check(await page.evaluate(() => !!document.querySelector('.vfoot #vroute') && !document.querySelector('.vhead #vroute')),
    'Route sits in the viewer footer, next to Tour');

  await openSearch(page);
  await page.click('[data-filter="Brooklyn"]');
  const bk = await page.$$eval('#grid .tile', ts => ts.slice(0, 6).map(t => ({ id: t.dataset.id, name: t.querySelector('.name').textContent })));
  await openId(bk[0].id);
  await until(() => document.querySelector('#viewer').open);
  await page.click('#vtour');
  let t = await tour();
  check(t.pressed === 'true' && t.text === '■ Stop', `Tour starts and offers ■ Stop (${t.text})`);
  check(await page.evaluate(() => window.__wake.join()) === 'screen', 'touring keeps the screen awake');

  await seconds(10);
  check((await name()) === bk[1].name, `after 10 s the tour moves to the next camera (${await name()})`);
  await seconds(10);
  check((await name()) === bk[2].name, `and 10 s later to the one after (${await name()})`);
  await seconds(5);
  await page.keyboard.press('ArrowRight');
  check((await name()) === bk[3].name, 'an arrow key still steps by hand');
  await seconds(6);
  check((await name()) === bk[3].name, 'stepping by hand gives you a full 10 s on that camera');
  await seconds(5);
  check((await name()) === bk[4].name, `…then the tour carries on (${await name()})`);

  await page.click('#vtour');
  t = await tour();
  check(t.pressed === 'false' && t.text === '▶ Tour' && await page.evaluate(() => window.__released) === 1, '■ Stop ends the tour and lets the screen sleep');
  await seconds(12);
  check((await name()) === bk[4].name, 'a stopped tour stays put');
  await page.click('#vtour');
  // close and reopen in the same instant: Chrome delivers the viewer's close event a moment later
  await page.evaluate(i => { document.querySelector('#viewer').close(); location.hash = '#cam-' + i; }, bk[0].id);
  await until(() => document.querySelector('#viewer').open);
  await page.waitForTimeout(300);
  t = await tour();
  check(t.pressed === 'false' && t.text === '▶ Tour', 'closing the viewer ends the tour');
  const hash = await page.evaluate(() => location.hash);
  const src = () => page.evaluate(() => document.querySelector('#vstage > img')?.src || null);
  const before = await src();
  await seconds(2);
  const after = await src();
  check(hash === '#cam-' + bk[0].id && after && after !== before, `a camera opened right after closing stays live (${hash ? 'link kept' : 'link lost'}, ${after !== before ? 'pictures updating' : 'pictures stopped'})`);
  // Chrome may also deliver the close event before the link change: send it first on purpose.
  await page.evaluate(i => { const d = document.querySelector('#viewer'); d.close(); location.hash = '#cam-' + i; d.dispatchEvent(new Event('close')); }, bk[1].id);
  const reopened = await until(() => document.querySelector('#viewer').open);
  check(reopened && (await page.evaluate(() => location.hash)) === '#cam-' + bk[1].id && (await name()) === bk[1].name,
    `a link opened while the viewer closes still opens its camera, whichever comes first (${reopened ? 'opened' : 'did not open'})`);
  await page.keyboard.press('Escape');
  await until(() => location.hash === '');

  // a one-camera list
  await page.click('[data-filter="all"]');
  await page.locator(`.tile[data-id="${bk[0].id}"] .star`).click();
  await page.click('#savedBtn');
  check((await page.locator('#grid .tile').count()) === 1, 'Saved holds one camera');
  await openId(bk[0].id);
  await until(() => document.querySelector('#viewer').open);
  await page.click('#vtour');
  await seconds(25);
  check((await name()) === bk[0].name, 'touring a one-camera list stays on it');

  // unstar everything mid-tour
  await page.keyboard.press('Escape');
  await page.click('#savedBtn');
  await page.locator(`.tile[data-id="${bk[1].id}"] .star`).click();
  await page.click('#savedBtn');
  await openId(bk[0].id);
  await until(() => document.querySelector('#viewer').open);
  await page.click('#vtour');
  await page.click('#vstar');
  await seconds(10);
  await page.click('#vstar');
  await seconds(20);
  check(errors.length === 0, 'unstarring the whole Saved list mid-tour causes no errors' + (errors.length ? ': ' + errors.join(' / ') : ''));
  await browser.close();
});
