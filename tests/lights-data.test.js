// Checks lights.js (which cameras show a readable traffic light) and the test pictures in
// tests/fixtures/lights. Plain Node, no browser:   node tests/lights-data.test.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
function check(cond, label) {
  if (!cond) { console.error('FAIL: ' + label); process.exit(1); }
  console.log('ok  ' + label);
}

const win = {};
const ctx = vm.createContext({ window: win });
vm.runInContext(fs.readFileSync(path.join(root, 'cameras.js'), 'utf8'), ctx);
check(fs.existsSync(path.join(root, 'lights.js')), 'lights.js exists');
vm.runInContext(fs.readFileSync(path.join(root, 'lights.js'), 'utf8'), ctx);
const L = win.NYC_LIGHTS;
check(L && Array.isArray(L.lights), 'lights.js sets window.NYC_LIGHTS with a lights list');
check(/^\d{4}-\d{2}-\d{2}$/.test(L.checked), 'it says when the lights were checked');
check(L.relay === '' || /^https:\/\/[^/]+$/.test(L.relay), 'relay is empty or an https address without a trailing slash');
check(L.lights.length >= 120 && L.lights.length <= 200, `between 120 and 200 lights, after the every-camera scan (${L.lights.length})`);

const cams = new Map(win.NYC_CAMERAS.cameras.map(c => [c.id, c]));
const ids = L.lights.map(l => l.id);
check(new Set(ids).size === ids.length, 'no camera is listed twice');
const missing = ids.filter(id => !cams.has(id));
check(!missing.length, `every light camera is in cameras.js ${missing.join(' ')}`);
// dir is the traffic the light controls, or '' where the camera's heading and the street database don't settle it.
const badDir = L.lights.filter(l => typeof l.dir !== 'string' || (l.dir !== '' && !/^\S.* (northbound|southbound|eastbound|westbound)$/.test(l.dir)));
check(!badDir.length, `every light names the traffic it controls, or leaves it blank ${badDir.map(l => l.id).join(' ')}`);
const okBox = b => Array.isArray(b) && b.length === 4 && b.every(Number.isInteger) &&
  b[0] >= 0 && b[1] >= 0 && b[0] + b[2] <= 352 && b[1] + b[3] <= 240 && b[2] >= 3 && b[2] <= 24 && b[3] >= 3 && b[3] <= 30;
const badBox = L.lights.filter(l => !okBox(l.box));
check(!badBox.length, `every box is small and inside the 352x240 picture ${badBox.map(l => l.id).join(' ')}`);

const fx = path.join(__dirname, 'fixtures', 'lights');
const index = JSON.parse(fs.readFileSync(path.join(fx, 'index.json'), 'utf8'));
check(Array.isArray(index) && index.length >= 4, `at least 4 fixture pictures (${index.length})`);
check(index.some(f => f.color === 'red') && index.some(f => f.color === 'green'), 'fixtures include a red and a green light');
check(index.every(f => ['red', 'yellow', 'green'].includes(f.color)), 'fixture colours are red, yellow or green');
check(index.every(f => ids.includes(f.id)), 'every fixture belongs to a light camera');
check(index.every(f => {
  const p = path.join(fx, f.file);
  if (!fs.existsSync(p)) return false;
  const b = fs.readFileSync(p);
  return b[0] === 0xff && b[1] === 0xd8;
}), 'every fixture file is a JPEG');
