// Alerts relay: a Cloudflare Worker that gathers what's disrupting New York right now into one list for the
// 5HECK MAPS app's Alerts layer, and keeps the last 24 hours of it for the map's replay slider.
//
// Sources (all public, read every 5 minutes by a cron trigger):
//   - National Weather Service watches, warnings and advisories for the five boroughs (api.weather.gov)
//   - Notify NYC, the city's emergency notices: water main breaks, fires, police activity, outages, closures
//     (its public home page and RSS feed). The notices name streets, not points, so they're placed on NYC's
//     street centerline.
//   - NYC permitted events that close streets today (NYC Open Data, dataset tvpp-9vvx), placed the same way
//   - 511NY traffic incidents, closures and roadwork, only when a free 511NY developer key is set as the
//     secret NY511_KEY (https://511ny.org/developers)
//
// Endpoints:  GET /now      what's active now: {updated, items, sources}
//             GET /history  everything seen in the last 24 hours, each with first and last time seen
// Storage: one KV namespace bound as ALERTS. Nothing about the people using the app is stored.

const UA = 'nyc-traffic-cams alerts relay (github.com/UserSektax/nyc-traffic-cams)';
const DAY = 24 * 3600e3, STALE = 10 * 60e3, GEO_NEW_PER_RUN = 30;
const NYC = {s: 40.48, n: 40.93, w: -74.27, e: -73.68};
const inNyc = (lat, lng) => lat > NYC.s && lat < NYC.n && lng > NYC.w && lng < NYC.e;
const BORO = {manhattan: 'Manhattan', brooklyn: 'Brooklyn', queens: 'Queens', bronx: 'Bronx', 'the bronx': 'Bronx', 'staten island': 'Staten Island'};
// NWS forecast zones for the five boroughs, with a middle point and size for alerts that come without a shape
const ZONES = {
  NYZ072: ['Manhattan', 40.7831, -73.9712, 5000], NYZ073: ['the Bronx', 40.8448, -73.8648, 6500],
  NYZ074: ['Staten Island', 40.5795, -74.1502, 8000], NYZ075: ['Brooklyn', 40.6501, -73.9496, 7500],
  NYZ176: ['northern Queens', 40.7557, -73.8331, 6500], NYZ178: ['southern Queens', 40.6681, -73.8005, 7500],
};

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {status, headers: {
  'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=60', ...extra}});

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, {headers: {'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET'}});
    if (request.method !== 'GET') return json({error: 'GET only'}, 405, {allow: 'GET'});
    const path = new URL(request.url).pathname;
    if (path !== '/now' && path !== '/history' && path !== '/') return json({error: 'not found'}, 404);
    let st = await load(env);
    if (!st || Date.now() - st.updated > STALE) { // the cron is late or never ran: gather now
      try { st = await refresh(env); } catch (e) { if (!st) return json({error: String(e.message || e)}, 502); }
    }
    if (path === '/history') return json({updated: st.updated, items: Object.values(st.hist)});
    return json({updated: st.updated, items: st.now, sources: st.sources});
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(refresh(env)); },
};

async function load(env) { try { return await env.ALERTS.get('state', 'json'); } catch { return null; } }

// Gather every source, then fold the result into the 24-hour history. One KV write per run.
export async function refresh(env, now = Date.now()) {
  const prev = (await load(env)) || {hist: {}};
  const geo = geocoder(env);
  const sources = {}, items = [];
  const run = async (name, fn) => {
    const miss = [];
    geo.misses = miss;
    try { const list = await fn(); items.push(...list); sources[name] = {ok: true, count: list.length, ...(miss.length ? {unplaced: miss.length, sample: miss.slice(0, 5)} : {})}; }
    catch (e) { sources[name] = {ok: false, error: String(e.message || e).slice(0, 200)}; }
  };
  await run('weather', () => weather(now));
  await run('notify', () => notifyNyc(geo, now));
  await run('events', () => events(geo, now));
  if (env.NY511_KEY) await run('511ny', () => ny511(env.NY511_KEY, now));
  else sources['511ny'] = {ok: false, error: 'no key set'};
  const live = items.filter(i => i.end == null || i.end > now);
  const hist = {};
  for (const [id, h] of Object.entries(prev.hist || {})) if (h.last > now - DAY) hist[id] = h;
  for (const i of live) hist[i.id] = {...i, first: hist[i.id]?.first || Math.min(now, i.start || now), last: now};
  const st = {updated: now, now: live, sources, hist};
  await env.ALERTS.put('state', JSON.stringify(st));
  await geo.flush();
  return st;
}

async function get(url, type = 'json', headers = {}) {
  const r = await fetch(url, {headers: {'user-agent': UA, accept: type === 'json' ? 'application/json, application/geo+json' : '*/*', ...headers}});
  if (!r.ok) throw new Error(`${new URL(url).host}: HTTP ${r.status}`);
  return type === 'json' ? r.json() : r.text();
}

// ---------------------------------------------------------------- weather (NWS)
const SEV = {Extreme: 3, Severe: 3, Moderate: 2, Minor: 1};
export async function weather(now, fetchJson = get) {
  const d = await fetchJson(`https://api.weather.gov/alerts/active?zone=${Object.keys(ZONES).join(',')}`);
  const out = [];
  for (const f of d.features || []) {
    const p = f.properties || {};
    const zones = (p.affectedZones || []).map(z => z.split('/').pop()).filter(z => ZONES[z]);
    const base = {kind: 'weather', title: p.event || 'Weather alert', text: p.headline || p.description || '', sev: SEV[p.severity] || 1,
      start: Date.parse(p.onset || p.effective || p.sent) || now, end: Date.parse(p.ends || p.expires) || null, src: 'National Weather Service',
      url: 'https://alerts.weather.gov/'};
    if (f.geometry) {
      const c = centroid(f.geometry);
      out.push({...base, id: 'nws:' + p.id, lat: c[0], lng: c[1], r: 0, poly: f.geometry});
    } else for (const z of zones) { // no shape: one bubble per borough zone
      const [name, lat, lng, r] = ZONES[z];
      out.push({...base, id: `nws:${p.id}:${z}`, title: `${base.title} · ${name}`, lat, lng, r});
    }
  }
  return out;
}
function centroid(g) {
  let n = 0, la = 0, lo = 0;
  const walk = c => { if (typeof c[0] === 'number') { lo += c[0]; la += c[1]; n++; } else c.forEach(walk); };
  walk(g.coordinates);
  return n ? [la / n, lo / n] : [40.7128, -73.94];
}

// ---------------------------------------------------------------- Notify NYC
const NOTIFY_RSS = 'https://feeds.everbridge.net/feeds/453003085617722/rss/rss.xml';
// [kind, words that mark it, bubble radius in metres, severity]
const KINDS = [
  ['fire', /\b(fire|fdny|smoke|alarm|explosion|collapse)\b/i, 250, 3],
  ['water', /\b(water main|flood|sewer|hydrant)\b/i, 300, 2],
  ['gas', /\bgas (leak|condition|odor)\b/i, 250, 3],
  ['power', /\b(power outage|outage|con ?ed|electric|manhole)\b/i, 600, 2],
  ['police', /\b(police|nypd|investigation|suspicious|shooting)\b/i, 200, 2],
  ['transit', /\b(subway|mta|train|bus|ferry|lirr|path)\b/i, 400, 2],
  ['traffic', /\b(traffic|closure|closed|lane|road|street|bridge|tunnel|crash|collision|vehicle)\b/i, 350, 2],
];
export function classify(text) {
  for (const [kind, re, r, sev] of KINDS) if (re.test(text)) return {kind, r, sev};
  return {kind: 'other', r: 300, sev: 1};
}
// "…in the area of Broadway between West 125 Street and West 129 Street in Manhattan." → place query
const BORO_RE = /\s+in\s+(Manhattan|Brooklyn|Queens|the Bronx|Bronx|Staten Island)\b/gi;
export function findPlace(text, titleBoro) {
  const t = text.replace(/\s+/g, ' ').replace(/\s*To view this message in .*$/i, '');
  // "all northbound lanes of the FDR Drive are closed approaching 115th Street in Manhattan"
  const road = t.match(/\b(?:lanes? of|closed on|closure (?:of|on)|blocked on)\s+(?:the\s+)?(.+?)\s+(?:are|is|have|has|will be|remain)\b[^.]*?\b(?:at|approaching|near|between|from|before|after)\s+(.+?)(?=\s+in\s+(?:Manhattan|Brooklyn|Queens|the Bronx|Bronx|Staten Island)\b|[.,;]|$)/i);
  const boroAfter = s => { const b = s.match(new RegExp(BORO_RE.source, 'i')); return b ? BORO[b[1].toLowerCase()] : titleBoro; };
  if (road) {
    const cross = road[2].replace(/\s+(?:and|&)\s+.*$/i, m => (/between/i.test(road[0]) ? m : ''));
    return /between/i.test(road[0].slice(road[0].indexOf(road[2]) - 9)) ? parsePlace(`${road[1]} between ${road[2]}`, boroAfter(t.slice(road.index)))
      : parsePlace(`${road[1]} and ${cross}`, boroAfter(t.slice(road.index)));
  }
  for (const b of t.matchAll(new RegExp(BORO_RE.source, 'gi'))) {
    const before = t.slice(0, b.index);
    // the most telling words win, and the last time they appear before the borough
    for (const prep of [/in the (?:area|vicinity) of /gi, /in the area around /gi, /\bnear /gi, /\blocated at /gi, /\bat /gi, /\bon /gi]) {
      const hits = [...before.matchAll(prep)];
      if (!hits.length) continue;
      const h = hits[hits.length - 1], where = before.slice(h.index + h[0].length).trim();
      if (where.length >= 4 && where.length <= 140 && !/^\d{1,2}:\d\d/.test(where)) return parsePlace(where, BORO[b[1].toLowerCase()]);
    }
  }
  return null;
}
export function parsePlace(where, boro) {
  where = where.replace(/^the\s+/i, '').replace(/[.;]+$/, '').trim();
  let m = where.match(/^(.+?)\s+between\s+(.+?)\s+and\s+(.+)$/i);
  if (m) return {street: m[1], cross: m[2], cross2: m[3], boro};
  m = where.match(/^(.+?)\s+(?:and|&|at)\s+(.+)$/i);
  if (m) return {street: m[1], cross: m[2], boro};
  return {address: where, boro};
}
// Notify NYC's home page lists its most recent notices (its RSS feed is often empty). A later "Road Reopened" or
// "Restoration" notice about the same subject clears the earlier closure.
const NOTIFY_PAGE = 'https://a858-nycnotify.nyc.gov/notifynyc/';
const TITLE_BORO = {MN: 'Manhattan', BK: 'Brooklyn', QN: 'Queens', BX: 'Bronx', SI: 'Staten Island'};
const CLEARED = /reopen|restor|resum|clear|lifted|cancel|all clear|has ended/i;
const NOT_PLACES = /warming|cooling|missing|test message|asl/i;
export async function notifyNyc(geo, now, fetchText = u => get(u, 'text')) {
  const [page, rss] = await Promise.all([fetchText(NOTIFY_PAGE).catch(() => ''), fetchText(NOTIFY_RSS).catch(() => '')]);
  const list = [...notifyCards(page), ...rssItems(rss).map(i => ({...i, start: Date.parse(i.pubDate)}))];
  if (!page && !rss) throw new Error('Notify NYC unreachable');
  const latest = new Map();
  for (const n of list) {
    const [, cat = '', subject = n.title] = n.title.match(/^(?:Notify NYC\s*-\s*)?(.+?)\s+-\s+(.+)$/) || [];
    n.cat = cat; n.subject = subject.toLowerCase();
    if (!latest.has(n.subject) || latest.get(n.subject).start < n.start) latest.set(n.subject, n);
  }
  const out = [], seen = new Set();
  for (const n of list) {
    const id = 'notify:' + (n.guid || n.title + '@' + n.start);
    if (seen.has(id)) continue;
    seen.add(id);
    if (!n.start || n.start < now - 12 * 3600e3) continue;        // older notices have usually been cleared
    if (CLEARED.test(n.cat) || NOT_PLACES.test(n.title)) continue;    // all-clears and non-street notices aren't drawn
    if (CLEARED.test(latest.get(n.subject)?.cat || '')) continue;   // a newer all-clear about the same thing
    const text = `${n.title}. ${n.description}`;
    const boro = TITLE_BORO[(n.title.match(/\((MN|BK|QN|BX|SI)\b/) || [])[1]];
    const place = findPlace(text, boro);
    const at = place && await geo(place);
    if (!at) { geo.misses?.push(place || n.title.slice(0, 80)); continue; }
    const c = classify(text);
    out.push({id, kind: c.kind, title: n.title.replace(/^Notify NYC\s*-\s*/, ''), text: n.description.replace(/\s*To view this message in .*$/i, ''),
      lat: at[0], lng: at[1], r: place.cross2 ? Math.max(c.r, at[2] || 0) : c.r, sev: c.sev, start: n.start, end: n.start + 6 * 3600e3,
      src: 'Notify NYC', url: NOTIFY_PAGE});
  }
  return out;
}
export function notifyCards(html) {
  const out = [];
  for (const m of String(html).matchAll(/id="recentMessage\d+"[\s\S]*?id="pubDate"[^>]*>([^<]*)<[\s\S]*?id="title"[^>]*>([^<]*)<[\s\S]*?id="message"[^>]*>([\s\S]*?)<\/p>/g)) {
    const [, mo, d, y, t] = m[1].trim().match(/^(\d\d)\/(\d\d)\/(\d{4}) (\d\d:\d\d:\d\d)$/) || [];
    out.push({title: tidy(m[2]), description: tidy(m[3]), start: y ? nycParse(`${y}-${mo}-${d}T${t}`) : null});
  }
  return out;
}
const tidy = s => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/\s+/g, ' ').trim();
export function rssItems(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const tag = n => { const x = m[1].match(new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)</${n}>`, 'i')); return x ? x[1].replace(/^<!\[CDATA\[|\]\]>$/g, '').trim() : ''; };
    out.push({title: tidy(tag('title')), description: tidy(tag('description')), link: tag('link'), guid: tag('guid'), pubDate: tag('pubDate')});
  }
  return out;
}

// ---------------------------------------------------------------- permitted events that close streets
export async function events(geo, now, fetchJson = get) {
  const day = nycDay(now);
  const q = new URLSearchParams({$limit: '200', $where: `start_date_time <= '${day}T23:59:59' AND end_date_time >= '${nycDay(now, true)}' AND street_closure_type in ('Full Street Closure','Sidewalk and Street Closure','Curb Lane Only','Sidewalk and Curb Lane Closure')`});
  const rows = await fetchJson(`https://data.cityofnewyork.us/resource/tvpp-9vvx.json?${q}`);
  const out = [];
  for (const e of rows) {
    const first = String(e.event_location || '').split(/,\s{1,}/)[0].replace(/^[^:]*:\s*/, '');
    const place = parsePlace(first, BORO[String(e.event_borough || '').toLowerCase()]);
    const at = place && await geo(place);
    if (!at) { geo.misses?.push(place || first.slice(0, 80)); continue; }
    const full = /Full|Street Closure/.test(e.street_closure_type);
    out.push({id: 'event:' + e.event_id, kind: 'event', title: e.event_name || 'Street event', text: `${e.street_closure_type}: ${e.event_location}`,
      lat: at[0], lng: at[1], r: Math.max(full ? 250 : 120, at[2] || 0), sev: full ? 2 : 1, start: nycParse(e.start_date_time), end: nycParse(e.end_date_time),
      src: 'NYC permitted events', url: 'https://www.nyc.gov/site/cecm/permitting/permitted-event-information.page'});
  }
  return out;
}
// New York's date (or the time now) as Socrata writes it
function nycDay(ms, withTime) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'}).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return withTime ? `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}` : `${p.year}-${p.month}-${p.day}`;
}
// A Socrata time (New York local, no zone) as epoch ms; New York is UTC-5 in winter and UTC-4 in summer
function nycParse(s) {
  if (!s) return null;
  const guess = Date.parse(s + 'Z');
  const off = new Date(guess).toLocaleString('en-US', {timeZone: 'America/New_York', timeZoneName: 'shortOffset'}).match(/GMT([+-]\d+)/);
  return guess - (off ? +off[1] : -5) * 3600e3;
}

// ---------------------------------------------------------------- 511NY (needs a key)
export async function ny511(key, now, fetchJson = get) {
  const rows = await fetchJson(`https://511ny.org/api/getevents?key=${encodeURIComponent(key)}&format=json`);
  const out = [];
  for (const e of rows || []) {
    const lat = +e.Latitude, lng = +e.Longitude;
    if (!inNyc(lat, lng)) continue;
    const type = String(e.EventType || ''), sub = String(e.EventSubType || '');
    const closed = /closed|all lanes/i.test(`${e.LanesStatus} ${e.Description}`);
    const kind = /incident|accident/i.test(type) ? 'crash' : /roadwork|construction/i.test(type) ? 'roadwork' : /special/i.test(type) ? 'event' : 'traffic';
    out.push({id: '511:' + e.ID, kind, title: [sub || type, e.RoadwayName].filter(Boolean).join(' · ') || 'Traffic', text: tidy(e.Description),
      lat, lng, r: closed ? 500 : kind === 'crash' ? 300 : 200, sev: closed ? 3 : kind === 'crash' ? 2 : 1,
      start: Date.parse(e.StartDate) || now, end: Date.parse(e.PlannedEndDate) || null, src: '511NY', url: 'https://511ny.org/'});
  }
  return out;
}

// ---------------------------------------------------------------- placing street names on the map
// Crossings come from NYC's street centerline (NYC Open Data, dataset inkn-q76z): the point where segments of
// the two named streets meet, or come closest within 150 m (a highway over a street). A street "between A and B"
// becomes the middle of its two crossings, with a radius that covers both. Single addresses go to NYC Planning's
// GeoSearch. Answers (and misses) are kept in KV so each place is looked up once.
const BORO_CODE = {Manhattan: '1', Bronx: '2', Brooklyn: '3', Queens: '4', 'Staten Island': '5'};
const WORDS = [[/\bavenue\b|\bave?\b\.?/g, 'AVE'], [/\bstreet\b|\bst\b\.?/g, 'ST'], [/\bboulevard\b|\bblvd\b\.?/g, 'BLVD'], [/\bparkway\b|\bpkwy\b\.?/g, 'PKWY'],
  [/\bplace\b|\bpl\b\.?/g, 'PL'], [/\broad\b|\brd\b\.?/g, 'RD'], [/\bdrive\b|\bdr\b\.?/g, 'DR'], [/\bexpressway\b|\bexpwy\b\.?|\bexpy\b/g, 'EXPY'], [/\bhighway\b|\bhwy\b\.?/g, 'HWY'],
  [/\bterrace\b/g, 'TER'], [/\blane\b/g, 'LN'], [/\bbridge\b/g, 'BR'], [/\bsquare\b/g, 'SQ'], [/\bcourt\b/g, 'CT'], [/\bturnpike\b/g, 'TPKE'],
  [/\bwest\b/g, 'W'], [/\beast\b/g, 'E'], [/\bnorth\b/g, 'N'], [/\bsouth\b/g, 'S'], [/\bfdr\b/g, 'FDR'], [/\bf\.?d\.?r\.?\b/g, 'FDR'], [/\bthe\b\s*/g, '']];
const ALIAS = {FDR: ['FRANKLIN D ROOSEVELT DR'], 'FRANKLIN D ROOSEVELT': ['FRANKLIN D ROOSEVELT DR'], BQE: ['BROOKLYN QUEENS EXPY', 'BROOKLYN QUEENS EXPY W'],
  LIE: ['LONG ISLAND EXPY'], 'WEST SIDE': ['JOE DIMAGGIO HWY', 'WEST ST', '12 AVE'], 'W SIDE': ['JOE DIMAGGIO HWY', 'WEST ST', '12 AVE'],
  'HENRY HUDSON': ['HENRY HUDSON PKWY', 'HENRY HUDSON PKWY E', 'HENRY HUDSON PKWY W'], 'HARLEM RIVER': ['HARLEM RIVER DR'], 'MAJOR DEEGAN': ['MAJOR DEEGAN EXPY'],
  'CROSS BRONX': ['CROSS BRONX EXPY'], GCP: ['GRAND CENTRAL PKWY'], 'GRAND CENTRAL': ['GRAND CENTRAL PKWY'], BELT: ['BELT PKWY'], 'VAN WYCK': ['VAN WYCK EXPY']};
// "West 125th Street" → ["W 125 ST"]; "115th Street" → ["115 ST", "W 115 ST", "E 115 ST"]; "6th Avenue" also "AVE OF THE AMERICAS"
export function csclNames(s) {
  let t = ' ' + String(s).toLowerCase().replace(/[.,-]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  t = t.replace(/^ \d+[a-z]? (?=[a-z])/, ' '); // "147 Lee Avenue" → "Lee Avenue"
  t = t.replace(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)\b/g, w => ORDW.indexOf(w) + 1);
  for (const [re, v] of WORDS) t = t.replace(re, v);
  t = t.replace(/\b(\d+)(st|nd|rd|th)\b/gi, '$1').replace(/\s+/g, ' ').trim().toUpperCase();
  const out = [t];
  if (/^\d+ (ST|RD|PL|DR)$/.test(t)) out.push('W ' + t, 'E ' + t, 'N ' + t, 'S ' + t);
  if (t === '6 AVE') out.push('AVE OF THE AMERICAS');
  const alias = ALIAS[t] || ALIAS[t.replace(/ (DR|EXPY|HWY|PKWY)$/, '')];
  if (alias) out.push(...alias);
  return [...new Set(out)];
}
const ORDW = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const sq = s => `'${s.replace(/'/g, "''")}'`;
function geocoder(env, fetchJson = get) {
  const memo = new Map(), dirty = new Map();
  let fresh = 0;
  const cached = async k => { if (memo.has(k)) return memo.get(k); let v = null; try { v = await env.ALERTS.get('geo:' + k, 'json'); } catch {} memo.set(k, v); return v; };
  const keep = (k, v) => { memo.set(k, v); dirty.set(k, v); };
  async function crossing(a, b, boro) {
    const A = csclNames(a), B = csclNames(b);
    const k = `x|${A[0]}|${B[0]}|${boro || ''}`;
    const hit = await cached(k);
    if (hit) return hit.miss ? null : hit.at;
    if (fresh++ >= GEO_NEW_PER_RUN) return null; // the rest wait for the next run
    let at;
    try { at = await meet(A, B, BORO_CODE[boro], fetchJson); } catch { return null; } // unreachable: try again next run
    keep(k, at ? {at} : {miss: true, t: Date.now()});
    return at;
  }
  async function address(text, boro) {
    const k = `a|${text.toLowerCase()}|${boro || ''}`;
    const hit = await cached(k);
    if (hit) return hit.miss ? null : hit.at;
    if (fresh++ >= GEO_NEW_PER_RUN) return null;
    let at = null;
    try {
      const d = await fetchJson(`https://geosearch.planninglabs.nyc/v2/search?size=1&text=${encodeURIComponent(text + (boro ? ', ' + boro : ''))}`);
      const f = d.features?.[0];
      if (f && f.properties?.confidence >= 0.7 && f.properties?.layer !== 'street') { const [lng, lat] = f.geometry.coordinates; if (inNyc(lat, lng)) at = [lat, lng]; }
    } catch { return null; }
    keep(k, at ? {at} : {miss: true, t: Date.now()});
    return at;
  }
  const geo = async p => {
    if (p.address) return address(p.address, p.boro);
    const a = await crossing(p.street, p.cross, p.boro);
    if (!p.cross2) return a;
    const b = await crossing(p.street, p.cross2, p.boro);
    if (!a || !b) return a || b;
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return [...mid, Math.round(metres(a, b) / 2 + 80)];
  };
  geo.flush = async () => {
    for (const [k, v] of dirty) { try { await env.ALERTS.put('geo:' + k, JSON.stringify(v), {expirationTtl: v.miss ? DAY : 60 * DAY}); } catch {} }
    dirty.clear();
  };
  return geo;
}
// Where two streets meet, from their centerline segments: the closest pair of segment ends, if within 150 m.
export async function meet(A, B, boroCode, fetchJson = get) {
  const names = [...A, ...B].map(sq).join(',');
  const q = new URLSearchParams({$select: 'stname_label,the_geom', $limit: '5000',
    $where: `stname_label in (${names})${boroCode ? ` AND boroughcode='${boroCode}'` : ''}`});
  const rows = await fetchJson(`https://data.cityofnewyork.us/resource/inkn-q76z.json?${q}`);
  if (!Array.isArray(rows)) throw new Error('centerline lookup failed');
  const ends = {a: [], b: []};
  for (const r of rows) {
    const side = A.includes(r.stname_label) ? 'a' : 'b';
    for (const line of r.the_geom?.coordinates || []) if (line.length) ends[side].push(line[0], line[line.length - 1]);
  }
  let best = null, bd = 150;
  for (const p of ends.a) for (const q2 of ends.b) {
    if (Math.abs(p[1] - q2[1]) > .002 || Math.abs(p[0] - q2[0]) > .003) continue;
    const d = metres([p[1], p[0]], [q2[1], q2[0]]);
    if (d < bd) { bd = d; best = [(p[1] + q2[1]) / 2, (p[0] + q2[0]) / 2]; }
  }
  return best && inNyc(best[0], best[1]) ? best : null;
}
function metres(a, b) {
  const R = 6371e3, t = Math.PI / 180, dl = (b[0] - a[0]) * t, dg = (b[1] - a[1]) * t;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(dg / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
