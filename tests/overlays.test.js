// Map overlays: Radar (NOAA's rain and snow radar) and Speeds (NYC DOT's road speeds, recent readings only).
// Both services are stubbed: radar tiles are blank, and the speed feed answers fresh or stale on demand.
//   node tests/overlays.test.js file://$PWD/index.html
const { BASE, launch, check, run, trackErrors } = require('./lib');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
// New York time as the feed writes it: 2026-12-19T04:12:00
function nycTime(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}
const link = (id, speed, pts, age = 5) => ({ link_id: id, speed: String(speed), link_name: 'Test link ' + id,
  data_as_of: nycTime(Date.now() - age * 60e3) + '.000', link_points: pts });
const FRESH = [
  link('1', 8, '40.7580,-73.9855 40.7614,-73.9776 40.7648,-73.9730'),
  link('2', 25, '40.7505,-73.9934 40.7527,-73.9772'),
  link('3', 52, '40.7420,-73.9750 40.7480,-73.9700 40.7550,-73.9650'),
  link('3', 10, '40.7420,-73.9750 40.7480,-73.9700 40.7550,-73.9650', 12), // an older reading of link 3: ignored
  link('4', 30, 'not,points 1,2'),                                          // no usable points: skipped
];

run(async () => {
  const browser = await launch();
  const errors = [];
  let mode = 'fresh';
  const asked = { radar: [], speeds: [] };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/opengeo.ncep.noaa.gov/**', r => { asked.radar.push(r.request().url()); r.fulfill({ contentType: 'image/png', body: PNG }); });
  await ctx.route('**/data.cityofnewyork.us/resource/i4gi-tjb9.json**', r => {
    const url = r.request().url(); asked.speeds.push(url);
    const body = /max\(data_as_of\)/.test(decodeURIComponent(url)) ? [{ max_data_as_of: '2026-12-11T13:13:17.000' }] : mode === 'fresh' ? FRESH : [];
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
  const page = await ctx.newPage();
  trackErrors(page, errors);
  await page.goto(BASE);
  await page.waitForSelector('.tile');
  await page.click('#viewBtn');
  await page.waitForSelector('#lyRadar');
  check(await page.getAttribute('#lyRadar', 'aria-pressed') === 'false' && await page.getAttribute('#lySpeeds', 'aria-pressed') === 'false',
    'the map has Radar and Speeds switches, both off at first');
  await page.waitForTimeout(800);
  check(!asked.radar.length && !asked.speeds.length, 'nothing is fetched until a switch is on');

  // ---- radar ----
  await page.click('#lyRadar');
  await page.waitForFunction(() => document.querySelectorAll('.leaflet-radar-pane img').length > 0);
  check(asked.radar.some(u => /layers=conus_bref_qcd/.test(u) && /transparent=true/i.test(u)), 'Radar shows NOAA radar tiles over the map');
  check(/NOAA/.test(await page.textContent('.leaflet-control-attribution')), 'and credits NOAA');
  await page.click('#lyRadar');
  await page.waitForFunction(() => !document.querySelectorAll('.leaflet-radar-pane img').length);
  check(await page.getAttribute('#lyRadar', 'aria-pressed') === 'false', 'tapping again takes the radar away');

  // ---- speeds, fresh ----
  await page.click('#lySpeeds');
  await page.waitForFunction(() => document.querySelectorAll('path.speed').length >= 3);
  const lines = await page.$$eval('path.speed', ps => ps.map(p => p.getAttribute('stroke')));
  check(lines.length === 3, `one line per road link with a recent reading (${lines.length})`);
  check(JSON.stringify([...lines].sort()) === JSON.stringify(['#3f7f4f', '#8a2e1f', '#c98a1b']), `coloured by speed: slow red, medium amber, fast green (${lines})`);
  const where = asked.speeds.map(u => new URL(u).searchParams.get('$where') || '').join(' ').match(/data_as_of > '([^']+)'/)?.[1];
  const ageMin = where ? (Date.parse(nycTime(Date.now()) + 'Z') - Date.parse(where + 'Z')) / 60e3 : NaN;
  check(ageMin > 25 && ageMin < 35, `only readings from the last 30 minutes are asked for (${Math.round(ageMin)} min, New York time)`);
  check(/as of/.test(await page.textContent('#lyNote')), `the note says when the speeds are from (${await page.textContent('#lyNote')})`);
  await page.click('#lySpeeds');
  await page.waitForFunction(() => !document.querySelectorAll('path.speed').length);
  check(await page.isHidden('#lyNote'), 'turning Speeds off clears the lines and the note');

  // ---- speeds, stale feed ----
  mode = 'stale';
  await page.click('#lySpeeds');
  await page.waitForFunction(() => /since/.test(document.querySelector('#lyNote')?.textContent || ''));
  check(!(await page.$('path.speed')), 'a stale feed draws no lines');
  check(/hasn’t updated since Dec 11/.test(await page.textContent('#lyNote')), `and says when it last updated (${await page.textContent('#lyNote')})`);

  // ---- remembered ----
  await page.click('#lyRadar');
  await page.reload();
  await page.waitForSelector('#lyRadar');
  check(await page.getAttribute('#lyRadar', 'aria-pressed') === 'true' && await page.getAttribute('#lySpeeds', 'aria-pressed') === 'true',
    'the switches are remembered');
  check(!errors.length, 'no script errors ' + errors.join(' | '));
  await browser.close();
});
