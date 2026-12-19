// Street facts from NYC's Street Centerline (CSCL) on NYC Open Data:
//   - the viewer's street line: "Looking south on 7 Ave · one-way southbound · 25 mph"
//   - tap a street on the map (zoomed in to street level) for its name, direction, speed limit and lanes
// TRAFDIR is relative to the order of a segment's points: FT runs first point -> last, TF the other way, TW is two-way.
// index.html passes in what it shares.
window.NYC_STREETS = ({$, esc, state}) => {
const API = 'https://data.cityofnewyork.us/resource/inkn-q76z.json';
const TAP_ZOOM = 16, NEAR_M = 35, FIT_DEG = 25;
const FIELDS = 'physicalid,stname_label,trafdir,posted_speed,number_travel_lanes,number_park_lanes,bike_lane,the_geom';

const M_LAT = 111320;
const box = (lat, lng, m) => {
  const dy = m / M_LAT, dx = dy / Math.cos(lat * Math.PI / 180), w = lng - dx, e = lng + dx, s = lat - dy, n = lat + dy;
  return `intersects(the_geom, 'POLYGON((${w} ${s}, ${e} ${s}, ${e} ${n}, ${w} ${n}, ${w} ${s}))')`;
};
let restUntil = 0; // after a failed ask, wait 5 minutes before asking again, so an outage isn't asked about on every camera
async function near(lat, lng, m) {
  if (Date.now() < restUntil) throw new Error('resting');
  const q = new URLSearchParams({$select: FIELDS, $limit: '200', $where: `${box(lat, lng, m)} AND trafdir != 'NV'`});
  try {
    const r = await fetch(`${API}?${q}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const rows = await r.json();
    return Array.isArray(rows) ? rows : [];
  } catch (e) { restUntil = Date.now() + 5 * 60e3; throw e; }
}
const adiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
// For each segment: its closest piece to the point, how far that is in metres, and the piece's bearing along the points.
function closest(rows, lat, lng) {
  const k = M_LAT * Math.cos(lat * Math.PI / 180), out = [];
  for (const r of rows) {
    const g = r.the_geom, parts = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
    let best = null;
    for (const p of parts) for (let i = 1; i < p.length; i++) {
      const ax = (p[i - 1][0] - lng) * k, ay = (p[i - 1][1] - lat) * M_LAT, bx = (p[i][0] - lng) * k, by = (p[i][1] - lat) * M_LAT;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      if (l2 < 4) continue; // under 2 m: too short for an angle
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)), d = Math.hypot(ax + t * dx, ay + t * dy);
      if (!best || d < best.d) best = {d, along: (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360};
    }
    if (best) out.push({r, ...best});
  }
  return out.sort((a, b) => a.d - b.d);
}
// Four ways only, the way New Yorkers say it: Manhattan's avenues run "north" though they point 29° east of it.
const compass = deg => ['north', 'east', 'south', 'west'][Math.round(deg / 90) % 4];
const bound = deg => compass(deg) + 'bound';
const title = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/\b[a-z]/g, c => c.toUpperCase())
  .replace(/\b(\d+)(St|Nd|Rd|Th)\b/g, (m, n, x) => n + x.toLowerCase());
// Which way traffic goes on a segment, as a bearing (null when two-way or unknown).
const traffic = s => s.r.trafdir === 'FT' ? s.along : s.r.trafdir === 'TF' ? (s.along + 180) % 360 : null;
const facts = s => {
  const out = [], t = traffic(s), mph = parseInt(s.r.posted_speed);
  out.push(t === null ? (s.r.trafdir === 'TW' ? 'two-way' : '') : `one-way ${bound(t)}`);
  if (mph > 0) out.push(`${mph} mph`);
  return out.filter(Boolean);
};

// ---- the viewer's street line ----
const lineCache = new Map(); // camera id -> text ('' when nothing fits)
async function viewerLine(c, facing) {
  const el = $('#vstreet');
  el.hidden = true;
  if (facing === undefined || c.kind === 'stream') return;
  let text = lineCache.get(c.id);
  if (text === undefined) {
    try {
      const segs = closest(await near(c.lat, c.lng, NEAR_M), c.lat, c.lng).filter(s => s.d <= NEAR_M);
      // the street the camera looks along: the nearest whose line is within 25° of the way it faces
      const s = segs.find(s => adiff(s.along, facing) <= FIT_DEG || adiff(s.along, facing + 180) <= FIT_DEG);
      text = s ? [`Looking ${compass(facing)} on ${title(s.r.stname_label)}`, ...facts(s)].join(' · ') : '';
      lineCache.set(c.id, text);
    } catch { return; } // the city's data is unreachable: no line this time
  }
  if (state.open?.id !== c.id || !text) return;
  el.textContent = text;
  el.hidden = false;
}

// ---- tap a street on the map ----
let map = null, popupAt = 0, ask = 0;
function attach(m) {
  map = m;
  map.on('popupopen popupclose', () => { popupAt = Date.now(); });
  map.on('click', e => {
    const at = Date.now();
    // wait a moment: a tap on a pin, a stop or a train opens its own thing, and a tap that closes a pop-up is just that
    setTimeout(() => { if (popupAt < at - 400 && !state.open && map.getZoom() >= TAP_ZOOM) tap(e.latlng); }, 60);
  });
}
async function tap(ll) {
  const me = ++ask;
  try {
    const s = closest(await near(ll.lat, ll.lng, 20), ll.lat, ll.lng)[0];
    if (me !== ask || !s || s.d > 20) return;
    const lanes = parseInt(s.r.number_travel_lanes), park = parseInt(s.r.number_park_lanes);
    const rows = [...facts(s).map(f => f[0].toUpperCase() + f.slice(1)),
      lanes > 0 ? `${lanes} travel lane${lanes > 1 ? 's' : ''}${park > 0 ? `, ${park} parking` : ''}` : '',
      s.r.bike_lane ? 'Bike lane' : ''].filter(Boolean);
    L.popup({minWidth: 160, className: 'streetpop'}).setLatLng(ll)
      .setContent(`<div class="subpop"><h2>${esc(title(s.r.stname_label))}</h2><p>${rows.map(esc).join('<br>')}</p></div>`).openOn(map);
  } catch { /* unreachable: nothing to show */ }
}

return {attach, viewerLine, near, closest, title};
};
