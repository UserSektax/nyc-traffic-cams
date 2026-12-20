// The Crossings board: every bridge and tunnel camera (crossings.js), grouped under a heading per crossing.
//   node tests/crossings.test.js file://$PWD/index.html
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { BASE, launch, check, run, trackErrors, openSearch, makeJpeg } = require('./lib');

const load = (f, v) => vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8') + ';window.' + v, { window: {} });
const cams = load('cameras.js', 'NYC_CAMERAS').cameras;
const crossings = load('crossings.js', 'NYC_CROSSINGS');
// What the board should show: each crossing's cameras in name order, a camera only under the first crossing it matches.
const seen = new Set();
const groups = crossings.map(x => {
  const re = new RegExp(x.match, 'i');
  const ids = cams.filter(c => re.test(c.name) && !seen.has(c.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })).map(c => c.id);
  ids.forEach(id => seen.add(id));
  return { name: x.name, ids };
});
const total = seen.size;

run(async () => {
  check(crossings.length >= 15 && groups.every(g => g.ids.length), `every crossing in crossings.js has a camera (${groups.filter(g => !g.ids.length).map(g => g.name).join(', ') || 'all do'})`);
  const browser = await launch();
  const gray = await makeJpeg(browser, 'rgb(128,128,128)');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/webcams.nyctmc.org/api/cameras/**', r => r.fulfill({ contentType: 'image/jpeg', body: gray }));
  const page = await ctx.newPage();
  const errors = [];
  trackErrors(page, errors);
  await page.goto(BASE);
  await page.waitForSelector('.tile');
  check(!(await page.$('#grid .xhead')), 'the usual grid has no crossing headings');

  await openSearch(page);
  check(await page.textContent('[data-filter=crossings] small') === String(total), `a Crossings chip counts the bridge and tunnel cameras (${total})`);
  await page.click('[data-filter=crossings]');
  await page.waitForSelector('#grid .xhead');
  const shown = await page.$$eval('#grid .xhead, #grid .tile', els => els.map(e => e.classList.contains('xhead') ? { head: e.textContent } : { id: e.dataset.id }));
  const expect = groups.flatMap(g => [{ head: `${g.name} ${g.ids.length}` }, ...g.ids.map(id => ({ id }))]);
  // A broken camera (down.js) moves to the end of its crossing, so compare each crossing's set of cameras in turn.
  const sections = list => { const out = []; for (const x of list) x.head ? out.push({ head: x.head, ids: [] }) : out[out.length - 1].ids.push(x.id); return out; };
  const got = sections(shown), want = sections(expect);
  const same = got.length === want.length && got.every((s, i) => s.head === want[i].head && [...s.ids].sort().join() === [...want[i].ids].sort().join());
  check(same, `cameras grouped under a heading per crossing, in crossings.js order (${got.length} headings, ${shown.length - got.length} cameras)`);
  check((await page.textContent('#filtertext')).startsWith('Crossings'), 'the filter line says Crossings');
  check(await page.$eval('#grid .xhead', e => getComputedStyle(e).gridColumn === '1 / -1'), 'a heading spans the whole row');

  // The viewer steps through the board in the same order, past the headings.
  const first = groups[0].ids;
  await page.click(`.tile[data-id="${got[0].ids[0]}"] .shot`);
  await page.waitForFunction(() => document.querySelector('#viewer').open);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(id => location.hash === '#cam-' + id, got[0].ids[1]);
  check(first.includes(got[0].ids[1]), 'the viewer steps to the next camera on the same crossing');
  await page.keyboard.press('Escape');

  // Back to All: no headings.
  await openSearch(page);
  await page.click('[data-filter=all]');
  await page.waitForFunction(() => !document.querySelector('#grid .xhead'));
  check(!(await page.$('#grid .xhead')), 'leaving Crossings removes the headings');
  check(!errors.length, 'no script errors ' + errors.join(' | '));
  await browser.close();
});
