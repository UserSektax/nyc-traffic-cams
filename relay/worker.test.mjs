// Tests for the relay Worker. Plain Node, no Cloudflare needed:   node --test relay/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';

const ID = '311a7ce2-4648-45f7-8b69-32709361adb7';
const O = 'https://usersektax.github.io';
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

// Replaces fetch for one call: records the URLs asked for, answers with `answer()`.
function stub(answer = () => new Response(JPEG, { headers: { 'content-type': 'image/jpeg' } })) {
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push(String(url)); return answer(url, init); };
  return calls;
}
const ask = (path, { origin = O, method = 'GET' } = {}) =>
  worker.fetch(new Request('https://r.example' + path, { method, headers: origin ? { Origin: origin } : {} }));

test('relays a camera picture to the app', async () => {
  const calls = stub();
  const r = await ask(`/${ID}?t=1`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), O);
  assert.match(r.headers.get('vary') || '', /Origin/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), JPEG);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].startsWith(`https://webcams.nyctmc.org/api/cameras/${ID}/image`), calls[0]);
});

test('allows the local server', async () => {
  stub();
  const r = await ask(`/${ID}`, { origin: 'http://localhost:8000' });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), 'http://localhost:8000');
});

test('refuses other sites', async () => {
  const calls = stub();
  assert.equal((await ask(`/${ID}`, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await ask(`/${ID}`, { origin: '' })).status, 403);
  assert.equal(calls.length, 0);
});

test('refuses anything but a camera id', async () => {
  const calls = stub();
  for (const p of ['/abc', '/../api', `/${ID}/x`, `/%2e%2e%2f${ID}`, '/', `/${ID}%2F..`]) {
    assert.equal((await ask(p)).status, 404, p);
  }
  assert.equal(calls.length, 0);
  const r = await ask(`/${ID.toUpperCase()}`);
  assert.equal(r.status, 200);
  assert.ok(calls[0].includes(`/cameras/${ID}/image`), 'passed on in lower case: ' + calls[0]);
});

test('only GET', async () => {
  const calls = stub();
  assert.equal((await ask(`/${ID}`, { method: 'POST' })).status, 405);
  assert.equal((await ask(`/${ID}`, { method: 'HEAD' })).status, 405);
  assert.equal(calls.length, 0);
});

test('upstream trouble is a 502 the page can read', async () => {
  for (const answer of [
    () => new Response('oops', { status: 500 }),
    () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }),
    () => { throw new TypeError('network down'); },
  ]) {
    stub(answer);
    const r = await ask(`/${ID}`);
    assert.equal(r.status, 502);
    assert.equal(r.headers.get('access-control-allow-origin'), O);
  }
});
