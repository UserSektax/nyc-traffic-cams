// Replay: the viewer keeps the open camera's pictures from the last minute and lets you scrub back.
// Time is faked (page.clock) and picture downloads are answered instantly with test pictures.
const { BASE, launch, check, run, trackErrors, makeJpeg, fakeYouTube } = require('./lib');

run(async () => {
  const browser = await launch();
  const pics = [await makeJpeg(browser, '#c33'), await makeJpeg(browser, '#3c3')];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await fakeYouTube(ctx);
  let n = 0, picReqs = 0;
  await ctx.route(u => /webcams\.nyctmc\.org\/api\/cameras\/.+\/image/.test(u.href),
    r => { picReqs++; r.fulfill({ contentType: 'image/jpeg', body: pics[n++ % 2] }); });
  const page = await ctx.newPage();
  const errors = [];
  trackErrors(page, errors);
  await page.clock.install();
  await page.goto(BASE);

  // poll from here in real time: the page's own timers are fake
  async function until(fn, arg, ms = 10000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await page.evaluate(fn, arg)) return true; await page.waitForTimeout(50); }
    return false;
  }
  async function seconds(k) { for (let i = 0; i < k; i++) { await page.clock.runFor(1000); await page.waitForTimeout(40); } }
  const ui = () => page.evaluate(() => {
    const shown = s => { const e = document.querySelector(s); return !!e && !e.hidden && !!e.offsetParent; };
    const r = document.querySelector('#vscrub');
    return { bar: shown('#vreplay'), rp: shown('#vrp'), max: r ? +r.max : -1, value: r ? +r.value : -1,
      status: document.querySelector('#vstatus').textContent.trim(), name: document.querySelector('#vname').textContent };
  });
  const scrubTo = v => page.evaluate(x => { const r = document.querySelector('#vscrub'); r.value = x; r.dispatchEvent(new Event('input', { bubbles: true })); }, v);

  await until(() => document.querySelectorAll('#grid .tile').length > 900);
  const first = await page.evaluate(() => window.NYC_CAMERAS.cameras[0].id);
  await page.evaluate(id => { location.hash = '#cam-' + id; }, first);
  await until(() => document.querySelector('#vstage > img')?.naturalWidth > 0);
  check(!(await ui()).bar, 'with one picture there is nothing to replay yet');

  await seconds(5);
  let u = await ui();
  check(u.bar && u.max >= 3, `after a few seconds the Replay slider appears (${u.max + 1} pictures)`);
  check(await page.evaluate(() => document.querySelector('#vreplay label')?.textContent.trim() === 'Replay' &&
    document.querySelector('#vlive')?.textContent.trim() === 'Live'), 'slider is labelled Replay, with a Live button');

  await scrubTo(0);
  u = await ui();
  check(u.rp && /^Replay · \d+ s ago$/.test(u.status), `scrubbing back shows an earlier picture ("${u.status}")`);
  picReqs = 0;
  await seconds(3);
  u = await ui();
  check(u.rp && /^Replay · \d+ s ago$/.test(u.status) && picReqs >= 2, `replay holds while live checks continue underneath (${picReqs} checks)`);

  await page.click('#vlive');
  u = await ui();
  check(!u.rp && /^Live · checked /.test(u.status) && u.value === u.max, `Live goes back to the live picture ("${u.status}")`);

  await seconds(90);
  u = await ui();
  check(u.max <= 60, `keeps only the last minute (${u.max + 1} pictures after 98 s)`);
  await scrubTo(0);
  const ago = +((await ui()).status.match(/(\d+) s ago/) || [])[1];
  check(ago <= 60, `the oldest picture is at most a minute old (${ago} s)`);

  await page.keyboard.press('ArrowRight');
  await until(() => document.querySelector('#vstage > img')?.naturalWidth > 0);
  u = await ui();
  check(!u.bar && !u.rp, `changing camera starts a fresh replay (${u.name})`);
  await seconds(3);
  await page.keyboard.press('Escape');
  await page.evaluate(id => { location.hash = '#cam-' + id; }, first);
  await until(() => document.querySelector('#viewer').open);
  check(!(await ui()).bar, 'reopening a camera starts a fresh replay');
  await page.keyboard.press('Escape');

  await page.evaluate(() => { location.hash = '#cam-yt-ZxCeWQ3Lcig'; });
  await until(() => window.__yt?.videoId === 'ZxCeWQ3Lcig');
  await seconds(5);
  check(!(await ui()).bar, 'streams have no Replay slider (YouTube has its own player)');
  check(errors.length === 0, 'no script errors' + (errors.length ? ': ' + errors.join(' / ') : ''));
  await browser.close();
});
