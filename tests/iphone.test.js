// iPhone checks (Chromium emulating an iPhone 13): layout, home-screen tags, swipe.
const { BASE, devices, launch, check, run, trackErrors, shot } = require('./lib');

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
  check(shotBox.width >= 388, `pictures run edge to edge (${Math.round(shotBox.width)}px of 390)`);
  await shot(p, 'iphone-grid');

  const head = await p.evaluate(() => ({
    icon: document.querySelector('link[rel=apple-touch-icon]')?.href,
    manifest: document.querySelector('link[rel=manifest]')?.href,
    capable: document.querySelector('meta[name=apple-mobile-web-app-capable]')?.content,
    title: document.querySelector('meta[name=apple-mobile-web-app-title]')?.content,
  }));
  check(head.icon && head.manifest && head.capable === 'yes' && head.title === 'NYC Cams', 'home-screen icon, manifest and app-mode tags present');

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

  check(errors.length === 0, 'no script errors' + (errors.length ? ': ' + errors.join(' / ') : ''));
  await browser.close();
});
