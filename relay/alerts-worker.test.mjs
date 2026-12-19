// The Alerts Worker's rules, with every outside service stubbed. No Cloudflare account needed.
//   node --test relay/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, {findPlace, parsePlace, csclNames, classify, notifyCards, notifyNyc, weather, meet, refresh} from './alerts-worker.js';

test('finds the place in a notice', () => {
  assert.deepEqual(findPlace('Notification issued 12-18-2026 at 09:02 PM. Due to a vehicle fire, all northbound lanes of the FDR Drive are closed approaching 115th Street in Manhattan.'),
    {street: 'FDR Drive', cross: '115th Street', boro: 'Manhattan'});
  assert.deepEqual(findPlace('Due to a water main break, expect delays in the area of Broadway between West 125 Street and West 129 Street in Manhattan.'),
    {street: 'Broadway', cross: 'West 125 Street', cross2: 'West 129 Street', boro: 'Manhattan'});
  assert.deepEqual(findPlace('FDNY is on scene of a fire at 3rd Ave and E 149 St in the Bronx.'), {street: '3rd Ave', cross: 'E 149 St', boro: 'Bronx'});
  assert.deepEqual(findPlace('All lanes of the Grand Central Parkway are closed between 94th Street and Astoria Blvd.', 'Queens'),
    {street: 'Grand Central Parkway', cross: '94th Street', cross2: 'Astoria Blvd', boro: 'Queens'});
  assert.equal(findPlace('W train service has resumed in both directions.'), null);
  assert.deepEqual(parsePlace('147 Lee Avenue', 'Brooklyn'), {address: '147 Lee Avenue', boro: 'Brooklyn'});
});

test('writes street names the way NYC’s centerline does', () => {
  assert.deepEqual(csclNames('West 125th Street'), ['W 125 ST']);
  assert.deepEqual(csclNames('115th Street'), ['115 ST', 'W 115 ST', 'E 115 ST', 'N 115 ST', 'S 115 ST']);
  assert.deepEqual(csclNames('FIFTH AVENUE'), ['5 AVE']);
  assert.deepEqual(csclNames('6th Avenue'), ['6 AVE', 'AVE OF THE AMERICAS']);
  assert.deepEqual(csclNames('FDR Drive'), ['FDR DR', 'FRANKLIN D ROOSEVELT DR']);
  assert.deepEqual(csclNames('Brooklyn-Queens Expressway'), ['BROOKLYN QUEENS EXPY']);
  assert.deepEqual(csclNames('147 LEE AVENUE'), ['LEE AVE']);
});

test('sorts notices into kinds', () => {
  assert.equal(classify('Water main break').kind, 'water');
  assert.equal(classify('Vehicle fire on the FDR').kind, 'fire');
  assert.equal(classify('Police activity').kind, 'police');
  assert.equal(classify('Unplanned road closure').kind, 'traffic');
});

test('finds where two streets meet from their segments', async () => {
  const rows = [
    {stname_label: 'BROADWAY', the_geom: {coordinates: [[[-73.959, 40.815], [-73.9584, 40.8158]]]}},
    {stname_label: 'W 125 ST', the_geom: {coordinates: [[[-73.9584, 40.81581], [-73.957, 40.8165]]]}},
    {stname_label: 'W 125 ST', the_geom: {coordinates: [[[-73.90, 40.70], [-73.91, 40.71]]]}},
  ];
  let asked = '';
  const at = await meet(['BROADWAY'], ['W 125 ST'], '1', async u => { asked = decodeURIComponent(u.replace(/\+/g, ' ')); return rows; });
  assert.ok(Math.abs(at[0] - 40.81580) < 1e-4 && Math.abs(at[1] + 73.9584) < 1e-4);
  assert.match(asked, /stname_label in \('BROADWAY','W 125 ST'\) AND boroughcode='1'/);
  assert.equal(await meet(['A ST'], ['B ST'], '1', async () => [{stname_label: 'A ST', the_geom: {coordinates: [[[-73.9, 40.7], [-73.9, 40.71]]]}},
    {stname_label: 'B ST', the_geom: {coordinates: [[[-73.8, 40.7], [-73.8, 40.71]]]}}]), null, 'streets that never meet');
});

const card = (i, when, title, msg) => `<div class="card-body" id="recentMessage${i}"><p class="fs-md" id="pubDate">${when}</p><h3 id="title">${title}</h3><p class="card-text" id="message">${msg}</p></div>`;
test('reads Notify NYC’s page, and a later all-clear clears a closure', async () => {
  const page = card(0, '12/18/2026 21:46:31', 'Notify NYC - Road Reopened - FDR Drive (MN)', 'All lanes of the FDR Drive have reopened at 115th Street in Manhattan.')
    + card(1, '12/18/2026 21:02:36', 'Notify NYC - Unplanned Road Closure - FDR Drive (MN)', 'Due to a vehicle fire, all northbound lanes of the FDR Drive are closed approaching 115th Street in Manhattan.&#xA;To view this message in ASL: x')
    + card(2, '12/18/2026 21:10:00', 'Notify NYC - Water Main Break (MN)', 'Expect delays in the area of Broadway between West 125 Street and West 129 Street in Manhattan.')
    + card(3, '12/18/2026 21:01:10', 'Notify NYC - Warming Centers (BK)', 'A warming center is open located at 309 47th Street in Brooklyn.');
  const cards = notifyCards(page);
  assert.equal(cards.length, 4);
  assert.equal(cards[1].start, Date.UTC(2026, 11, 19, 2, 2, 36), 'times are New York time');
  const asked = [];
  const geo = async p => { asked.push(p); return p.cross2 ? [40.817, -73.958, 300] : [40.79, -73.93]; };
  const out = await notifyNyc(geo, Date.UTC(2026, 11, 19, 3), async u => (u.includes('everbridge') ? '<rss></rss>' : page));
  assert.deepEqual(out.map(o => o.title), ['Water Main Break (MN)'], 'the reopened road and the warming center aren’t drawn');
  assert.equal(out[0].kind, 'water');
  assert.equal(out[0].r, 300, 'a stretch "between" two streets gets a bubble that covers it');
  assert.equal(asked.length, 1);
});

test('weather warnings: a shape, or one bubble per borough', async () => {
  const d = {features: [
    {geometry: {type: 'Polygon', coordinates: [[[-74, 40.6], [-73.9, 40.6], [-73.9, 40.7], [-74, 40.6]]]}, properties: {id: 'a', event: 'Flash Flood Warning', severity: 'Severe', onset: '2026-12-19T01:00:00-05:00', ends: '2026-12-19T04:00:00-05:00'}},
    {geometry: null, properties: {id: 'b', event: 'Wind Advisory', severity: 'Moderate', affectedZones: ['https://api.weather.gov/zones/forecast/NYZ072', 'https://api.weather.gov/zones/forecast/NYZ075', 'https://api.weather.gov/zones/forecast/NJZ006']}},
  ]};
  const out = await weather(Date.now(), async u => { assert.match(u, /zone=NYZ072,/); return d; });
  assert.equal(out.length, 3);
  assert.equal(out[0].poly.type, 'Polygon');
  assert.equal(out[0].sev, 3);
  assert.deepEqual(out.slice(1).map(o => o.title), ['Wind Advisory · Manhattan', 'Wind Advisory · Brooklyn']);
});

test('the Worker keeps 24 hours of history and answers /now and /history', async () => {
  const store = new Map();
  const env = {ALERTS: {get: async (k, t) => (store.has(k) ? (t === 'json' ? JSON.parse(store.get(k)) : store.get(k)) : null), put: async (k, v) => store.set(k, v)}};
  const real = globalThis.fetch;
  let weatherItems = [{geometry: null, properties: {id: 'w1', event: 'Wind Advisory', affectedZones: ['x/NYZ072'], ends: '2099-01-01T00:00:00Z'}}];
  globalThis.fetch = async u => {
    u = String(u);
    const body = u.includes('weather.gov') ? {features: weatherItems} : u.includes('tvpp-9vvx') ? [] : u.includes('notifynyc') ? '' : '<rss></rss>';
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), {status: 200});
  };
  try {
    const t0 = Date.UTC(2026, 11, 19, 5);
    let st = await refresh(env, t0);
    assert.equal(st.now.length, 1);
    assert.equal(st.sources['511ny'].error, 'no key set');
    weatherItems = [];
    st = await refresh(env, t0 + 3600e3);
    assert.equal(st.now.length, 0, 'gone from now…');
    assert.equal(Object.keys(st.hist).length, 1, '…but kept in the history');
    assert.equal(st.hist['nws:w1:NYZ072'].last, t0);
    st = await refresh(env, t0 + 25 * 3600e3);
    assert.equal(Object.keys(st.hist).length, 0, 'and dropped after 24 hours');

    store.set('state', JSON.stringify({updated: Date.now(), now: [{id: 'x'}], sources: {}, hist: {x: {id: 'x'}}}));
    const now = await (await worker.fetch(new Request('https://w/now'), env)).json();
    assert.deepEqual(now.items, [{id: 'x'}]);
    const r = await worker.fetch(new Request('https://w/history'), env);
    assert.equal(r.headers.get('access-control-allow-origin'), '*');
    assert.deepEqual((await r.json()).items, [{id: 'x'}]);
    assert.equal((await worker.fetch(new Request('https://w/other'), env)).status, 404);
    assert.equal((await worker.fetch(new Request('https://w/now', {method: 'POST'}), env)).status, 405);
  } finally { globalThis.fetch = real; }
});
