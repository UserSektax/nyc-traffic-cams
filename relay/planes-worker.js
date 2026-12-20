// Planes relay: a Cloudflare Worker that hands the 5HECK MAPS app the aircraft flying over New York right now.
//
// Why it exists: the free ADS-B feeds (adsb.lol, with adsb.fi as a backup) can't be read by a web page on another
// site (no CORS header), so the app asks here and this adds the header. It also trims each plane to what the map
// shows, and answers everyone from one copy for a few seconds so the feeds are asked at most every 4 seconds.
//
// Endpoint:  GET /now  {now, src, planes: [{hex, cs, reg, type, desc, lat, lng, alt, gs, trk, vr, sq, cat, gnd}]}
// (Where a flight is going comes from adsbdb.com, which web pages can read directly, so it isn't here.)
// Only the app's own site (and the local test server) can read the answers. Nothing is stored.
const ORIGINS = new Set(['https://usersektax.github.io', 'http://localhost:8000']);
const UA = 'nyc-traffic-cams planes relay (github.com/UserSektax/nyc-traffic-cams)';
const CENTER = [40.71, -73.94], RADIUS_NM = 35; // the five boroughs plus JFK, LaGuardia, Newark and Teterboro
const FRESH_MS = 4000;
const FEEDS = [
  ['adsb.lol', `https://api.adsb.lol/v2/point/${CENTER[0]}/${CENTER[1]}/${RADIUS_NM}`],
  ['adsb.fi', `https://opendata.adsb.fi/api/v2/lat/${CENTER[0]}/lon/${CENTER[1]}/dist/${RADIUS_NM}`],
];

let last = null, pending = null;     // the last answer for /now, shared by everyone for FRESH_MS

const num = v => (Number.isFinite(+v) && v !== null && v !== '' ? +v : null);
// one plane from the readsb/tar1090 format both feeds use; null when it has no position
export function trim(a) {
  const lat = num(a.lat ?? a.lastPosition?.lat), lng = num(a.lon ?? a.lastPosition?.lon);
  if (lat === null || lng === null || !a.hex) return null;
  const gnd = a.alt_baro === 'ground';
  return {
    hex: String(a.hex).toLowerCase().replace(/[^0-9a-f~]/g, ''),
    cs: String(a.flight || '').trim(), reg: String(a.r || '').trim(), type: String(a.t || '').trim(), desc: String(a.desc || '').trim(),
    lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5,
    alt: gnd ? 0 : num(a.alt_baro) ?? num(a.alt_geom), gs: num(a.gs), trk: num(a.track ?? a.true_heading ?? a.mag_heading),
    vr: num(a.baro_rate ?? a.geom_rate), sq: String(a.squawk || ''), cat: String(a.category || ''), gnd,
    seen: num(a.seen_pos ?? a.seen) ?? 0,
  };
}
async function gather() {
  for (const [src, url] of FEEDS) {
    try {
      const r = await fetch(url, {headers: {'user-agent': UA, accept: 'application/json'}, cf: {cacheTtl: 0}});
      if (!r.ok) continue;
      const d = await r.json();
      const list = d.ac || d.aircraft;
      if (!Array.isArray(list)) continue;
      const planes = list.map(trim).filter(p => p && p.seen < 60);
      return {now: Date.now(), src, planes};
    } catch {}
  }
  throw new Error('no feed answered');
}
export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';
    const allowed = ORIGINS.has(origin);
    const headers = {vary: 'Origin', 'cache-control': 'no-store', 'content-type': 'application/json'};
    if (allowed) headers['access-control-allow-origin'] = origin;
    const answer = (body, status = 200) => new Response(body === null ? null : JSON.stringify(body), {status, headers});
    if (request.method !== 'GET') return answer(null, 405);
    if (!allowed) return answer(null, 403);
    const url = new URL(request.url);
    if (url.pathname === '/now') {
      if (!last || Date.now() - last.now > FRESH_MS) {
        try { last = await (pending ||= gather().finally(() => { pending = null; })); }
        catch { if (!last || Date.now() - last.now > 60e3) return answer({error: 'The flight feeds aren’t answering.'}, 502); }
      }
      return answer(last);
    }
    return answer(null, 404);
  },
};
