// View cones: which way each camera faces, drawn on the map at street level.
//   node tests/cones.test.js file://$PWD/index.html
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { BASE, launch, check, run, trackErrors, openSearch } = require('./lib');

const load = file => { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), { window: w }); return w; };
const { NYC_CAMERAS } = load('cameras.js');
const { NYC_DIRECTIONS } = load('directions.js');

run(async () => {
  const facing = NYC_DIRECTIONS.facing;
  const ids = new Set(NYC_CAMERAS.cameras.map(c => c.id));
  const entries = Object.entries(facing);
  check(entries.length > 500, `directions for most cameras (${entries.length})`);
  check(entries.every(([id, b]) => ids.has(id) && Number.isInteger(b) && b >= 0 && b < 360), 'every direction names a known camera and a whole-degree bearing');
  const guessed = NYC_DIRECTIONS.guessed || [];
  check(guessed.length > 0 && guessed.every(id => facing[id] !== undefined), `cameras on one-way streets have guessed directions, marked as such (${guessed.length})`);

  // Zoom to a camera with a known direction: the location button flies the map there at street level.
  const cam = NYC_CAMERAS.cameras.find(c => c.name === 'Lexington Ave @ 53 St');
  const want = facing[cam.id];
  check(want !== undefined, `test camera has a direction (${cam.name}: ${want}°)`);

  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, geolocation: { latitude: cam.lat, longitude: cam.lng }, permissions: ['geolocation'] });
  const page = await ctx.newPage();
  const errors = [];
  trackErrors(page, errors);
  await page.goto(BASE);
  await page.click('#viewBtn');
  await page.waitForFunction(() => window.L && document.querySelector('#map .leaflet-tile-loaded'), null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const cones = () => page.locator('#map path.cone').count();
  check(await cones() === 0, 'no cones on the zoomed-out city map');

  await openSearch(page);
  await page.click('#near');
  await page.waitForFunction(() => document.querySelectorAll('#map path.cone').length > 0, null, { timeout: 15000 });
  await page.waitForTimeout(2500); // let the fly-to settle
  check(await cones() > 0, `cones appear at street level (${await cones()})`);

  // The test camera's cone starts at the camera (under the blue "you" dot, placed at the same spot) and opens its way.
  const png = await page.locator('#map').screenshot();
  const cone = await page.evaluate(async ([b64, id]) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const cv = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    const x = cv.getContext('2d');
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0, sx = 0, sy = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 0x2e) < 12 && Math.abs(d[i + 1] - 0x8b) < 12 && Math.abs(d[i + 2] - 0xff) < 12) { n++; sx += (i / 4) % cv.width; sy += Math.floor(i / 4 / cv.width); }
    const m = document.querySelector('#map').getBoundingClientRect();
    const me = { x: m.left + sx / n, y: m.top + sy / n };
    const p = document.querySelector(`#map path.cone[data-cam="${id}"]`);
    if (!p || !n) return null;
    const nums = (p.getAttribute('d').match(/-?\d+(\.\d+)?/g) || []).map(Number), ctm = p.getScreenCTM(), pts = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push(new DOMPoint(nums[i], nums[i + 1]).matrixTransform(ctm));
    const tip = pts[0], far = pts.slice(1), mx = far.reduce((s, q) => s + q.x, 0) / far.length, my = far.reduce((s, q) => s + q.y, 0) / far.length;
    return { d: Math.hypot(tip.x - me.x, tip.y - me.y), bearing: (Math.atan2(mx - tip.x, tip.y - my) * 180 / Math.PI + 360) % 360, len: Math.hypot(mx - tip.x, my - tip.y), interactive: p.classList.contains('leaflet-interactive') };
  }, [png.toString('base64'), cam.id]);
  check(cone && cone.d < 4, `the camera's cone starts at the camera (${cone && cone.d.toFixed(1)} px away)`);
  const off = Math.abs(((cone.bearing - want) % 360 + 540) % 360 - 180);
  check(off < 8, `it faces the camera's direction (${cone.bearing.toFixed(0)}° drawn, ${want}° in the data)`);
  check(cone.len > 12 && cone.len < 60, `about a block long at this zoom (${cone.len.toFixed(0)} px)`);
  check(!cone.interactive, 'cones never catch taps meant for the camera pins');

  await page.click('.leaflet-control-zoom-out');
  await page.waitForTimeout(1200);
  check(await cones() === 0, 'cones go away one zoom level out');

  check(!errors.length, 'no script errors ' + errors.join(' | '));
  await browser.close();
});
