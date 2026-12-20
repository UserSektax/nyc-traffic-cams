// Planes on the map: every aircraft over New York right now, with its own switch (remembered).
// Positions come from the free ADS-B feeds (adsb.lol, adsb.fi as a backup) through the Planes Worker
// (relay/planes-worker.js), every 5 seconds while the switch is on and the map is on screen. Between answers each
// plane keeps moving along its heading at its speed, so they glide instead of jumping. Tap one for its flight,
// airline, where it's flying from and to (adsbdb.com, read straight from the page), height, speed and the
// cameras under it when it's low. index.html passes in what it shares and adds the switch.
window.NYC_PLANES = ({$, esc, state, save, openViewer}) => {
const RELAY = 'https://nyc-planes.nyc-cams-pukt.workers.dev';
const ADSBDB = 'https://api.adsbdb.com/v0/';
const POLL_MS = 5000, STEP_MS = 1000, AHEAD_MAX_S = 20, GONE_MS = 60e3, LABEL_ZOOM = 12, TRAIL_MS = 3 * 60e3;
const KT_MPH = 1.15078, NM_DEG = 1 / 60;
const on = () => !!state.layers.planes;
let map = null, layer = null, trail = null, timer = null, stepper = null, failed = false, asking = false, chosen = null;
const planes = new Map(); // hex -> {p (last report), at (when), marker, path: [[lat, lng, t]]}
const info = new Map();   // callsign or hex -> a promise of what adsbdb.com knows

// ---------------------------------------------------------------- how a plane looks
// colour by height: on the ground gray, low (under 3,000 ft, landing or taking off) red, middle copper, high ink
const shade = p => p.gnd ? '#77705f' : p.alt == null ? '#3b3830' : p.alt < 3000 ? '#8a2e1f' : p.alt < 12000 ? '#a0612a' : '#3b3830';
const HELI_TYPES = /^(H\d{2,3}$|EC\d\d|AS\d{3}|S76|S92|B06|B407|B412|B429|B505|R22|R44|R66|A109|A119|A139|A169|AW\d|MD[56]\d|EN48|BK17|UH\d)/;
const isHeli = p => p.cat === 'A7' || HELI_TYPES.test(p.type || '');
const JET = 'M12 2c.8 0 1.3 1 1.3 2.2v5.3l7.7 4.6v2l-7.7-2.3v4.4l2.2 1.7v1.6L12 20.6l-3.5.9v-1.6l2.2-1.7v-4.4L3 16.1v-2l7.7-4.6V4.2C10.7 3 11.2 2 12 2z';
const HELI = 'M11 3h2v3.2a4 4 0 0 1 2.3 3.6V14a3 3 0 0 1-2 2.8V21h3v1.5H7.7V21h3v-4.2A3 3 0 0 1 8.7 14V9.8A4 4 0 0 1 11 6.2zM3 7.2l.7-1.4L21 10.8l-.7 1.4z';
function icon(p) {
  const heli = isHeli(p), size = p.cat === 'A5' || p.cat === 'A4' ? 30 : p.cat === 'A1' || p.cat === 'A2' || heli ? 20 : 25;
  const turn = Number.isFinite(p.trk) ? p.trk : 0;
  return L.divIcon({className: 'plane' + (chosen === p.hex ? ' chosen' : ''), iconSize: [size, size], iconAnchor: [size / 2, size / 2],
    html: `<svg viewBox="0 0 24 24" width="${size}" height="${size}" style="transform:rotate(${turn}deg)" aria-hidden="true">`
      + `<path d="${heli ? HELI : JET}" fill="${shade(p)}" stroke="#e4dfca" stroke-width="1.1" stroke-linejoin="round"/></svg>`});
}
const feet = n => `${Math.round(n).toLocaleString('en-US')} ft`;
const height = p => p.gnd ? 'on the ground' : p.alt == null ? 'height unknown' : feet(p.alt);
const name = p => p.cs || p.reg || p.hex.toUpperCase();
function label(p) {
  return `${esc(name(p))}<small>${p.gnd ? 'ground' : p.alt == null ? '' : p.alt >= 18000 ? `FL${Math.round(p.alt / 100)}` : `${(Math.round(p.alt / 100) / 10).toFixed(1)}k`}</small>`;
}

// ---------------------------------------------------------------- switch, loading
function attach(m) {
  map = m;
  map.createPane('planes').style.zIndex = 640; // over the pins, the alert dots and the labels: they fly over everything
  layer = L.layerGroup().addTo(map);
  trail = L.layerGroup().addTo(map);
  map.on('zoomend', relabel);
  map.on('popupclose', e => { if (e.popup?._plane) choose(null); });
  $('#lyPlanes').addEventListener('click', () => { state.layers.planes = !on(); save(); apply(); });
  apply();
}
function apply() {
  if (!map) return;
  $('#lyPlanes').setAttribute('aria-pressed', on());
  clearInterval(timer); clearInterval(stepper);
  if (!on()) { layer.clearLayers(); trail.clearLayers(); planes.clear(); count(); note(''); return; }
  load();
  timer = setInterval(() => { if (!document.hidden && state.view === 'map') load(); }, POLL_MS);
  stepper = setInterval(() => { if (!document.hidden && state.view === 'map') glide(); }, STEP_MS);
}
const note = t => { const n = $('#lyNote'); if (n && (t || n.dataset.by === 'planes')) { n.textContent = t; n.hidden = !t; n.dataset.by = t ? 'planes' : ''; } };
function count() {
  const n = planes.size, c = $('#plcount');
  if (c) c.textContent = on() && n ? n : '';
}
async function load() {
  if (asking) return;
  asking = true;
  try {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12000);
    let d;
    try { const r = await fetch(RELAY + '/now', {signal: stop.signal, cache: 'no-store'}); if (!r.ok) throw new Error(r.status); d = await r.json(); }
    finally { clearTimeout(t); }
    if (!on()) return;
    failed = false;
    note('');
    update(Array.isArray(d.planes) ? d.planes : [], d.now || Date.now());
  } catch {
    if (!on()) return;
    if (!failed) note('Can’t reach the flight data right now. Trying again shortly.');
    failed = true;
  } finally { asking = false; }
}
function update(list, now) {
  const seen = new Set();
  for (const p of list) {
    if (!p || !p.hex || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
    seen.add(p.hex);
    const at = now - (p.seen || 0) * 1000;
    let x = planes.get(p.hex);
    if (!x) {
      x = {p, at, path: []};
      x.marker = L.marker([p.lat, p.lng], {icon: icon(p), pane: 'planes', keyboard: false, title: name(p)}).addTo(layer);
      x.marker.on('click', () => open(x));
      planes.set(p.hex, x);
    } else {
      const turned = Math.round(x.p.trk) !== Math.round(p.trk) || shade(x.p) !== shade(p) || isHeli(x.p) !== isHeli(p);
      x.p = p; x.at = at;
      if (turned) x.marker.setIcon(icon(p));
      x.marker.setLatLng([p.lat, p.lng]);
    }
    x.path.push([p.lat, p.lng, at]);
    while (x.path.length && x.path[0][2] < at - TRAIL_MS) x.path.shift();
    if (x.marker.isPopupOpen()) x.marker.getPopup().setContent(popup(x));
  }
  for (const [hex, x] of planes) if (!seen.has(hex) && Date.now() - x.at > GONE_MS) { layer.removeLayer(x.marker); planes.delete(hex); if (chosen === hex) choose(null); }
  count();
  relabel();
  drawTrail();
}
// keep each plane moving between answers: along its heading at its ground speed, for at most 20 s
function glide() {
  const now = Date.now(), b = map.getBounds().pad(.3);
  for (const x of planes.values()) {
    const {p} = x;
    if (p.gnd || !Number.isFinite(p.gs) || !Number.isFinite(p.trk) || p.gs < 30) continue;
    const s = Math.min((now - x.at) / 1000, AHEAD_MAX_S), nm = p.gs * s / 3600, r = p.trk * Math.PI / 180;
    const lat = p.lat + Math.cos(r) * nm * NM_DEG, lng = p.lng + Math.sin(r) * nm * NM_DEG / Math.cos(p.lat * Math.PI / 180);
    if (b.contains([lat, lng]) || b.contains([p.lat, p.lng])) x.marker.setLatLng([lat, lng]);
  }
}
// call signs and heights beside the planes on screen, once zoomed in a little
function relabel() {
  if (!map) return;
  const show = map.getZoom() >= LABEL_ZOOM, b = map.getBounds().pad(.2);
  for (const x of planes.values()) {
    const want = show && b.contains(x.marker.getLatLng());
    const tip = x.marker.getTooltip();
    if (want && !tip) x.marker.bindTooltip(label(x.p), {permanent: true, direction: 'right', offset: [10, 0], className: 'planelabel', pane: 'planes', interactive: false});
    else if (want) tip.setContent(label(x.p));
    else if (tip) x.marker.unbindTooltip();
  }
}

// ---------------------------------------------------------------- tap a plane
function choose(hex) {
  const was = chosen;
  chosen = hex;
  for (const h of [was, hex]) { const x = h && planes.get(h); if (x) x.marker.setIcon(icon(x.p)); }
  drawTrail();
}
function drawTrail() {
  trail.clearLayers();
  const x = chosen && planes.get(chosen);
  if (x && x.path.length > 1) L.polyline(x.path.map(([a, b]) => [a, b]), {pane: 'planes', color: shade(x.p), weight: 3, opacity: .55, dashArray: '2 6', lineCap: 'round', interactive: false}).addTo(trail);
}
function lookup(p) {
  const key = p.cs || p.hex;
  if (!info.has(key)) {
    const get = path => fetch(ADSBDB + path).then(r => r.ok ? r.json() : null).then(j => j?.response || null).catch(() => null);
    info.set(key, Promise.all([p.cs && /^[A-Z]{3}\d/.test(p.cs) ? get(`callsign/${encodeURIComponent(p.cs)}`) : null, get(`aircraft/${encodeURIComponent(p.hex)}`)])
      .then(([c, a]) => ({route: c?.flightroute || null, plane: a?.aircraft || null})));
  }
  return info.get(key);
}
function open(x) {
  choose(x.p.hex);
  const pop = L.popup({className: 'planepop', maxWidth: 260, autoPan: true, offset: [0, -6]}).setContent(popup(x));
  pop._plane = true;
  x.marker.unbindPopup().bindPopup(pop).openPopup();
  lookup(x.p).then(d => { x.extra = d; if (x.marker.isPopupOpen()) x.marker.getPopup().setContent(popup(x)); });
}
function popup(x) {
  const {p} = x, r = x.extra?.route, a = x.extra?.plane;
  const city = s => s ? `${s.municipality || s.name} (${s.iata_code || s.icao_code})` : '';
  const what = [a ? `${a.manufacturer || ''} ${a.type || ''}`.trim() : p.desc || p.type, p.reg || a?.registration].filter(Boolean).join(' · ');
  const climb = !p.gnd && Math.abs(p.vr || 0) >= 300 ? (p.vr > 0 ? ' · climbing' : ' · descending') : '';
  const box = document.createElement('div');
  box.className = 'planebox';
  box.innerHTML = `<p class="plkind">${isHeli(p) ? 'Helicopter' : 'Plane'}${r?.airline?.name ? ` · ${esc(r.airline.name)}` : a?.registered_owner ? ` · ${esc(a.registered_owner)}` : ''}</p>`
    + `<h3>${esc(name(p))}${r?.callsign_iata ? ` <small>${esc(r.callsign_iata)}</small>` : ''}</h3>`
    + (r?.origin && r?.destination ? `<p class="plroute">${esc(city(r.origin))} → ${esc(city(r.destination))}</p>`
      + (likely(p, r) ? '' : '<p class="plwhat">The route on file for this flight number doesn’t match where it’s heading, so it may be out of date.</p>') : '')
    + `<p>${esc(height(p))}${p.gs != null && p.gs >= 5 ? ` · ${Math.round(p.gs * KT_MPH)} mph` : !p.gnd && isHeli(p) && p.gs != null ? ' · hovering' : ''}${climb}</p>`
    + (what ? `<p class="plwhat">${esc(what)}</p>` : '')
    + (/^https:\/\//.test(a?.url_photo_thumbnail || '') ? `<img class="plphoto" src="${esc(a.url_photo_thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '')
    + camsBelow(p)
    + `<a href="https://adsb.lol/?icao=${encodeURIComponent(p.hex)}" target="_blank" rel="noopener">Follow on adsb.lol ↗</a>`;
  box.addEventListener('click', e => { const b = e.target.closest('[data-cam]'); if (b) openViewer(b.dataset.cam, x.below); });
  return box;
}
// Routes are looked up by flight number, which airlines reuse, so check the plane is heading for that destination
// (or, near the start, away from that origin) before trusting it.
function bearing(a, b) {
  const r = Math.PI / 180, y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r);
  const x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
function likely(p, r) {
  const to = [r.destination.latitude, r.destination.longitude];
  if (p.gnd || !Number.isFinite(p.trk) || !Number.isFinite(to[0]) || !Number.isFinite(to[1])) return true;
  if (map.distance([p.lat, p.lng], to) < 8000) return true; // over the airport: any heading
  const off = Math.abs(((bearing([p.lat, p.lng], to) - p.trk) + 540) % 360 - 180);
  return off < 100;
}
// low planes and helicopters: the cameras closest under them, to look for yourself
function camsBelow(p) {
  if (p.gnd || p.alt == null || p.alt > 2500) return '';
  const near = state.cams.filter(c => c.kind !== 'stream').map(c => [c, map.distance([p.lat, p.lng], [c.lat, c.lng])]).filter(([, d]) => d < 1200)
    .sort((a, b) => a[1] - b[1]).slice(0, 3).map(([c]) => c);
  planes.get(p.hex).below = near;
  return near.length ? `<p class="dzcams"><b>Cameras below</b>${near.map(c => `<button type="button" class="tool" data-cam="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</p>` : '';
}

document.addEventListener('visibilitychange', () => { if (!document.hidden && map && on() && state.view === 'map') load(); });
return {attach, apply, count: () => planes.size};
};
