// Broken cameras (down.js): tagged DOWN, listed last, explained in the viewer, skipped by the tour,
// and ignored when the list is old. down.js is replaced with a test list; NYC DOT pictures are stubbed gray.
//   node tests/down.test.js file://$PWD/index.html
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { BASE, launch, check, run, trackErrors, openSearch, makeJpeg } = require('./lib');

const cams = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'cameras.js'), 'utf8') + ';window.NYC_CAMERAS', { window: {} }).cameras;
const Q = 'canal st';
const CANAL = cams.filter(c => /canal st/i.test(c.name)).map(c => c.id);
let D1 = '';                                                           // down: the first camera the search lists
const D2 = cams.find(c => !/canal/i.test(c.name)).id;                  // down, elsewhere

run(async () => {
  check(CANAL.length >= 3, `at least 3 Canal St cameras to test with (${CANAL.length})`);
  const browser = await launch();
  const gray = await makeJpeg(browser, 'rgb(128,128,128)');
  const errors = [];

  async function open(checkedHoursAgo) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(([d1, d2, h]) => {
      let v;
      Object.defineProperty(window, 'NYC_DOWN', { configurable: true, get: () => v,
        set: () => { v = { checked: new Date(Date.now() - h * 3600e3).toISOString().replace(/\.\d+Z$/, 'Z'), down: { [d1]: 'frozen', [d2]: 'no picture', 'not-a-camera': 'garbled' } }; } });
    }, [D1, D2, checkedHoursAgo]);
    await ctx.route('**/webcams.nyctmc.org/api/cameras/**', r => r.fulfill({ contentType: 'image/jpeg', body: gray }));
    const page = await ctx.newPage();
    trackErrors(page, errors);
    await page.goto(BASE);
    await page.waitForSelector('.tile');
    return { ctx, page };
  }
  const order = page => page.$$eval('.tile', ts => ts.map(t => t.dataset.id));
  const hashId = page => page.evaluate(() => location.hash.replace('#cam-', ''));

  // ---- an old list is ignored: a stopped job must not hide cameras forever (and gives the usual order) ----
  let base;
  {
    const { ctx, page } = await open(40);
    await openSearch(page);
    await page.fill('#q', Q);
    await page.waitForFunction(n => document.querySelectorAll('.tile').length === n, CANAL.length);
    base = await order(page);
    check(!(await page.$('.tile.down')), 'a list checked over 36 hours ago is ignored');
    check(!/broken/.test(await page.textContent('#source')), 'and the footer says nothing about broken cameras');
    await ctx.close();
  }
  D1 = base[0];
  const W1 = base[1];

  // ---- a fresh list ----
  const { ctx, page } = await open(2);
  await openSearch(page);
  await page.fill('#q', Q);
  await page.waitForFunction(n => document.querySelectorAll('.tile').length === n, base.length);
  await page.waitForTimeout(300);
  const ids = await order(page);
  check(JSON.stringify(ids) === JSON.stringify([...base.slice(1), D1]), 'a down camera is listed after the working ones');
  check(await page.$eval(`.tile[data-id="${D1}"]`, t => t.classList.contains('down') && t.querySelector('.tag')?.textContent === 'DOWN'),
    'its tile is tagged DOWN');
  check(await page.$eval(`.tile[data-id="${W1}"]`, t => !t.classList.contains('down') && !t.querySelector('.tag')), 'working tiles are not');
  check(/2 cameras look broken \(checked /.test(await page.textContent('#source')), 'the footer counts the broken cameras on the list (unknown ids ignored)');

  await page.evaluate(id => { location.hash = '#cam-' + id; }, D1);
  await page.waitForFunction(() => document.querySelector('#viewer').open);
  check(await page.isVisible('#vdown') && /hasn’t changed/.test(await page.textContent('#vdown')), 'the viewer says why it looks broken');
  await page.keyboard.press('ArrowRight'); // by hand you can still step onto it and past it
  await page.waitForFunction(id => location.hash === '#cam-' + id, W1);
  check(!(await page.isVisible('#vdown')), 'a working camera has no broken line');

  // The tour steps from the last working camera straight back to the first, past the down one.
  const last = ids[ids.length - 2];
  await page.evaluate(id => { location.hash = '#cam-' + id; }, last);
  await page.waitForFunction(id => location.hash === '#cam-' + id, last);
  await page.click('#vtour');
  await page.waitForFunction(id => location.hash !== '#cam-' + id, last, { timeout: 15000 });
  check(await hashId(page) === W1, `the tour skips the down camera (went to ${(await hashId(page)).slice(0, 8)})`);
  await page.click('#vtour');
  await ctx.close();

  check(!errors.length, 'no script errors ' + errors.join(' | '));
  await browser.close();
});
