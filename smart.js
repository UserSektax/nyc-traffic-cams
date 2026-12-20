// The Smart wall: the cameras worth watching right now, picked for you, each tile saying why it's there.
//   1. Live alerts: the cameras closest to each disruption on the map's Alerts layer (fires, water mains, closures,
//      street events, crashes), most serious and newest first, and heavier when it's on one of your routes
//   2. Your saved routes: cameras along each one, spread from start to finish
//   3. Your saved subway stations: the cameras closest to each
//   4. Near you, when Nearest first is on
//   5. Your saved cameras
// Broken cameras and video streams are left out. It looks again every 2 minutes while it's open.
// index.html passes in what it shares; the list is worked out here and shown by the usual wall.
window.NYC_SMART = ({state, miles, alerts, subway, camsAlongRoute, isDown, onChange}) => {
const MAX = 48, PER_ALERT = 4, PER_ROUTE = 10, PER_STATION = 3, NEAR_ME = 6, NEAR_ME_MI = 1, STATION_MI = .3, REDO_MS = 2 * 60e3;
let picks = [], why = new Map(), building = null, builtAt = 0, timer = null;
const cams = () => state.cams.filter(c => c.kind !== 'stream' && !isDown(c));
const short = (s, n = 42) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
const metres = (a, b) => miles(a, b) * 1609.34;

async function build() {
  const found = new Map(); // camera id -> {c, score, reasons: [text]}
  const add = (c, score, text) => {
    const f = found.get(c.id);
    if (!f) found.set(c.id, {c, score, reasons: [text]});
    else { f.score = Math.max(f.score, score) + 5; if (!f.reasons.includes(text)) f.reasons.push(text); }
  };
  const list = cams();
  const [items, lines, stations] = await Promise.all([
    alerts.now().catch(() => []),
    alerts.routeLines().catch(() => []),
    subway.loadStations().then(() => subway.savedStations()).catch(() => []),
  ]);
  // routes first, so an alert on a route can say so
  const onRoute = new Map(); // camera id -> route name
  for (const {name, line} of lines) {
    const along = camsAlongRoute(line, list, 100);
    const step = Math.max(1, along.length / PER_ROUTE);
    for (let i = 0; i < along.length && i / step < PER_ROUTE; i += step) {
      const c = along[Math.floor(i)];
      onRoute.set(c.id, name);
      add(c, 60, `On ${name}`);
    }
    for (const c of along) if (!onRoute.has(c.id)) onRoute.set(c.id, name);
  }
  const now = Date.now();
  for (const i of items) {
    if (i.poly) continue; // a weather warning covers a whole area: no camera is "the" one to watch
    const reach = Math.max(i.r || 150, 250) + 250;
    const near = list.map(c => [c, metres(i, c)]).filter(([, d]) => d <= reach).sort((a, b) => a[1] - b[1]).slice(0, PER_ALERT);
    const fresh = Math.max(0, 20 - (now - (i.first || i.start || now)) / 3600e3 * 5); // newer counts more, for about 4 hours
    for (const [c] of near) add(c, 100 + (i.sev || 1) * 10 + fresh + (onRoute.has(c.id) ? 25 : 0),
      `${i.label} · ${short(String(i.title || ''))}${onRoute.has(c.id) ? ` · on ${onRoute.get(c.id)}` : ''}`);
  }
  for (const s of stations) {
    const name = String(s.name).replace(/ \([^)]*\)$/, '');
    list.map(c => [c, miles(s, c)]).filter(([, d]) => d <= STATION_MI).sort((a, b) => a[1] - b[1]).slice(0, PER_STATION)
      .forEach(([c]) => add(c, 50, `By ${name} station`));
  }
  if (state.here) list.map(c => [c, miles(state.here, c)]).filter(([, d]) => d <= NEAR_ME_MI).sort((a, b) => a[1] - b[1]).slice(0, NEAR_ME)
    .forEach(([c, d]) => add(c, 40, `Near you · ${d.toFixed(1)} mi`));
  for (const c of list) if (state.fav.has(c.id)) add(c, 30, 'Saved');
  const top = [...found.values()].sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name)).slice(0, MAX);
  picks = top.map(f => f.c.id);
  why = new Map(top.map(f => [f.c.id, f.reasons]));
  builtAt = Date.now();
}
// Work the list out again (at most one at a time); tell the wall if it changed.
// again: even if it was worked out moments ago
let inputs = '';
function update(again = false) {
  const now = JSON.stringify([state.here && [state.here.lat.toFixed(3), state.here.lng.toFixed(3)], [...state.fav], state.routes.length, state.cams.length]);
  if (now !== inputs) again = true; // Nearest first, a star or a route changed: look again straight away
  if (building || (!again && Date.now() - builtAt < 15e3)) return building;
  inputs = now;
  const first = !builtAt, before = JSON.stringify([picks, [...why]]);
  return building = build().catch(() => { builtAt ||= Date.now(); }).finally(() => {
    building = null;
    if (first || JSON.stringify([picks, [...why]]) !== before) onChange();
  });
}
function watch(open) {
  clearInterval(timer);
  if (open) timer = setInterval(() => { if (!document.hidden && state.filter === 'smart' && state.view === 'grid') update(true); }, REDO_MS);
}
return {
  update, watch,
  ready: () => builtAt > 0,
  busy: () => !!building,
  list: () => picks.map(id => state.byId.get(id)).filter(c => c && !isDown(c)),
  why: id => why.get(id) || null,
};
};
