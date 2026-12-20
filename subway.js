// The subway part of the app: station boards, alerts, station search, and the map's stops, lines and moving trains.
// Data comes from the Subway Board Worker, which reads the MTA's live feeds. index.html passes in what it shares.
window.NYC_SUBWAY = ({$, esc, words, state, miles, frame, openViewer, squareMarker, onLayer}) => {
const RELAY = 'https://winter-wood-6781.nyc-cams-pukt.workers.dev';
const INK = '#3b3830', PAPER = '#ffffff';
// The MTA's line colours, deepened a little where white lettering on them was hard to read: [background, lettering]
const COLORS = [['123', '#c4281c', PAPER], ['456', '#00753a', PAPER], ['7', '#9a2b90', PAPER], ['ACE', '#0039a6', PAPER], ['BDFM', '#b34a08', PAPER],
  ['G', '#78c850', INK], ['JZ', '#83552a', PAPER], ['L', '#b4b5b3', INK], ['NQRW', '#f0bc1c', INK], ['S', '#66676a', PAPER]];
const COL = {SIR: ['#0039a6', PAPER]};
for (const [lines, bg, fg] of COLORS) for (const l of lines) COL[l] = [bg, fg];
const LINES = [...'1234567ACEBDFMGJZLNQRWS', 'SIR'];
const KEY = 'nyc-subway';
const BOARD_MS = 20000, TRAIN_MS = 15000, EDGE_MS = 300000, TICK_MS = 5000;
const NEAR_MILES = 0.5, NEAR_CAMS = 3;
// From street level stops and trains wear tappable name labels, and on a touch screen a stop answers a tap a little
// outside its square (the trains' larger tap area is in the CSS).
const LABEL_ZOOM = 17, TAP_SLACK = matchMedia('(pointer: coarse)').matches ? 10 : 3;
function tapLabel(marker, html, cls, onTap, side = 'right') {
  marker.bindTooltip(html, {permanent: true, direction: side, offset: [side === 'left' ? -10 : 10, 0], interactive: true, className: cls});
  const el = marker.getTooltip().getElement?.();
  const hook = e => {
    L.DomEvent.on(e, 'click', ev => { L.DomEvent.stop(ev); onTap(); });
    // A gliding train moves its label every frame, and Leaflet measures the label each time it moves it, which makes
    // the browser lay out the page again for every train on every frame. The text never changes, so the size is
    // measured once and remembered.
    if (cls === 'trainlabel' && e.isConnected) {
      const w = e.offsetWidth, h = e.offsetHeight;
      Object.defineProperties(e, {offsetWidth: {get: () => w}, offsetHeight: {get: () => h}});
    }
  };
  if (el) hook(el); else marker.once('tooltipopen', t => hook(t.tooltip.getElement()));
}

const mem = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const S = {
  // saved stations: {id, name}; two to start with, as on the old board
  boards: Array.isArray(mem.boards) ? mem.boards.filter(b => b && b.id && b.name) : [{id: 'L08', name: 'Bedford Av (Brooklyn)'}, {id: '635', name: '14 St-Union Sq (Manhattan)'}],
  lines: Array.isArray(mem.lines) ? mem.lines.filter(l => COL[l]) : [], // empty: every line
  layer: mem.layer === true,
};
function save() { try { localStorage.setItem(KEY, JSON.stringify({boards: S.boards, lines: S.lines, layer: S.layer})); } catch {} }

let q = '', stations = null, byId = new Map(), alerts = [], failed = false;
const times = new Map(); // station id -> {up, down, lines}
const shown = l => !S.lines.length || S.lines.includes(l);
const badge = l => `<span class="ln" style="background:${COL[l]?.[0] || INK};color:${COL[l]?.[1] || PAPER}">${esc(l === 'SIR' ? 'SI' : l)}</span>`;
const badges = ls => `<span class="lns">${ls.map(badge).join('')}</span>`;
const plain = name => name.replace(/ \([^)]*\)$/, '');
const area = name => name.match(/\(([^)]*)\)$/)?.[1] || '';
// direction headings: [northbound, southbound]
const ways = ls => (ls?.length === 1 && ls[0] === 'SIR' ? ['To St George', 'To Tottenville'] : ['Uptown · Bronx · Queens', 'Downtown · Brooklyn']);
const isSaved = id => S.boards.some(b => b.id === id);

async function api(path) {
  const stop = new AbortController(), timeout = setTimeout(() => stop.abort(), 12000);
  try {
    const r = await fetch(RELAY + path, {signal: stop.signal});
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(timeout); }
}
let stationsLoading = null;
function loadStations() {
  if (stations) return Promise.resolve(stations);
  return stationsLoading ||= api('/stops').then(list => {
    for (const s of list) { s.lng = s.lon; s.all ||= s.lines; s.key = words(s.name); }
    byId = new Map(list.map(s => [s.id, s]));
    return stations = list;
  }).finally(() => { stationsLoading = null; });
}
// One entry per name in a station complex (Union Sq is three platforms); the saved one wins, so its star shows.
function places() {
  const by = new Map();
  for (const s of stations || []) {
    const k = `${s.cx || s.id}|${s.name}`;
    if (!by.has(k) || isSaved(s.id)) by.set(k, s);
  }
  return [...by.values()];
}

// ---- boards ----
const minutes = t => (t.at * 1000 - Date.now()) / 60000;
function rows(list, most = 5) {
  const first = new Set();
  const out = list.filter(t => shown(t.line) && minutes(t) > -0.5).filter((t, i) => { // the next few, and the next of every other line
    const isFirst = !first.has(t.line);
    first.add(t.line);
    return i < most || isFirst;
  });
  if (!out.length) return '<li class="none">No trains listed</li>';
  return out.map(t => {
    const m = Math.floor(minutes(t));
    return `<li${m <= 2 ? ' class="soon"' : ''}>${badge(t.line)}<span class="dest">${esc(t.dest || '')}</span><b>${m < 1 ? 'Now' : `${m}<small> min</small>`}</b></li>`;
  }).join('');
}
function camsNear(s) {
  if (!s) return [];
  return state.cams.filter(c => c.kind !== 'stream').map(c => [miles(s, c), c]).filter(([d]) => d <= NEAR_MILES)
    .sort((a, b) => a[0] - b[0]).slice(0, NEAR_CAMS).map(([, c]) => c);
}
function boardHtml(b) {
  return `<article class="board" data-stop="${esc(b.id)}">
<div class="bhead"><h2>${esc(plain(b.name))}</h2><small>${esc(area(b.name))}</small><button type="button" class="star" data-star="${esc(b.id)}" aria-pressed="true" aria-label="Remove ${esc(plain(b.name))}">★</button></div>
<div class="blines"></div>
<div class="cols"><section><h3></h3><ul data-dir="up"><li class="none">Connecting…</li></ul></section>
<section><h3></h3><ul data-dir="down"><li class="none">Connecting…</li></ul></section></div>
<div class="near" hidden></div></article>`;
}
let built = null;
function buildBoards() {
  const key = S.boards.map(b => b.id).join();
  if (key === built) return;
  built = key;
  $('#boards').innerHTML = S.boards.map(boardHtml).join('') ||
    '<p class="bempty">No stations yet. Tap Search, then tap any station to save it here.</p>';
}
function paintBoards() {
  buildBoards();
  for (const el of $('#boards').querySelectorAll('.board')) {
    const id = el.dataset.stop, t = times.get(id), s = byId.get(id);
    const lines = (t?.lines?.length ? t.lines : s?.all || []).filter(shown);
    el.querySelector('.blines').innerHTML = badges(lines);
    el.querySelectorAll('.cols h3').forEach((h, i) => { h.textContent = ways(t?.lines || s?.all)[i]; });
    if (t) for (const dir of ['up', 'down']) el.querySelector(`[data-dir=${dir}]`).innerHTML = rows(t[dir]);
    const near = el.querySelector('.near');
    if (s && !near.childElementCount) {
      const cams = camsNear(s);
      near.hidden = !cams.length;
      near.innerHTML = '<h3>Cameras nearby</h3><div class="strip">' + cams.map(c => `<figure><button type="button" class="shot" data-cam="${esc(c.id)}" aria-label="Watch ${esc(c.name)}"><span class="note">Loading…</span></button><figcaption>${esc(c.name)}</figcaption></figure>`).join('') + '</div>';
    }
  }
  $('#subnote').hidden = !failed;
  pictures();
}
// nearby pictures follow the Refresh setting (every 5 s at most), only for boards on screen
function pictures() {
  if (document.hidden || state.open || state.view !== 'subway') return;
  for (const shot of $('#boards').querySelectorAll('.shot')) {
    const r = shot.getBoundingClientRect(), every = state.rate * 1000;
    if (!r.width || r.bottom < -200 || r.top > innerHeight + 200) continue;
    if (shot._t && (!every || Date.now() - shot._t < every)) continue;
    shot._t = Date.now();
    frame(shot, shot.dataset.cam, ok => {
      shot.classList.toggle('ok', ok);
      shot.classList.toggle('off', !ok);
      if (!ok) shot.querySelector('.note').textContent = 'No signal';
    });
  }
}
let boardsAt = 0, asked = 0;
async function refreshBoards() {
  boardsAt = Date.now();
  const turn = ++asked;
  const got = await Promise.allSettled([
    loadStations(),
    ...S.boards.map(b => api(`/arrivals?stop=${encodeURIComponent(b.id)}`).then(t => times.set(b.id, t))),
  ]);
  const lines = S.lines.length ? S.lines : [...new Set(S.boards.flatMap(b => times.get(b.id)?.lines || []))];
  const news = await api(`/alerts?lines=${encodeURIComponent(lines.join())}`).catch(() => null);
  if (turn !== asked) return; // a newer refresh took over
  if (news) alerts = news;
  failed = !news || got.some(g => g.status === 'rejected');
  if (state.view !== 'subway') return;
  paintBoards();
  paintAlerts();
  paintList();
}

// ---- alerts: one line at a time, the whole list when opened ----
let turnAlert = 0;
const alertHtml = text => esc(text).replace(/\[([^\]]+?)(?: icon)?\]/g, (m, l) => (l === 'SI' ? badge('SIR') : COL[l] ? badge(l) : l));
function paintAlerts() {
  const box = $('#alerts');
  box.hidden = !alerts.length || !S.boards.length;
  if (box.hidden) return;
  $('#alertcount').textContent = alerts.length;
  $('#alerttext').innerHTML = alertHtml(alerts[turnAlert % alerts.length].text);
  if (!box.open) $('#alertlist').innerHTML = alerts.map(a => `<li>${alertHtml(a.text)}</li>`).join('');
}
setInterval(() => { if (state.view === 'subway' && !document.hidden) { turnAlert++; paintAlerts(); } }, 8000);

// ---- station search: every stop, narrowed by name, line or distance ----
const searching = () => state.view === 'subway' && !$('#searchPanel').hidden;
function paintList() {
  const on = searching();
  $('#stations').hidden = !on;
  $('#boards').hidden = on;
  if (on) $('#alerts').hidden = true;
  if (!on) return;
  if (!stations) { $('#stations').innerHTML = `<p class="bempty">${failed ? 'Couldn’t load the stations. Trying again shortly.' : 'Loading stations…'}</p>`; return; }
  const want = words(q);
  const list = places().filter(s => s.all.some(shown) && want.every(w => s.key.some(k => k.startsWith(w))));
  if (state.here) list.sort((a, b) => miles(state.here, a) - miles(state.here, b));
  $('#stations').innerHTML = `<p id="stationcount">${list.length} station${list.length === 1 ? '' : 's'} · tap one to save it</p>` + list.map(s => {
    const d = state.here ? miles(state.here, s) : null;
    return `<button type="button" class="stop" data-star="${esc(s.id)}" aria-pressed="${isSaved(s.id)}"><span class="star-ico" aria-hidden="true">${isSaved(s.id) ? '★' : '☆'}</span><span class="sname">${esc(plain(s.name))} <small>${esc(area(s.name))}${d == null ? '' : ` · ${d < 10 ? d.toFixed(1) : Math.round(d)} mi`}</small></span>${badges(s.all)}</button>`;
  }).join('');
}
function toggle(id) {
  const i = S.boards.findIndex(b => b.id === id);
  if (i >= 0) S.boards.splice(i, 1);
  else if (byId.has(id)) S.boards.push({id, name: byId.get(id).name});
  save();
  boardsAt = 0; // the new station's times come with the next refresh, straight away
}
function paintLineChips() {
  const box = $('#lineChips');
  box.hidden = !(state.view === 'subway' || (state.view === 'map' && S.layer));
  box.innerHTML = `<button type="button" class="plain" data-line="" aria-pressed="${!S.lines.length}"><span>All lines</span></button>` +
    LINES.map(l => `<button type="button" data-line="${l}" aria-pressed="${S.lines.includes(l)}" aria-label="${l === 'SIR' ? 'Staten Island Railway' : `${l} train`}">${badge(l)}</button>`).join('');
}

// ---- map: lines, stops and moving trains ----
let map = null, lineLayer = null, stopLayer = null, trainLayer = null, lineSvg = null, stopSvg = null, switchBtn = null;
let stopArea = null, trainArea = null; // the part of the map that stops and trains are drawn for
let trains = [], trainsAt = 0, loadedAt = 0, edgesAt = 0, track = null, marks = [], openTrain = false, popup = null;
const edges = {};
function attach(m) {
  map = m;
  for (const [pane, z] of [['sublines', 340], ['substops', 420], ['subtrains', 610]]) map.createPane(pane).style.zIndex = z; // lines under the camera pins, stops and trains over them
  lineSvg = L.svg({pane: 'sublines'});
  stopSvg = L.svg({pane: 'substops'});
  lineLayer = L.layerGroup();
  stopLayer = L.layerGroup();
  trainLayer = L.layerGroup();
  const control = L.control({position: 'topright'});
  control.onAdd = () => {
    switchBtn = Object.assign(document.createElement('button'), {type: 'button', id: 'sublayer', className: 'tool', textContent: 'Subway'});
    L.DomEvent.disableClickPropagation(switchBtn);
    switchBtn.addEventListener('click', () => { S.layer = !S.layer; save(); drawLayer(); onLayer(); });
    return switchBtn;
  };
  control.addTo(map);
  map.on('zoomend', () => { if (S.layer) { drawLines(); drawStops(); drawTrains(); far(); } });
  // Stops and trains are drawn only around the part of the map on screen (half a screen past each edge), so a
  // street-level view holds a few dozen of them instead of ~470 stops and ~400 trains with a name label each.
  // A move that leaves that area draws them again for the new place.
  map.on('moveend', () => {
    if (!S.layer || map._animatingZoom) return;
    const view = map.getBounds();
    if (stopArea && !stopArea.contains(view)) drawStops();
    if (trainArea && !trainArea.contains(view) && !openTrain) drawTrains();
  });
  map.on('popupclose', () => { if (openTrain) { openTrain = false; drawTrains(); } });
}
const far = () => map.getContainer().classList.toggle('far', map.getZoom() < 13);
function drawLayer() {
  if (!map) return;
  switchBtn.setAttribute('aria-pressed', S.layer);
  paintLineChips();
  for (const l of [lineLayer, stopLayer, trainLayer]) S.layer ? l.addTo(map) : l.remove();
  if (!S.layer) { map.closePopup(); return; }
  far();
  drawLines();
  drawStops();
  drawTrains();
  if (Date.now() - trainsAt > TRAIN_MS) loadTrains();
}
async function loadTrains() {
  trainsAt = Date.now();
  const withEdges = Date.now() - edgesAt > EDGE_MS;
  try {
    const [, d] = await Promise.all([loadStations(), api('/trains' + (withEdges ? '?edges=1' : ''))]);
    if (!openTrain) { trains = d.trains || []; loadedAt = Date.now(); }
    if (d.edges) { Object.assign(edges, d.edges); edgesAt = Date.now(); track = null; }
    $('#mapnote').hidden = true;
    if (!S.layer) return;
    if (d.edges) { drawLines(); drawStops(); }
    if (!openTrain) drawTrains();
  } catch {
    $('#mapnote').hidden = !S.layer;
  }
}
// Track between neighbouring stops, with the lines that use it. An express hop over skipped stops follows the local
// track when that's about as long, so it doesn't cut a straight line across the map.
function buildTrack() {
  const dist = (a, b) => miles(byId.get(a), byId.get(b)), hops = new Map();
  for (const [line, list] of Object.entries(edges)) for (const e of list) {
    const [a, b] = e.split('>');
    if (a === b || !byId.has(a) || !byId.has(b)) continue;
    const k = a < b ? `${a}>${b}` : `${b}>${a}`;
    if (!hops.has(k)) hops.set(k, new Set());
    hops.get(k).add(line);
  }
  const kept = new Map(), next = new Map();
  const path = (from, to, most) => { // shortest way along the track kept so far, up to `most` miles
    const best = new Map([[from, 0]]), prev = new Map(), open = new Set([from]);
    while (open.size) {
      let at = null;
      for (const n of open) if (at === null || best.get(n) < best.get(at)) at = n;
      open.delete(at);
      if (at === to) { const out = []; for (let n = to; n !== from; n = prev.get(n)) out.push([prev.get(n), n]); return out; }
      for (const [n, d] of next.get(at) || []) {
        const total = best.get(at) + d;
        if (total <= most && total < (best.get(n) ?? Infinity)) { best.set(n, total); prev.set(n, at); open.add(n); }
      }
    }
    return null;
  };
  for (const [k, lines] of [...hops].sort((x, y) => dist(...x[0].split('>')) - dist(...y[0].split('>')))) {
    const [a, b] = k.split('>'), d = dist(a, b), along = path(a, b, d * 1.3);
    if (along) { for (const [x, y] of along) for (const l of lines) kept.get(x < y ? `${x}>${y}` : `${y}>${x}`).add(l); continue; }
    kept.set(k, new Set(lines));
    for (const [x, y] of [[a, b], [b, a]]) { if (!next.has(x)) next.set(x, []); next.get(x).push([y, d]); }
  }
  return kept;
}
// Lines of different colours on the same track run side by side, so the offset is worked out in screen pixels.
function drawLines() {
  lineLayer.clearLayers();
  if (!stations || !edgesAt) return;
  track ||= buildTrack();
  const z = map.getZoom(), wide = z < 13 ? 2 : 4, by = new Map();
  for (const [k, lines] of track) {
    const colors = [...new Set([...lines].filter(shown).map(l => COL[l]?.[0] || INK))].sort();
    const [a, b] = k.split('>').map(id => map.project([byId.get(id).lat, byId.get(id).lng], z));
    const dx = b.x - a.x, dy = b.y - a.y, n = Math.hypot(dx, dy) || 1;
    colors.forEach((c, i) => {
      const o = (i - (colors.length - 1) / 2) * wide, off = L.point(-dy / n * o, dx / n * o);
      if (!by.has(c)) by.set(c, []);
      by.get(c).push([map.unproject(a.add(off), z), map.unproject(b.add(off), z)]);
    });
  }
  for (const [color, segs] of by) L.polyline(segs, {renderer: lineSvg, color, weight: wide, opacity: .9, interactive: false, className: 'subline'}).addTo(lineLayer);
  // lines with a service alert get a see-through red band under them (from the Alerts layer)
  if (trouble.size) {
    const bad = [];
    for (const [k, lines] of track) if ([...lines].some(l => trouble.has(l) && shown(l))) bad.push(k.split('>').map(id => [byId.get(id).lat, byId.get(id).lng]));
    if (bad.length) L.polyline(bad, {renderer: lineSvg, color: '#d93025', weight: wide * 4 + 4, opacity: .3, interactive: false, className: 'subtrouble'}).addTo(lineLayer).bringToBack();
  }
}
let trouble = new Set();
function setTrouble(lines) {
  const next = new Set(lines);
  if ([...next].join() === [...trouble].join()) return;
  trouble = next;
  if (map && S.layer) drawLines();
}
// every line at the saved stations (whole complex), once the station list has loaded
function myLines() {
  const out = new Set();
  for (const b of S.boards) for (const l of byId.get(b.id)?.all || times.get(b.id)?.lines || []) out.add(l);
  return [...out];
}
function drawStops() {
  stopLayer.clearLayers();
  stopArea = null;
  if (!stations) return;
  const z = map.getZoom(), radius = z < 12 ? 2 : z < 14 ? 3 : 5, area = stopArea = map.getBounds().pad(.5);
  for (const s of stations) {
    if (!s.lines.some(shown) || !area.contains([s.lat, s.lng])) continue;
    const mine = isSaved(s.id);
    if (z >= 14) squareMarker([s.lat, s.lng], {renderer: stopSvg, radius: radius + TAP_SLACK, stroke: false, fillOpacity: 0, className: 'subhit'}) // a bigger, invisible square to tap
      .on('click', () => openStop(s)).addTo(stopLayer);
    const m = squareMarker([s.lat, s.lng], {renderer: stopSvg, radius: mine ? radius + 2 : radius, weight: z < 12 ? 1 : 2, color: INK, fillColor: mine ? '#8a2e1f' : '#e4dfca', fillOpacity: 1, className: 'substop'})
      .on('click', () => openStop(s)).addTo(stopLayer);
    if (z >= LABEL_ZOOM) tapLabel(m, esc(plain(s.name)), 'stoplabel', () => openStop(s));
  }
}
async function openStop(s) {
  const box = document.createElement('div');
  box.className = 'subpop';
  const paint = t => {
    box.innerHTML = `<div class="bhead"><h2>${esc(plain(s.name))}</h2><button type="button" class="star" aria-pressed="${isSaved(s.id)}" aria-label="Save ${esc(plain(s.name))}">★</button></div>${badges(s.all)}` +
      (t ? `<h3>${ways(s.all)[0]}</h3><ul>${rows(t.up, 3)}</ul><h3>${ways(s.all)[1]}</h3><ul>${rows(t.down, 3)}</ul>` : `<p>${t === null ? 'Couldn’t load the trains right now.' : 'Loading trains…'}</p>`);
    box.querySelector('.star').onclick = () => { toggle(s.id); drawStops(); paint(t); };
    popup?.update();
  };
  paint();
  popup = L.popup({maxWidth: 280, minWidth: 220, maxHeight: 300}).setLatLng([s.lat, s.lng]).setContent(box).openOn(map);
  const mine = popup, t = await api(`/arrivals?stop=${encodeURIComponent(s.id)}`).catch(() => null);
  if (popup === mine) paint(t);
}
// Where a train is now: at its stop, or part-way from the last one, moved along by the seconds since the data came.
function place(t) {
  const to = byId.get(t.b || t.a), from = byId.get(t.a);
  if (!to) return null;
  if (t.s === 'a' || !from) return [to.lat, to.lng];
  const p = Math.min(.98, t.p + (1 - t.p) * Math.min(1, (Date.now() - loadedAt) / 1000 / Math.max(t.e, 1)));
  return [from.lat + (to.lat - from.lat) * p, from.lng + (to.lng - from.lng) * p];
}
function trainText(t) {
  const a = byId.get(t.a), b = byId.get(t.b), m = Math.max(0, Math.round((t.e - (Date.now() - loadedAt) / 1000) / 60));
  const where = t.s === 'a' ? `At ${plain(a?.name || 'a station')}` : `Next stop ${plain(b?.name || '')}, ${m < 1 ? 'arriving now' : `${m} min`}`;
  return `<div class="subpop"><div class="bhead">${badge(t.r)}<h2>to ${esc(plain(t.to || 'its last stop'))}</h2></div><p>${esc(where)}</p></div>`;
}
// Which way a train is headed, in degrees clockwise from north (null when it can't tell). Between two known stops it's
// the way from one to the next. The feed often names only the stop a train is at or coming to, so then it's the way
// along the line from that stop toward the next one nearer the train's last stop (or into the last stop itself).
const nearby = new Map(); // line -> stop id -> neighbouring stop ids on that line
let nearbyAt = -1;
function neighbours(line, id) {
  if (nearbyAt !== edgesAt) { nearby.clear(); nearbyAt = edgesAt; }
  if (!nearby.has(line)) {
    const m = new Map();
    for (const e of edges[line] || []) {
      const [a, b] = e.split('>');
      if (a === b) continue;
      for (const [x, y] of [[a, b], [b, a]]) { if (!m.has(x)) m.set(x, new Set()); m.get(x).add(y); }
    }
    nearby.set(line, m);
  }
  return [...(nearby.get(line).get(id) || [])].map(n => byId.get(n)).filter(Boolean);
}
const terminals = new Map();
function terminal(t) {
  const k = `${t.r}|${t.to}`;
  if (!terminals.has(k)) terminals.set(k, stations?.find(s => plain(s.name) === t.to && (s.lines.includes(t.r) || s.all.includes(t.r))) || null);
  return terminals.get(k);
}
const bearing = (from, to) => {
  const x = (to.lng - from.lng) * Math.cos(from.lat * Math.PI / 180), y = to.lat - from.lat;
  return x || y ? Math.round(Math.atan2(x, y) * 180 / Math.PI + 360) % 360 : null;
};
function heading(t) {
  const a = byId.get(t.a), b = byId.get(t.b);
  if (t.s !== 'a' && a && b && a !== b) return bearing(a, b);
  const at = t.s === 'a' ? a : b, end = terminal(t);
  if (!at || !end) return null;
  const near = neighbours(t.r, at.id).map(n => [n, miles(n, end)]).sort((x, y) => x[1] - y[1]);
  if (!near.length) return null;
  const here = miles(at, end);
  if (near[0][1] < here) return bearing(at, near[0][0]);               // on toward the next stop
  return here < near.at(-1)[1] ? bearing(near.at(-1)[0], at) : null;   // into the last stop, from the one before
}
function drawTrains() {
  trainLayer.clearLayers();
  marks = [];
  trainArea = null;
  if (!stations) return;
  const area = trainArea = map.getBounds().pad(.5);
  for (const t of trains) {
    const at = shown(t.r) && place(t);
    if (!at || !area.contains(at)) continue;
    const deg = heading(t), arrow = deg === null ? '' : `<i class="hd" style="transform:rotate(${deg}deg)"></i>`;
    const m = L.marker(at, {pane: 'subtrains', keyboard: false, icon: L.divIcon({className: 'train', html: arrow + badge(t.r), iconSize: [20, 20]})})
      .bindPopup(() => trainText(t), {minWidth: 160}).on('popupopen', () => { openTrain = true; }).addTo(trainLayer);
    if (map.getZoom() >= LABEL_ZOOM) tapLabel(m, `to ${esc(plain(t.to || 'its last stop'))}`, 'trainlabel', () => m.openPopup(), 'left'); // trains to the left, so one at a station doesn't cover its name
    marks.push([m, t]);
  }
  glide();
}
// Trains glide: each frame, a train moves to where it is now, once that's half a pixel or more from where it's drawn
// (zoomed out that's every few seconds, at street level a smooth crawl). It stops when the map or layer isn't showing.
let gliding = 0;
function glideFrame() {
  gliding = 0;
  if (document.hidden || state.view !== 'map' || !map || !S.layer || !marks.length) return;
  if (!map._animatingZoom) for (const [m, t] of marks) {
    const at = place(t);
    if (!at) continue;
    const a = map.latLngToLayerPoint(at), b = map.latLngToLayerPoint(m.getLatLng());
    if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) >= .5) m.setLatLng(at);
  }
  glide();
}
function glide() { if (!gliding) gliding = requestAnimationFrame(glideFrame); }

// ---- timing: one tick keeps whichever view is showing fresh ----
function tick() {
  if (document.hidden) return;
  if (state.view === 'subway') {
    if (Date.now() - boardsAt >= BOARD_MS) refreshBoards(); else if (!searching()) paintBoards();
  } else if (state.view === 'map' && map && S.layer) {
    if (Date.now() - trainsAt >= TRAIN_MS) loadTrains(); else glide();
  }
}
setInterval(tick, TICK_MS);
document.addEventListener('visibilitychange', tick);

// Draws the Subway view (index.html calls this whenever the view, a panel, or "Nearest first" changes).
function show() {
  paintLineChips();
  if (state.view !== 'subway') return;
  paintBoards();
  paintAlerts();
  paintList();
  if (Date.now() - boardsAt >= BOARD_MS) refreshBoards();
}
$('#subway').addEventListener('click', e => {
  const star = e.target.closest('[data-star]'), cam = e.target.closest('[data-cam]');
  if (star) { toggle(star.dataset.star); const y = scrollY; show(); scrollTo(0, y); }
  if (cam) openViewer(cam.dataset.cam, [...cam.closest('.strip').querySelectorAll('[data-cam]')].map(b => state.byId.get(b.dataset.cam)));
});
$('#lineChips').addEventListener('click', e => {
  const b = e.target.closest('[data-line]');
  if (!b) return;
  const l = b.dataset.line, x = $('#lineChips').scrollLeft;
  S.lines = !l ? [] : S.lines.includes(l) ? S.lines.filter(v => v !== l) : [...S.lines, l];
  save();
  boardsAt = 0; // alerts follow the lines
  show();
  if (state.view === 'map') drawLayer();
  $('#lineChips').scrollLeft = x;
});
// the saved stations with their places, once the station list has loaded (for the Smart wall)
const savedStations = () => S.boards.map(b => byId.get(b.id)).filter(s => s && Number.isFinite(s.lat) && Number.isFinite(s.lng));
return {show, attach, drawLayer, setTrouble, myLines, loadStations, savedStations, COL, alerts: () => api('/alerts'), crowded: () => S.layer && !!map && map.getZoom() < 14, find: text => { q = text; paintList(); }};
};
