// One-way streets on the map: small arrows along every one-way street, pointing the way traffic goes, once the map is
// zoomed in to street level. From NYC's Street Centerline (CSCL) on NYC Open Data, fetched for the part of the map on
// screen. Its TRAFDIR field is relative to the order of the segment's points, not a compass direction:
//   FT  one-way, traffic goes from the first point to the last      TF  one-way, from the last point to the first
//   TW  two-way (no arrows)                                         NV  not for vehicles (no arrows)
// They're part of the map, always on (no switch). index.html passes in what it shares.
window.NYC_ONEWAY = ({state}) => {
const API = 'https://data.cityofnewyork.us/resource/inkn-q76z.json';
const ZOOM = 16, GAP_PX = 110, MIN_PX = 26, MAX_KEPT = 20000;
const INK = '#3b3830';
let map = null, layer = null, svg = null, timer = null, ask = 0;
const segs = new Map();  // physicalid -> {lines: [[[lat, lng], …], …]} in the direction traffic goes
const done = [];         // boxes already fetched: [s, w, n, e]

function attach(m) {
  map = m;
  map.createPane('oneway').style.zIndex = 336; // over the base map, the speed lines and work zones, under the cones and pins
  svg = L.svg({pane: 'oneway'});
  layer = L.layerGroup().addTo(map);
  map.on('moveend', () => { if (on()) load(); });
  map.on('zoomend', draw);
  apply();
}
const on = () => true; // always part of the map
function apply() {
  if (!map) return;
  if (on()) { load(); draw(); } else { ask++; layer.clearLayers(); }
}

// Fetches the one-way segments in view (a little past the edges), unless that box was fetched already.
function load() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (!on() || map.getZoom() < ZOOM) return;
    const b = map.getBounds().pad(.25), s = b.getSouth(), w = b.getWest(), n = b.getNorth(), e = b.getEast();
    if (done.some(([S, W, N, E]) => s >= S && w >= W && n <= N && e <= E)) return draw();
    const me = ++ask;
    const q = new URLSearchParams({$select: 'physicalid,trafdir,the_geom', $limit: '8000',
      // intersects, not within_box: within_box only finds segments lying wholly inside the box, which loses the long ones
      $where: `trafdir in ('FT','TF') AND intersects(the_geom, 'POLYGON((${w} ${s}, ${e} ${s}, ${e} ${n}, ${w} ${n}, ${w} ${s}))')`});
    try {
      const r = await fetch(`${API}?${q}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const rows = await r.json();
      if (me !== ask) return;
      if (segs.size > MAX_KEPT) { segs.clear(); done.length = 0; }
      for (const row of Array.isArray(rows) ? rows : []) {
        const g = row.the_geom, parts = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
        const lines = parts.map(p => p.map(([lng, lat]) => [lat, lng])).filter(p => p.length > 1);
        if (!lines.length) continue;
        if (row.trafdir === 'TF') { lines.reverse(); for (const l of lines) l.reverse(); }
        let s = 90, w = 180, n = -90, e = -180; // its bounding box, so drawing can skip segments off screen
        for (const l of lines) for (const [lat, lng] of l) { if (lat < s) s = lat; if (lat > n) n = lat; if (lng < w) w = lng; if (lng > e) e = lng; }
        segs.set(row.physicalid, {lines, box: [s, w, n, e]});
      }
      if (rows.length < 8000) done.push([s, w, n, e]); // a full page may have missed some, so that box is asked again
      draw();
    } catch { /* no arrows this time; the next move tries again */ }
  }, 300);
}

// Chevrons along each segment every ~110 screen pixels (one in the middle of a short block), worked out in pixels
// so they stay the same size at every zoom. All of them are one see-through, untappable path.
function draw() {
  if (!map) return;
  layer.clearLayers();
  if (!on() || map.getZoom() < ZOOM || !segs.size) return;
  const z = map.getZoom(), size = z >= 17 ? 5.5 : 4.5, view = map.getBounds().pad(.1), out = [];
  const S = view.getSouth(), W = view.getWest(), N = view.getNorth(), E = view.getEast();
  // Only segments that reach the view are worked out (the cache can hold thousands from earlier places).
  for (const {lines, box: [s, w, n, e]} of segs.values()) if (n >= S && s <= N && e >= W && w <= E) for (const line of lines) {
    const pts = line.map(p => map.project(p, z));
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += pts[i].distanceTo(pts[i - 1]);
    if (len < MIN_PX) continue;
    const count = Math.max(1, Math.floor(len / GAP_PX));
    for (let k = 0; k < count; k++) {
      let want = len * (k + .5) / count;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], d = a.distanceTo(b);
        if (want > d && i < pts.length - 1) { want -= d; continue; }
        const ux = (b.x - a.x) / (d || 1), uy = (b.y - a.y) / (d || 1), t = Math.min(1, want / (d || 1));
        const tip = L.point(a.x + (b.x - a.x) * t + ux * size / 2, a.y + (b.y - a.y) * t + uy * size / 2);
        const back = L.point(tip.x - ux * size * 1.5, tip.y - uy * size * 1.5);
        const at = map.unproject(tip, z);
        if (!view.contains(at)) break;
        const wx = -uy * size * .8, wy = ux * size * .8;
        out.push([map.unproject(back.add(L.point(wx, wy)), z), at, map.unproject(back.subtract(L.point(wx, wy)), z)]);
        break;
      }
    }
  }
  if (out.length) L.polyline(out, {renderer: svg, color: INK, weight: 1.6, opacity: .55, lineCap: 'round', lineJoin: 'round',
    interactive: false, className: 'oneway'}).addTo(layer);
}

return {attach, apply, count: () => segs.size};
};
