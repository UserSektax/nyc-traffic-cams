// The Alerts part of the map: red see-through bubbles over whatever is disrupting getting around right now (fires,
// water main breaks, road closures, street events, weather warnings), your commute checked against them, 311
// reports as a heat map, street work zones, a 24-hour replay and notifications.
// Bubbles come from the Alerts Worker (relay/alerts-worker.js). 311 reports and work zones come straight from NYC
// Open Data. Subway alerts come from the Subway Board Worker. index.html passes in what it shares.
window.NYC_ALERTS = ({$, esc, state, save, openViewer, planRoute, subway}) => {
const RELAY = 'https://nyc-alerts.nyc-cams-pukt.workers.dev';
const SOCRATA = 'https://data.cityofnewyork.us/resource/';
const KEY = 'nyc-alerts';
const POLL_MS = 2 * 60e3, FRESH_MS = 15 * 60e3, WORK_ZOOM = 14, NEAR_ROUTE_M = 120, CLOSED_ROUTE_M = 25, CLOSURE_MS = 30 * 60e3;
const RED = '#b3261e', FILL = '#d93025';
const ICON = {fire: '🔥', water: '💧', gas: '⚠️', power: '⚡', police: '🚓', transit: '🚇', traffic: '🚧', crash: '💥', roadwork: '🚧', event: '🎪', weather: '🌧️', other: '❗'};
const KIND = {fire: 'Fire', water: 'Water', gas: 'Gas', power: 'Power', police: 'Police activity', transit: 'Transit', traffic: 'Traffic', crash: 'Crash',
  roadwork: 'Roadwork', event: 'Street event', weather: 'Weather', other: 'Alert'};
// 311 complaint types that are about the street and getting around
const T311 = ['Street Condition', 'Traffic Signal Condition', 'Street Light Condition', 'Water System', 'Sewer', 'Highway Condition', 'Blocked Driveway',
  'Illegal Parking', 'Noise - Street/Sidewalk', 'Derelict Vehicles', 'Abandoned Vehicle', 'Sidewalk Condition', 'Root/Sewer/Sidewalk Condition', 'Electric', 'Flooding'];

const mem = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const A = {
  paths: mem.paths && typeof mem.paths === 'object' ? mem.paths : {}, // saved route key -> simplified line [[lat, lng], …]
  told: mem.told && typeof mem.told === 'object' ? mem.told : {},     // alert id -> when a notification went out
  notify: mem.notify === true,
};
function keep() {
  const old = Date.now() - 2 * 864e5;
  for (const [id, t] of Object.entries(A.told)) if (t < old) delete A.told[id];
  try { localStorage.setItem(KEY, JSON.stringify(A)); } catch {}
}

let map = null, svg = null, dotSvg = null, canvas = null, bubbles = null, heat = null, work = null, ctrl = null, bar = null, replayBox = null;
let items = [], sources = {}, updated = 0, hist = null, histAt = 0, replayAt = null, timer = null, failed = false;
let subAlerts = [], subAt = 0, mineIds = new Set(), troubleLines = [], workAsk = 0, heatAsk = 0, heatAt = 0, routesAt = '';
const on = k => !!state.layers[k];

// ---------------------------------------------------------------- map controls
function attach(m) {
  map = m;
  map.createPane('aoe').style.zIndex = 330;  // over the base map and radar, under the cones and camera pins
  map.createPane('heat').style.zIndex = 320;
  map.createPane('work').style.zIndex = 335;
  map.createPane('aoedots').style.zIndex = 450; // the dots to tap sit over the camera pins, so they can't be buried
  svg = L.svg({pane: 'aoe'});
  dotSvg = L.svg({pane: 'aoedots'});
  canvas = L.canvas({pane: 'heat'});
  bubbles = L.layerGroup().addTo(map);
  heat = L.layerGroup().addTo(map);
  work = L.layerGroup().addTo(map);
  const Switches = L.Control.extend({onAdd() {
    const d = L.DomUtil.create('div', 'layers dzlayers');
    d.innerHTML = '<button type="button" id="lyAlerts" class="tool" aria-pressed="false">Alerts <span id="dzcount"></span></button>'
      + '<button type="button" id="ly311" class="tool" aria-pressed="false">311 reports</button>'
      + '<button type="button" id="lyWork" class="tool" aria-pressed="false">Closures</button><p id="dznote" role="status" hidden></p>';
    L.DomEvent.disableClickPropagation(d);
    L.DomEvent.disableScrollPropagation(d);
    return d;
  }});
  ctrl = new Switches({position: 'topright'}).addTo(map);
  for (const [id, k] of [['#lyAlerts', 'alerts'], ['#ly311', 'n311'], ['#lyWork', 'work']]) $(id).addEventListener('click', () => {
    state.layers[k] = !state.layers[k];
    save();
    apply();
  });
  // the commute bar and the replay slider sit along the bottom of the map
  const Bottom = L.Control.extend({onAdd() {
    const d = L.DomUtil.create('div', 'dzbottom');
    d.innerHTML = '<div id="dzbar" hidden></div><div id="dzreplay" hidden><label for="dzscrub">Replay</label>'
      + '<input type="range" id="dzscrub" min="0" max="288" step="1" value="288"><span id="dzwhen">Now</span><button type="button" id="dzlive" class="tool" hidden>Live</button></div>';
    L.DomEvent.disableClickPropagation(d);
    L.DomEvent.disableScrollPropagation(d);
    return d;
  }});
  new Bottom({position: 'bottomleft'}).addTo(map);
  bar = $('#dzbar');
  replayBox = $('#dzreplay');
  $('#dzscrub').addEventListener('input', e => scrub(+e.target.value));
  $('#dzlive').addEventListener('click', () => { $('#dzscrub').value = 288; scrub(288); });
  bar.addEventListener('click', e => {
    if (e.target.closest('#dznotify')) return toggleNotify();
    if (e.target.closest('#dzshow')) return showMine();
  });
  map.on('moveend', () => { if (on('work')) loadWork(); });
  map.on('zoomend', paint);
  apply();
}
function apply() {
  if (!map) return;
  $('#lyAlerts').setAttribute('aria-pressed', on('alerts'));
  $('#ly311').setAttribute('aria-pressed', on('n311'));
  $('#lyWork').setAttribute('aria-pressed', on('work'));
  if (on('alerts')) { refresh(); replayBox.hidden = false; }
  else { bubbles.clearLayers(); bar.hidden = true; replayBox.hidden = true; subway.setTrouble([]); $('#dzcount').textContent = ''; note(''); }
  if (on('n311')) loadHeat(); else { heatAsk++; heat.clearLayers(); }
  if (on('work')) loadWork(); else { workAsk++; work.clearLayers(); workArea = null; }
  clearInterval(timer);
  if (on('alerts') || on('n311')) timer = setInterval(() => {
    if (state.view !== 'map' && !A.notify) return;
    if (on('alerts') || A.notify) refresh();
    if (on('n311') && Date.now() - heatAt > 30 * 60e3 && !document.hidden) loadHeat();
  }, POLL_MS);
}
const note = t => { const n = $('#dznote'); if (n) { n.textContent = t; n.hidden = !t; } };

// ---------------------------------------------------------------- alerts: load, check the commute, draw
async function getJson(url, ms = 15000) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try { const r = await fetch(url, {signal: stop.signal, cache: 'no-store'}); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); }
  finally { clearTimeout(t); }
}
let loading = null;
function refresh() {
  return loading ||= (async () => {
    try {
      const d = await getJson(RELAY + '/now');
      items = Array.isArray(d.items) ? d.items.filter(i => Number.isFinite(i.lat) && Number.isFinite(i.lng)) : [];
      sources = d.sources || {};
      updated = d.updated || Date.now();
      failed = false;
    } catch { failed = true; }
    if (Date.now() - subAt > POLL_MS - 5000) {
      try { subAlerts = await subway.alerts(); subAt = Date.now(); } catch {}
    }
    await commute();
    paint();
    tell();
  })().finally(() => { loading = null; });
}
// Which alerts touch a saved route (within ~a block of its line) and which subway alerts name a saved station's line.
async function commute() {
  const routes = state.routes.filter(r => state.byId.has(r.to));
  const key = routes.map(routeKey).join('|');
  if (key !== routesAt) {
    for (const r of routes) {
      const k = routeKey(r);
      if (A.paths[k]) continue;
      try { A.paths[k] = simplify((await planRoute(r.from, state.byId.get(r.to))).coords); } catch {}
    }
    for (const k of Object.keys(A.paths)) if (!routes.some(r => routeKey(r) === k)) delete A.paths[k];
    routesAt = key;
    keep();
  }
  mineIds = new Set();
  const hits = new Map(); // route name -> alerts
  for (const r of routes) {
    const line = A.paths[routeKey(r)];
    if (!line) continue;
    for (const i of items) if (nearLine(i, line, (i.r || 0) + NEAR_ROUTE_M)) {
      mineIds.add(i.id);
      if (!hits.has(r.name)) hits.set(r.name, []);
      hits.get(r.name).push(i);
    }
  }
  // street closures (NYC DOT's construction closures, blocks and intersections) right on a saved route
  closedHits = new Map();
  if (routes.length) {
    await loadClosures();
    for (const r of routes) {
      const line = A.paths[routeKey(r)];
      if (!line) continue;
      // the route runs along the closed block (its middle is on the route), or through the closed intersection
      const list = closures.list.filter(c => { const [lat, lng] = c.mid; return nearLine({lat, lng}, line, CLOSED_ROUTE_M); });
      if (list.length) closedHits.set(r.name, list);
    }
  }
  try { await subway.loadStations(); } catch {}
  const mine = new Set(subway.myLines());
  troubleLines = [...new Set(subAlerts.flatMap(a => a.lines || []))];
  const myTrouble = troubleLines.filter(l => mine.has(l));
  subway.setTrouble(on('alerts') ? troubleLines : []);
  paintBar(routes, hits, mine, myTrouble);
}
const routeKey = r => `${(+r.from.lat).toFixed(4)},${(+r.from.lng).toFixed(4)}>${r.to}`;
// keep a route line small enough to store and check quickly: a point every ~60 m
function simplify(coords) {
  const out = [];
  let last = null;
  for (const p of coords) if (!last || metres(last, p) > 60) { out.push([+p[0].toFixed(5), +p[1].toFixed(5)]); last = p; }
  const end = coords[coords.length - 1];
  if (end && out[out.length - 1] !== end) out.push([+end[0].toFixed(5), +end[1].toFixed(5)]);
  return out;
}
function metres(a, b) {
  const r = Math.PI / 180, dl = (b[0] - a[0]) * r, dg = (b[1] - a[1]) * r;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dg / 2) ** 2;
  return 12742e3 * Math.asin(Math.sqrt(h));
}
// distance from an alert to a line, in flat local metres (accurate enough across a city)
function nearLine(i, line, within) {
  const kx = Math.cos(i.lat * Math.PI / 180) * 111320, ky = 110540, px = i.lng * kx, py = i.lat * ky;
  if (i.poly) return line.some(([la, lo]) => inPoly(i.poly, la, lo));
  for (let n = 1; n < line.length; n++) {
    const ax = line[n - 1][1] * kx, ay = line[n - 1][0] * ky, dx = line[n][1] * kx - ax, dy = line[n][0] * ky - ay, len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    if (Math.hypot(px - ax - t * dx, py - ay - t * dy) <= within) return true;
  }
  return false;
}
function inPoly(g, lat, lng) {
  const rings = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return rings.some(poly => { let inside = false; const ring = poly[0] || [];
    for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
      const [xa, ya] = ring[a], [xb, yb] = ring[b];
      if ((ya > lat) !== (yb > lat) && lng < (xb - xa) * (lat - ya) / (yb - ya) + xa) inside = !inside;
    }
    return inside; });
}
// Today's street closures citywide, both kinds, as {id, pts: [[lat, lng], …], text}; asked for again every 30 minutes.
let closures = {at: 0, list: []}, closedHits = new Map();
async function loadClosures() {
  if (Date.now() - closures.at < CLOSURE_MS) return;
  const today = new Date().toISOString().slice(0, 10), when = `work_start_date <= '${today}T23:59:59' AND work_end_date >= '${today}T00:00:00'`;
  const q = sel => new URLSearchParams({$select: sel, $limit: '5000', $where: when});
  try {
    const [blocks, corners] = await Promise.all([
      getJson(`${SOCRATA}i6b5-j7bu.json?${q('uniqueid,onstreetname,fromstreetname,tostreetname,purpose,work_end_date,the_geom')}`),
      getJson(`${SOCRATA}478a-yykk.json?${q('uniqueid,onstreetname,fromstreetname,purpose,work_end_date,the_geom')}`)]);
    const list = [];
    for (const b of Array.isArray(blocks) ? blocks : []) {
      const pts = (b.the_geom?.coordinates || []).flat().map(([lo, la]) => [la, lo]);
      if (pts.length) list.push({id: b.uniqueid, pts, mid: middle(pts), text: `${title(b.onstreetname)}, ${title(b.fromstreetname)} to ${title(b.tostreetname)}`, until: b.work_end_date});
    }
    for (const c of Array.isArray(corners) ? corners : []) {
      const [lo, la] = c.the_geom?.coordinates || [];
      if (Number.isFinite(la)) list.push({id: c.uniqueid, pts: [[la, lo]], mid: [la, lo], text: `${title(c.onstreetname)} at ${title(c.fromstreetname)}`, until: c.work_end_date, corner: true});
    }
    closures = {at: Date.now(), list};
  } catch { /* keep the last list; try again next time */ }
}
// the point half way along a line of [lat, lng]
function middle(pts) {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += metres(pts[i - 1], pts[i]);
  for (let i = 1, half = total / 2; i < pts.length; i++) {
    const d = metres(pts[i - 1], pts[i]);
    if (half <= d) { const t = d ? half / d : 0; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; }
    half -= d;
  }
  return pts[0];
}
function paintBar(routes, hits, mine, myTrouble) {
  if (!on('alerts')) { bar.hidden = true; return; }
  const bits = [];
  for (const [name, list] of hits) bits.push(`<b>${list.length}</b> on ${esc(name)}`);
  for (const [name, list] of closedHits) bits.push(`<span title="${esc(list.map(c => c.text).join('; '))}"><b>${list.length}</b> closed ${list.length > 1 ? 'streets' : 'street'} on ${esc(name)}</span>`);
  if (myTrouble.length) bits.push(`${myTrouble.map(l => subway.COL ? `<span class="ln" style="background:${subway.COL[l]?.[0] || '#3b3830'};color:${subway.COL[l]?.[1] || '#fff'}">${esc(l === 'SIR' ? 'SI' : l)}</span>` : esc(l)).join('')} service alert${myTrouble.length > 1 ? 's' : ''}`);
  const watching = routes.length || mine.size;
  const head = !watching ? 'Save a route or a subway station to watch your commute.'
    : bits.length ? `Your commute: ${bits.join(' · ')}` : `Your commute is clear${routes.length ? ` (${routes.length} route${routes.length > 1 ? 's' : ''}` : ' ('}${routes.length && mine.size ? ', ' : ''}${mine.size ? `${mine.size} line${mine.size > 1 ? 's' : ''}` : ''}).`;
  bar.className = bits.length ? 'hit' : '';
  bar.innerHTML = `<span id="dztext">${head}</span>${hits.size || closedHits.size ? '<button type="button" id="dzshow" class="tool">Show</button>' : ''}`
    + (watching && 'Notification' in window ? `<button type="button" id="dznotify" class="tool" aria-pressed="${A.notify && Notification.permission === 'granted'}">🔔 Notify me</button>` : '');
  bar.hidden = false;
}
function showMine() {
  const list = items.filter(i => mineIds.has(i.id)), shut = [...closedHits.values()].flat();
  if (!list.length && !shut.length) return;
  const b = L.latLngBounds([...list.map(i => [i.lat, i.lng]), ...shut.flatMap(c => c.pts)]);
  if (shut.length && !on('work')) { state.layers.work = true; save(); apply(); } // show the closures themselves
  for (const p of Object.values(A.paths)) for (const pt of p) b.extend(pt);
  map.fitBounds(b, {padding: [40, 40], maxZoom: 15});
}

// one bubble per alert: a see-through red circle as wide as what it disrupts, and a dot to tap when zoomed out
function paint() {
  if (!map) return;
  bubbles.clearLayers();
  if (!on('alerts')) return;
  const list = replayAt == null ? items : (hist || []).filter(i => i.first <= replayAt && i.last + 6 * 60e3 >= replayAt);
  const now = Date.now(), small = map.getZoom() < 13;
  for (const i of [...list].sort((a, b) => (b.r || 0) - (a.r || 0))) {
    const mine = mineIds.has(i.id) && replayAt == null;
    const fresh = replayAt == null && now - (i.first || i.start || 0) < FRESH_MS;
    const cls = `aoe sev${i.sev || 1}${fresh ? ' fresh' : ''}${mine ? ' mine' : ''}`;
    const style = {renderer: svg, pane: 'aoe', color: RED, weight: mine ? 3 : 1.5, fillColor: FILL, fillOpacity: [0, .14, .2, .28][i.sev || 1], className: cls};
    let shape;
    if (i.poly) shape = L.geoJSON(i.poly, {style: () => ({...style, fillOpacity: .1, dashArray: '6 4'})});
    else shape = L.circle([i.lat, i.lng], {...style, radius: Math.max(i.r || 150, 60)});
    shape.bindPopup(() => popup(i), {maxWidth: 300, minWidth: 220}).addTo(bubbles);
    // zoomed out, a block-sized bubble is only a few pixels wide: a halo keeps it visible at city scale
    if (small && !i.poly) L.circleMarker([i.lat, i.lng], {renderer: dotSvg, pane: 'aoedots', radius: 16, stroke: false, fillColor: FILL, fillOpacity: .25, interactive: false, className: `aoehalo${fresh ? ' fresh' : ''}`}).addTo(bubbles);
    if (!i.poly || small) L.circleMarker([i.lat, i.lng], {renderer: dotSvg, pane: 'aoedots', radius: small ? 7 : 5, weight: 2, color: '#fff', fillColor: RED, fillOpacity: 1, className: 'aoedot'})
      .bindTooltip(`${ICON[i.kind] || ICON.other} ${esc(i.title)}`, {direction: 'top', offset: [0, -4]})
      .bindPopup(() => popup(i), {maxWidth: 300, minWidth: 220}).addTo(bubbles);
  }
  $('#dzcount').textContent = list.length ? String(list.length) : '';
  const bad = Object.entries(sources).filter(([k, s]) => !s.ok && k !== '511ny').map(([k]) => k);
  note(failed ? 'Can’t reach the alerts right now. Trying again shortly.'
    : replayAt != null ? '' : !items.length ? `No disruptions reported right now${updated ? ` (checked ${clock(updated)})` : ''}.` : bad.length ? `Some sources didn’t answer: ${bad.join(', ')}.` : '');
}
const clock = ms => new Date(ms).toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York'});
function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60e3);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}
function popup(i) {
  const box = document.createElement('div');
  box.className = 'dzpop';
  const r = Math.max(i.r || 150, 250) + 200;
  const cams = i.poly ? [] : state.cams.filter(c => c.kind !== 'stream').map(c => [c, metres([i.lat, i.lng], [c.lat, c.lng])])
    .filter(([, d]) => d <= r).sort((a, b) => a[1] - b[1]).slice(0, 4).map(([c]) => c);
  const when = [i.src, i.start ? ago(i.start) : '', i.end ? `until ${clock(i.end)}` : ''].filter(Boolean).join(' · ');
  box.innerHTML = `<p class="dzkind">${ICON[i.kind] || ICON.other} ${esc(KIND[i.kind] || 'Alert')}${mineIds.has(i.id) ? ' · <b>on your route</b>' : ''}</p>`
    + `<h3>${esc(i.title)}</h3><p class="dzwhen">${esc(when)}</p>`
    + (i.text ? `<p>${esc(i.text.length > 360 ? i.text.slice(0, 357) + '…' : i.text)}</p>` : '')
    + (cams.length ? `<p class="dzcams"><b>Cameras nearby</b>${cams.map(c => `<button type="button" class="tool" data-cam="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</p>` : '')
    + (/^https:\/\//.test(i.url || '') ? `<a href="${esc(i.url)}" target="_blank" rel="noopener">Source ↗</a>` : '');
  box.addEventListener('click', e => { const b = e.target.closest('[data-cam]'); if (b) openViewer(b.dataset.cam, cams); });
  return box;
}

// ---------------------------------------------------------------- notifications (while the app is open)
async function toggleNotify() {
  if (A.notify && Notification.permission === 'granted') { A.notify = false; keep(); return refresh(); }
  const p = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  A.notify = p === 'granted';
  if (!A.notify) state.say?.('Notifications are blocked for this site in your browser settings.');
  for (const i of items) if (mineIds.has(i.id)) A.told[i.id] ||= Date.now(); // only alerts that start from now on
  keep();
  refresh();
}
function tell() {
  if (!A.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  let changed = false;
  for (const i of items) {
    if (!mineIds.has(i.id) || A.told[i.id]) continue;
    A.told[i.id] = Date.now();
    changed = true;
    try { new Notification(`${ICON[i.kind] || ''} ${i.title}`.trim(), {body: `On your commute. ${i.text || ''}`.slice(0, 180), tag: i.id, icon: 'icon-192.png'}); } catch {}
  }
  for (const l of troubleLines) {
    const id = 'line:' + l + ':' + new Date().toDateString();
    if (!subway.myLines().includes(l) || A.told[id]) continue;
    A.told[id] = Date.now();
    changed = true;
    const a = subAlerts.find(x => (x.lines || []).includes(l));
    try { new Notification(`${l} train alert`, {body: String(a?.text || '').slice(0, 180), tag: id, icon: 'icon-192.png'}); } catch {}
  }
  if (changed) keep();
}

// ---------------------------------------------------------------- replay the last 24 hours (5-minute steps)
async function scrub(step) {
  if (step >= 288) { replayAt = null; $('#dzwhen').textContent = 'Now'; $('#dzlive').hidden = true; return paint(); }
  replayAt = Date.now() - (288 - step) * 5 * 60e3;
  $('#dzlive').hidden = false;
  $('#dzwhen').textContent = clock(replayAt) + (Date.now() - replayAt > 12 * 3600e3 ? ' yesterday' : '');
  if (!hist || Date.now() - histAt > 5 * 60e3) {
    histAt = Date.now();
    try { hist = (await getJson(RELAY + '/history')).items || []; } catch { hist ||= []; note('Couldn’t load the last 24 hours.'); }
  }
  paint();
}

// ---------------------------------------------------------------- 311 reports as a heat map of squares
async function loadHeat() {
  const ask = ++heatAsk;
  heatAt = Date.now();
  const since = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 19);
  const q = new URLSearchParams({$select: 'latitude,longitude,complaint_type', $limit: '20000',
    $where: `created_date > '${since}' AND latitude IS NOT NULL AND complaint_type in (${T311.map(t => `'${t}'`).join(',')})`});
  try {
    const rows = await getJson(`${SOCRATA}fhrw-4uyv.json?${q}`, 25000);
    if (ask !== heatAsk) return;
    const cells = new Map();
    for (const r of Array.isArray(rows) ? rows : []) {
      const la = +r.latitude, lo = +r.longitude;
      if (!(la > 40.4 && la < 41 && lo > -74.3 && lo < -73.6)) continue;
      const k = `${Math.floor(la / .003)},${Math.floor(lo / .004)}`;
      const c = cells.get(k) || {n: 0, t: {}};
      c.n++; c.t[r.complaint_type] = (c.t[r.complaint_type] || 0) + 1;
      cells.set(k, c);
    }
    heat.clearLayers();
    const top = Math.max(1, ...[...cells.values()].map(c => c.n));
    for (const [k, c] of cells) {
      const [y, x] = k.split(',').map(Number), f = Math.sqrt(c.n / top);
      const kinds = Object.entries(c.t).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, n]) => `${esc(t)} ${n}`).join('<br>');
      L.rectangle([[y * .003, x * .004], [(y + 1) * .003, (x + 1) * .004]], {renderer: canvas, pane: 'heat', stroke: false, fillColor: f > .6 ? '#8a2e1f' : f > .3 ? '#c4581c' : '#e0a030',
        fillOpacity: .15 + .5 * f}).bindTooltip(`<b>${c.n} report${c.n > 1 ? 's' : ''}</b><br>${kinds}`, {sticky: true}).addTo(heat);
    }
    if (!on('alerts')) note(cells.size ? '311 street reports from the last 3 days (the city posts them about a day late).' : 'No recent 311 reports.');
  } catch {
    if (ask === heatAsk) note('Couldn’t load 311 reports.');
  }
}

// ---------------------------------------------------------------- street closures (zoomed in only)
// NYC DOT's full street closures for construction: whole blocks as dashed orange lines, intersections as red squares.
let workTimer = null, workArea = null, workDay = ''; // workArea: the part of the map the closures on screen were fetched for
function loadWork() {
  clearTimeout(workTimer);
  workTimer = setTimeout(async () => {
    const ask = ++workAsk;
    if (!on('work')) return;
    if (map.getZoom() < WORK_ZOOM) { work.clearLayers(); workArea = null; note('Zoom in to see street closures.'); return; }
    // Asked for half a screen past each edge, so small moves are already covered and nothing is fetched or redrawn.
    const today = new Date().toISOString().slice(0, 10);
    if (workArea && workDay === today && workArea.contains(map.getBounds())) return;
    const b = map.getBounds().pad(.5), w = b.getWest(), e = b.getEast(), so = b.getSouth(), n = b.getNorth();
    // intersects, not within_box: within_box only finds closures lying wholly on screen
    const q = new URLSearchParams({$limit: '1500',
      $where: `intersects(the_geom, 'POLYGON((${w} ${so}, ${e} ${so}, ${e} ${n}, ${w} ${n}, ${w} ${so}))') AND work_start_date <= '${today}T23:59:59' AND work_end_date >= '${today}T00:00:00'`});
    try {
      const [rows, corners] = await Promise.all([getJson(`${SOCRATA}i6b5-j7bu.json?${q}`), getJson(`${SOCRATA}478a-yykk.json?${q}`).catch(() => [])]);
      if (ask !== workAsk) return;
      work.clearLayers();
      workArea = rows.length < 1500 ? b : null; workDay = today; // a full page may have missed some, so it's asked again
      for (const r of Array.isArray(corners) ? corners : []) {
        const [lo, la] = r.the_geom?.coordinates || [];
        if (!Number.isFinite(la)) continue;
        const until = r.work_end_date ? new Date(r.work_end_date).toLocaleDateString('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'}) : '';
        L.circleMarker([la, lo], {renderer: svg, pane: 'work', radius: 7, color: '#8a2e1f', weight: 2, fillColor: '#d93025', fillOpacity: .7, className: 'closedcorner'})
          .bindTooltip(`<b>Intersection closed</b><br>${esc(title(r.onstreetname))} at ${esc(title(r.fromstreetname))}<br>${esc(title(r.purpose || 'Street work'))}${until ? `<br>until ${until}` : ''}`, {sticky: true})
          .addTo(work);
      }
      for (const r of Array.isArray(rows) ? rows : []) {
        const lines = (r.the_geom?.coordinates || []).map(l => l.map(([lo, la]) => [la, lo]));
        if (!lines.length) continue;
        const until = r.work_end_date ? new Date(r.work_end_date).toLocaleDateString('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'}) : '';
        L.polyline(lines, {renderer: svg, pane: 'work', color: '#d9731a', weight: 6, opacity: .8, lineCap: 'butt', dashArray: '8 5', className: 'workzone'})
          .bindTooltip(`<b>Closed: ${esc(title(r.onstreetname))}</b> ${esc(title(r.fromstreetname))} → ${esc(title(r.tostreetname))}<br>${esc(title(r.purpose || 'Street work'))}${until ? `<br>until ${until}` : ''}`, {sticky: true})
          .addTo(work);
      }
      if (!on('alerts')) note(rows.length || corners.length ? '' : 'No street closures here today.');
    } catch {
      if (ask === workAsk) note('Couldn’t load street closures.');
    }
  }, 300);
}
const title = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/\b[a-z]/g, c => c.toUpperCase());

document.addEventListener('visibilitychange', () => { if (!document.hidden && map && on('alerts') && Date.now() - (updated || 0) > POLL_MS) refresh(); });
// For the Smart wall: what's active now (fetched if the map hasn't asked lately; the map repaints on its own next
// refresh), and each saved route's line (planned once and kept, the same lines the commute bar checks).
async function now() {
  if (Date.now() - (updated || 0) > POLL_MS) {
    try {
      const d = await getJson(RELAY + '/now');
      items = Array.isArray(d.items) ? d.items.filter(i => Number.isFinite(i.lat) && Number.isFinite(i.lng)) : [];
      sources = d.sources || {}; updated = d.updated || Date.now(); failed = false;
    } catch { failed = true; }
  }
  return items.map(i => ({...i, label: `${ICON[i.kind] || ICON.other} ${KIND[i.kind] || 'Alert'}`}));
}
async function routeLines() {
  const out = [];
  let planned = false;
  for (const r of state.routes.filter(r => state.byId.has(r.to))) {
    const k = routeKey(r);
    if (!A.paths[k]) { try { A.paths[k] = simplify((await planRoute(r.from, state.byId.get(r.to))).coords); planned = true; } catch {} }
    if (A.paths[k]) out.push({name: r.name, line: A.paths[k]});
  }
  if (planned) keep();
  return out;
}
return {attach, apply, refresh, now, routeLines, routesChanged: () => { routesAt = ''; if (map && on('alerts')) refresh(); }};
};
