// The viewer's "Drive there in Waze" link: opens Waze with directions to the open camera.
//   node tests/waze.test.js file://$PWD/index.html
const { BASE, launch, check, run, trackErrors, makeJpeg } = require('./lib');

run(async () => {
  const browser = await launch();
  const gray = await makeJpeg(browser, 'rgb(128,128,128)');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/webcams.nyctmc.org/api/cameras/**', r => r.fulfill({ contentType: 'image/jpeg', body: gray }));
  const page = await ctx.newPage();
  const errors = [];
  trackErrors(page, errors);
  await page.goto(BASE);
  await page.waitForSelector('.tile');
  const [a, b] = await page.$$eval('.tile', ts => ts.slice(0, 2).map(t => t.dataset.id));
  const at = id => page.evaluate(i => { const c = window.NYC_CAMERAS.cameras.find(x => x.id === i); return `https://waze.com/ul?ll=${c.lat},${c.lng}&navigate=yes`; }, id);

  await page.evaluate(id => { location.hash = '#cam-' + id; }, a);
  await page.waitForFunction(() => document.querySelector('#viewer').open);
  const link = await page.$eval('#vwaze', e => ({ href: e.href, target: e.target, rel: e.rel, text: e.textContent, shown: !!e.getClientRects().length }));
  check(link.href === await at(a), `the Waze link goes to the camera (${link.href})`);
  check(link.shown && /Waze/.test(link.text) && link.target === '_blank' && /noopener/.test(link.rel), 'it is shown, says Waze, and opens Waze in a new tab or the app');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(id => location.hash === '#cam-' + id, b);
  check(await page.$eval('#vwaze', e => e.href) === await at(b), 'it follows the viewer to the next camera');
  check(!errors.length, 'no script errors ' + errors.join(' | '));
  await browser.close();
});
