// Bus lanes and truck routes on the map, each with its own switch, from NYC Open Data, fetched for the map on screen
// once zoomed in (zoom 13 and up):
//   Bus lanes     NYC DOT's bus lanes on local streets (ycrg-ses3): red lines; tap for their hours and days
//   Truck routes  NYC DOT's truck route network (jjja-shxy): solid for through routes, dashed for local ones
// index.html passes in what it shares and adds the switches.
window.NYC_LANES = ({esc, state}) => {
const API = 'https://data.cityofnewyork.us/resource/';
const ZOOM = 13;
const KINDS = {
  bus: {id: 'ycrg-ses3', select: 'street,facility,hours,days,lane_type1,lane_type,sbs_route1,the_geom'},
  truck: {id: 'jjja-shxy', select: 'street,routetype,restrictio,the_geom'},
};
const title = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/\b[a-z]/g, c => c.toUpperCase());
let map = null, timer = null;
const layers = {}, asks = {bus: 0, truck: 0};

function attach(m) {
  map = m;
  for (const k of Object.keys(KINDS)) layers[k] = L.layerGroup().addTo(map);
  map.on('moveend', () => load());
  apply();
}
const on = k => !!state.layers[k];
function apply() {
  if (!map) return;
  for (const k of Object.keys(KINDS)) if (!on(k)) { asks[k]++; layers[k].clearLayers(); }
  load();
}
function lines(g) {
  const parts = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
  return parts.map(p => p.map(([lng, lat]) => [lat, lng])).filter(p => p.length > 1);
}
function style(k, r) {
  if (k === 'bus') return {color: '#c62828', weight: 5, opacity: .6, lineCap: 'butt', className: 'buslane'};
  const local = r.routetype !== 'Through';
  return {color: '#5a3d1e', weight: local ? 3 : 4, opacity: .75, dashArray: local ? '7 5' : null, lineCap: 'butt', className: 'truckroute'};
}
function tip(k, r) {
  if (k === 'bus') {
    const what = [r.lane_type1 || 'Bus lane', r.lane_type].filter(Boolean).join(', ');
    const when = [r.hours, r.days].filter(Boolean).join(' · ');
    return `<b>${esc(what)}</b><br>${esc(title(r.facility || r.street))}${r.sbs_route1 && r.sbs_route1 !== '0' ? ` · ${esc(r.sbs_route1)}` : ''}${when ? `<br>${esc(when)}` : ''}`;
  }
  return `<b>${esc(r.routetype || 'Truck')} truck route</b><br>${esc(title(r.street))}${r.restrictio ? `<br>${esc(r.restrictio)}` : ''}`;
}
function load() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const want = Object.keys(KINDS).filter(on);
    if (!want.length) return;
    if (map.getZoom() < ZOOM) { for (const k of want) layers[k].clearLayers(); return; }
    const b = map.getBounds().pad(.2), w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth();
    for (const k of want) fetchKind(k, `intersects(the_geom, 'POLYGON((${w} ${s}, ${e} ${s}, ${e} ${n}, ${w} ${n}, ${w} ${s}))')`);
  }, 300);
}
async function fetchKind(k, where) {
  const me = ++asks[k], q = new URLSearchParams({$select: KINDS[k].select, $limit: '5000', $where: where});
  try {
    const r = await fetch(`${API}${KINDS[k].id}.json?${q}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const rows = await r.json();
    if (me !== asks[k] || !on(k)) return;
    layers[k].clearLayers();
    for (const row of Array.isArray(rows) ? rows : []) {
      const ls = lines(row.the_geom);
      // drawn on the map's own canvas, under the camera pins (bringToBack), so a tap or hover reaches them: a separate
      // layer under that canvas would never get one
      if (ls.length) L.polyline(ls, style(k, row)).bindTooltip(tip(k, row), {sticky: true}).addTo(layers[k]).bringToBack();
    }
  } catch { /* unreachable: leave what's drawn; the next move tries again */ }
}
return {attach, apply};
};
