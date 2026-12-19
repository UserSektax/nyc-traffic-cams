// Broken cameras (down.js) on the map: a hollow dashed pin under the working ones, a "Down: why" line in its
// tooltip, no view cone or light reading, and a remembered Hide down switch. down.js is replaced with a test
// list; NYC DOT pictures are stubbed gray.
//   node tests/map-down.test.js file://$PWD/index.html
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { BASE, launch, check, run, trackErrors, makeJpeg } = require('./lib');

const cams = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'cameras.js'), 'utf8') + ';window.NYC_CAMERAS', { window: {} }).cameras;
const dirs = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'directions.js'), 'utf8') + ';window.NYC_DIRECTIONS', { window: {} });
const still = cams.filter(c => c.kind !== 'stream');
const D1 = still.find(c => dirs.facing[c.id] !== undefined).id; // down, and has a view cone
const D2 = still.find(c => c.id !== D1).id;                       // down

run(async () => {
  const browser = await launch();
  const gray = await makeJpeg(browser, 'rgb(128,128,128)');
  const errors = [];

  async function open(down, ctx) {
    ctx ||= await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(d => {
      let v;
      Object.defineProperty(window, 'NYC_DOWN', { configurable: true, get: () => v,
        set: () => { v = { checked: new Date(Date.now() - 2 * 3600e3).toISOString(), down: d }; } });
      // The app keeps its map to itself; catch it as Leaflet makes it (window.__map) to read the pins.
      let l;
      Object.defineProperty(window, 'L', { configurable: true, get: () => l,
        set: x => { l = x; x.Map.addInitHook(function () { window.__map = this; }); } });
    }, down);
    await ctx.route('**/webcams.nyctmc.org/api/cameras/**', r => r.fulfill({ contentType: 'image/jpeg', body: gray }));
    const page = await ctx.newPage();
    trackErrors(page, errors);
    await page.goto(BASE);
    await page.waitForSelector('.tile');
    await page.click('#viewBtn');
    await page.waitForFunction(() => window.__map && document.querySelector('#map .leaflet-overlay-pane canvas'));
    return { ctx, page };
  }
  // Every pin on the map: which camera (by position), how it's drawn, and its tooltip.
  const pinList = page => page.evaluate(() => {
    const at = new Map(window.NYC_CAMERAS.cameras.map(c => [c.lat + ',' + c.lng, c.id]));
    const out = [];
    window.__map.eachLayer(m => {
      if (!(m instanceof L.CircleMarker) || !m.getTooltip() || m.getTooltip().getContent() === 'You') return;
      const { lat, lng } = m.getLatLng();
      out.push({ id: at.get(lat + ',' + lng), dash: m.options.dashArray || null, fill: m.options.fillColor, tip: m.getTooltip().getContent(), z: L.stamp(m) });
    });
    return out.sort((a, b) => a.z - b.z); // in the order they were drawn
  });

  // ---- with nothing down, there's no switch and no dashed pins ----
  {
    const { ctx, page } = await open({});
    check(!(await page.$('#lyDown')), 'no Hide down switch when no camera looks broken');
    check((await pinList(page)).every(p => !p.dash), 'and no pin is drawn as broken');
    await ctx.close();
  }

  // ---- two cameras down ----
  const { ctx, page } = await open({ [D1]: 'frozen', [D2]: 'garbled' });
  check(await page.getAttribute('#lyDown', 'aria-pressed') === 'false', 'the map has a Hide down switch, off at first');
  let pins = await pinList(page);
  const total = pins.length;
  const d1 = pins.find(p => p.id === D1), d2 = pins.find(p => p.id === D2), ok = pins.find(p => p.id !== D1 && p.id !== D2);
  check(d1 && d2 && d1.dash && d2.dash && !ok.dash, 'a down camera has a dashed pin, a working one does not');
  check(d1.fill !== ok.fill, `and a different fill (${d1.fill} vs ${ok.fill})`);
  check(pins.findIndex(p => p.dash) === 0 && pins.filter(p => p.dash).length === 2 && pins.slice(0, 2).every(p => p.dash),
    'down pins are drawn first, under the working ones');
  check(/Down: its picture hasn’t changed \(checked /.test(d1.tip) && /Down: its picture is garbled/.test(d2.tip),
    `the tooltip says why it looks broken (${d1.tip.replace(/<[^>]+>/g, ' ')})`);
  check(!/Down/.test(ok.tip), 'a working camera’s tooltip does not');

  // A down camera can still be opened from its pin.
  await page.evaluate(([lat, lng]) => { window.__map.eachLayer(m => {
    if (m instanceof L.CircleMarker && m.getTooltip() && m.getLatLng().lat === lat && m.getLatLng().lng === lng) m.fire('click');
  }); }, [cams.find(c => c.id === D1).lat, cams.find(c => c.id === D1).lng]);
  await page.waitForFunction(() => document.querySelector('#viewer').open);
  check(await page.isVisible('#vdown'), 'clicking a down pin opens it in the viewer, with its broken line');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#viewer').open);

  // ---- hide them ----
  await page.click('#lyDown');
  pins = await pinList(page);
  check(await page.getAttribute('#lyDown', 'aria-pressed') === 'true', 'Hide down switches on');
  check(pins.length === total - 2 && !pins.some(p => p.id === D1 || p.id === D2 || p.dash), `and the down pins leave the map (${total} → ${pins.length})`);

  // its view cone goes too
  const c1 = cams.find(c => c.id === D1);
  await page.evaluate(([lat, lng]) => { window.__map.setView([lat, lng], 17, { animate: false }); }, [c1.lat, c1.lng]);
  await page.waitForTimeout(300);
  check(!(await page.$(`[data-cam="${D1}"]`)), 'and so does a hidden camera’s view cone');
  await page.click('#lyDown');
  await page.waitForTimeout(300);
  check(!!(await page.$(`[data-cam="${D1}"]`)), 'the cone comes back with the pin when shown again');
  await page.click('#lyDown');

  // ---- remembered after a reload ----
  await page.reload();
  await page.waitForFunction(() => window.__map && document.querySelector('#map .leaflet-overlay-pane canvas'));
  check(await page.getAttribute('#lyDown', 'aria-pressed') === 'true' && !(await pinList(page)).some(p => p.dash),
    'Hide down is remembered after a reload');
  await ctx.close();

  check(!errors.length, 'no script errors ' + errors.join(' | '));
  await browser.close();
});
