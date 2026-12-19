// iPhone checks (Chromium emulating an iPhone 13): layout, home-screen tags, swipe.
const { BASE, devices, launch, check, run, trackErrors, shot, fakeYouTube } = require('./lib');

run(async () => {
  const browser = await launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  // iPhone Safari offers no element full screen
  await ctx.addInitScript(() => {
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });
    Object.defineProperty(Document.prototype, 'webkitFullscreenEnabled', { get: () => false });
  });
  const p = await ctx.newPage();
  const errors = [];
  trackErrors(p, errors);
  await p.goto(BASE);
  await p.waitForFunction(() => document.querySelectorAll('.shot.ok img').length >= 2, null, { timeout: 30000 });

  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check(overflow <= 0, `no sideways scroll (overflow ${overflow}px)`);
  const shotBox = await p.locator('#grid .tile .shot').first().boundingBox();
  check(shotBox.y <= 110, `first picture starts near the top (${Math.round(shotBox.y)}px down)`);
  check(shotBox.width >= 370, `pictures fill the width inside a thin frame (${Math.round(shotBox.width)}px of 390)`);
  await shot(p, 'iphone-grid');

  const head = await p.evaluate(() => ({
    icon: document.querySelector('link[rel=apple-touch-icon]')?.href,
    manifest: document.querySelector('link[rel=manifest]')?.href,
    capable: document.querySelector('meta[name=apple-mobile-web-app-capable]')?.content,
    title: document.querySelector('meta[name=apple-mobile-web-app-title]')?.content,
    tab: document.title,
  }));
  check(head.icon && head.manifest && head.capable === 'yes', 'home-screen icon, manifest and app-mode tags present');
  check(head.title === '5HECK MAPS' && head.tab === '5HECK MAPS', `the home-screen and tab name is 5HECK MAPS (${head.title} / ${head.tab})`);

  await p.click('#searchBtn');
  await shot(p, 'iphone-search');
  check(await p.isVisible('#q'), 'Search panel opens on the phone');
  await p.click('#searchBtn');
  await p.click('#setBtn');
  check(await p.isVisible('#rate') && await p.isVisible('#size'), 'settings panel holds refresh and size');
  await shot(p, 'iphone-settings');
  await p.click('#setBtn');

  await p.locator('#grid .tile .shot').first().tap();
  await p.waitForFunction(() => document.querySelector('#viewer').open && document.querySelector('#vstage img'), null, { timeout: 20000 });
  check(!(await p.isVisible('#vfull')), 'full-screen button hidden where the browser can’t do it');
  const first = await p.textContent('#vname');
  const swipe = (from, to) => p.evaluate(([x0, x1]) => {
    const el = document.querySelector('#vstage'), r = el.getBoundingClientRect(), y = r.top + r.height / 2;
    const mk = x => new Touch({ identifier: 1, target: el, clientX: r.left + x, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { changedTouches: [mk(x0)], touches: [mk(x0)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchend', { changedTouches: [mk(x1)], touches: [], bubbles: true }));
  }, [from, to]);
  await swipe(300, 80);
  const second = await p.textContent('#vname');
  check(second !== first, `swipe left goes to the next camera (${first} → ${second})`);
  await swipe(80, 300);
  check(await p.textContent('#vname') === first, 'swipe right goes back');
  await swipe(150, 170);
  check(await p.textContent('#vname') === first, 'a small drag doesn’t switch cameras');
  await p.waitForTimeout(2500);
  await shot(p, 'iphone-viewer');
  check(!(await p.isVisible('#vland')), 'upright phone: the usual viewer, no sideways overlay');
  const statusH = (await p.locator('#vstatus').boundingBox()).height;
  check(statusH <= 30, `the viewer's status reads on one line (${Math.round(statusH)}px tall)`);

  check(errors.length === 0, 'no script errors' + (errors.length ? ': ' + errors.join(' / ') : ''));

  // --- phone turned sideways ---
  const lctx = await browser.newContext({ ...devices['iPhone 13 landscape'] });
  await lctx.addInitScript(() => {
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });
    Object.defineProperty(Document.prototype, 'webkitFullscreenEnabled', { get: () => false });
  });
  await fakeYouTube(lctx);
  const l = await lctx.newPage();
  const lerrors = [];
  trackErrors(l, lerrors);
  const H = devices['iPhone 13 landscape'].viewport.height;
  await l.goto(BASE);
  await l.waitForFunction(() => document.querySelectorAll('#grid .tile').length > 900);
  await l.evaluate(() => { location.hash = '#cam-' + window.NYC_CAMERAS.cameras[0].id; });
  await l.waitForFunction(() => document.querySelector('#vstage > img')?.naturalWidth > 0, null, { timeout: 20000 });
  const hidden = [];
  for (const sel of ['.vhead', '.vfoot', '#vreplay']) if (await l.isVisible(sel)) hidden.push(sel);
  const stageBox = await l.locator('#vstage').boundingBox();
  check(!hidden.length && stageBox.height >= H - 2, `sideways: the picture fills the screen (${Math.round(stageBox.height)}px of ${H}; still showing: ${hidden.join(' ') || 'nothing else'})`);
  check(await l.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, 'sideways: no sideways scroll');
  const lname = await l.textContent('#vlname');
  const closeBox = await l.locator('#vlclose').boundingBox();
  check(await l.isVisible('#vlname') && lname === await l.textContent('#vname') && closeBox.width >= 44 && closeBox.height >= 44,
    `sideways: the name sits on the picture, with a ✕ (${lname})`);
  await shot(l, 'iphone-landscape');
  await l.evaluate(() => {
    const el = document.querySelector('#vstage'), r = el.getBoundingClientRect(), y = r.top + r.height / 2;
    const mk = x => new Touch({ identifier: 1, target: el, clientX: r.left + x, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { changedTouches: [mk(400)], touches: [mk(400)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchend', { changedTouches: [mk(150)], touches: [], bubbles: true }));
  });
  check((await l.textContent('#vlname')) !== lname, `sideways: swiping changes camera (${await l.textContent('#vlname')})`);
  await l.click('#vlclose');
  check(!(await l.evaluate(() => document.querySelector('#viewer').open)), 'sideways: ✕ closes the viewer');

  await l.evaluate(() => { location.hash = '#cam-yt-ZxCeWQ3Lcig'; });
  await l.waitForFunction(() => window.__yt?.videoId === 'ZxCeWQ3Lcig' && document.querySelector('#fakeyt'));
  const bar = await l.locator('.vhead').boundingBox(), vid = await l.locator('#fakeyt').boundingBox();
  check(await l.isVisible('.vhead') && !(await l.isVisible('#vland')) && vid.y >= bar.y + bar.height - 1 && vid.y + vid.height <= H + 1 && vid.height >= H - 80,
    `sideways stream: a slim bar above the video, nothing on it (video ${Math.round(vid.height)}px tall)`);
  await shot(l, 'iphone-landscape-stream');
  await l.evaluate(() => {
    const el = document.querySelector('.vhead'), r = el.getBoundingClientRect(), y = r.top + r.height / 2;
    const mk = x => new Touch({ identifier: 1, target: el, clientX: r.left + x, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { changedTouches: [mk(400)], touches: [mk(400)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchend', { changedTouches: [mk(150)], touches: [], bubbles: true }));
  });
  await l.waitForTimeout(300);
  const after = await l.textContent('#vname');
  check(after !== 'Times Square North 4K', `sideways stream: swiping the bar moves on (${after})`);
  check(lerrors.length === 0, 'no script errors sideways' + (lerrors.length ? ': ' + lerrors.join(' / ') : ''));
  await browser.close();
});
