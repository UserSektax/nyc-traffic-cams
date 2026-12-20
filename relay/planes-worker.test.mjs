// Tests for the Planes Worker. Plain Node, no Cloudflare needed:   node --test relay/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { trim } from './planes-worker.js';

const O = 'https://usersektax.github.io';
const json = body => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
function stub(answer) {
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push(String(url)); return answer(String(url), init); };
  return calls;
}
const ask = (path, { origin = O, method = 'GET' } = {}) =>
  worker.fetch(new Request('https://p.example' + path, { method, headers: origin ? { Origin: origin } : {} }));
const AC = [
  { hex: 'A1B2C3', flight: 'JBU1234 ', r: 'N123JB', t: 'A320', lat: 40.7, lon: -73.9, alt_baro: 8000, gs: 250, track: 90, baro_rate: -900, category: 'A3', seen_pos: 1.2 },
  { hex: 'ab0001', flight: 'DAL22', lat: 40.64, lon: -73.78, alt_baro: 'ground', gs: 5, track: 310, category: 'A5' },
  { hex: 'ffffff', flight: 'NOPOS' },                                   // no position: left out
  { hex: 'eeeeee', lat: 40.8, lon: -73.9, alt_baro: 30000, seen_pos: 300 }, // last seen 5 minutes ago: left out
];

test('only the app’s own site, only GET, only /now', async () => {
  const calls = stub(() => json({ ac: AC }));
  assert.equal((await ask('/now', { origin: 'https://evil.example' })).status, 403);
  assert.equal((await ask('/now', { origin: '' })).status, 403);
  assert.equal((await ask('/now', { method: 'POST' })).status, 405);
  assert.equal((await ask('/elsewhere')).status, 404);
  assert.equal(calls.length, 0);
});

test('falls back to adsb.fi when adsb.lol is down, and trims each plane', async () => {
  const calls = stub(url => url.includes('adsb.lol') ? new Response('busy', { status: 503 }) : json({ ac: AC }));
  const r = await ask('/now');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), O);
  const d = await r.json();
  assert.equal(d.src, 'adsb.fi');
  assert.deepEqual(d.planes.map(p => p.hex), ['a1b2c3', 'ab0001']);
  assert.equal(d.planes[0].cs, 'JBU1234');
  assert.equal(d.planes[1].gnd, true);
  assert.equal(d.planes[1].alt, 0);
  assert.equal(calls.length, 2);
  assert.match(calls[0], /api\.adsb\.lol\/v2\/point\/40\.71\/-73\.94\/35/);
});

test('everyone asking within 4 seconds shares one answer', async () => {
  const calls = stub(() => json({ ac: [] }));
  const [a, b] = await Promise.all([ask('/now'), ask('/now')]);
  assert.equal((await a.json()).planes.length, 2); // still the answer from the last test
  assert.equal(b.status, 200);
  assert.equal(calls.length, 0);
});

test('trim keeps what the map shows', () => {
  assert.deepEqual(trim(AC[0]), { hex: 'a1b2c3', cs: 'JBU1234', reg: 'N123JB', type: 'A320', desc: '', lat: 40.7, lng: -73.9, alt: 8000, gs: 250, trk: 90, vr: -900,
    sq: '', cat: 'A3', gnd: false, seen: 1.2 });
  assert.equal(trim(AC[2]), null);
});
