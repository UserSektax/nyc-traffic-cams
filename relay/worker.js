// Lights relay: a Cloudflare Worker that hands one NYC DOT traffic camera picture to the 5HECK MAPS app.
//
// Why it exists: NYC DOT's pictures (webcams.nyctmc.org) can be shown on a web page but not read by one,
// because they come without a CORS header. The app reads the traffic light's colour from the picture's
// pixels, so it asks for the picture here, and this adds the header.
//
// It serves nothing else: only GET /<camera id>, only to the app's own site (and the local test server),
// and only from NYC DOT's camera server. Nothing is stored; every picture is fetched fresh.
const ORIGINS = new Set(['https://usersektax.github.io', 'http://localhost:8000']);
const CAMERA_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';
    const allowed = ORIGINS.has(origin);
    const headers = {vary: 'Origin', 'cache-control': 'no-store'};
    if (allowed) headers['access-control-allow-origin'] = origin; // lets the app read the answer, errors included
    const refuse = (status, extra = {}) => new Response(null, {status, headers: {...headers, ...extra}});

    if (request.method !== 'GET') return refuse(405, {allow: 'GET'});
    if (!allowed) return refuse(403);
    let id = '';
    try { id = decodeURIComponent(new URL(request.url).pathname.slice(1)); } catch {}
    if (!CAMERA_ID.test(id)) return refuse(404);

    try {
      const up = await fetch(`https://webcams.nyctmc.org/api/cameras/${id.toLowerCase()}/image?t=${Date.now()}`, {cache: 'no-store'});
      const type = up.headers.get('content-type') || '';
      if (!up.ok || !type.startsWith('image/')) return refuse(502); // the app shows gray: can't tell right now
      return new Response(up.body, {status: 200, headers: {...headers, 'content-type': type}});
    } catch {
      return refuse(502);
    }
  },
};
