// Theme: parchment-and-charcoal colours, readable text everywhere, square controls.
//   node tests/theme.test.js file://$PWD/index.html
const fs = require('fs');
const path = require('path');
const { BASE, launch, check, run, trackErrors, openSearch, fakeYouTube } = require('./lib');

const INK = 'rgb(59, 56, 48)', BG = 'rgb(216, 210, 187)', RED = 'rgb(138, 46, 31)';

// "rgb(1, 2, 3)" / "rgba(1, 2, 3, 0.5)" → {r, g, b, a}
function rgba(s) {
  const p = s.match(/rgba?\(([^)]+)\)/)[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
}
function lum({ r, g, b }) {
  const f = c => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
// WCAG contrast ratio of a text colour on a background colour (a see-through text colour is blended first).
function contrast(fg, bg) {
  let f = rgba(fg); const b = rgba(bg);
  if (f.a < 1) f = { r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a) };
  const [hi, lo] = [lum(f), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
// Every visible element with its own text (not over a camera picture), with its text and background colours.
async function textSweep(page, root = 'body') {
  const items = await page.evaluate(root => {
    const alpha = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return 0; const p = m[1].split(/[\s,/]+/).filter(Boolean); return p.length > 3 ? +p[3] : 1; };
    const bgOf = el => {
      for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (alpha(c) >= 0.5) return c; }
      return getComputedStyle(document.body).backgroundColor;
    };
    const out = [];
    for (const el of document.querySelector(root).querySelectorAll('*')) {
      if (el.closest('select, script, style')) continue;
      const text = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
      if (!text || !el.getClientRects().length) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      // Over a camera picture, only labels with their own background count (bare text there sits on the photo).
      const photo = el.closest('.shot, #vstage');
      let bg = null;
      if (photo) {
        for (let e = el; e && e !== photo; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (alpha(c) >= 0.5) { bg = c; break; } }
        if (!bg) continue;
      } else bg = bgOf(el);
      out.push({ text: text.slice(0, 40), fg: cs.color, bg });
    }
    return out;
  }, root);
  return items.map(i => ({ ...i, ratio: contrast(i.fg, i.bg) }));
}
function readable(items, where) {
  const bad = items.filter(i => i.ratio < 4.5);
  check(items.length > 3 && bad.length === 0, `${where}: all text readable (${items.length} checked)` +
    (bad.length ? ': ' + bad.slice(0, 6).map(b => `"${b.text}" ${b.ratio.toFixed(2)} ${b.fg} on ${b.bg}`).join('; ') : ''));
}

run(async () => {
  const browser = await launch();
  const pages = [];
  async function newPage(viewport, opts = {}) {
    const ctx = await browser.newContext({ viewport, ...opts });
    await fakeYouTube(ctx);
    const page = await ctx.newPage();
    page.errors = []; page.urls = [];
    trackErrors(page, page.errors);
    page.on('request', r => page.urls.push(r.url()));
    pages.push(page);
    await page.goto(BASE);
    await page.waitForFunction(() => document.querySelectorAll('#grid .tile').length > 0);
    return page;
  }
  const css = (page, sel, prop, pseudo = null) => page.$eval(sel, (el, [p, ps]) => getComputedStyle(el, ps)[p], [prop, pseudo]);

  for (const [label, viewport] of [['desktop', { width: 1280, height: 860 }], ['phone', { width: 390, height: 844 }]]) {
    const page = await newPage(viewport);
    if (label === 'desktop') {
      check(await css(page, 'body', 'backgroundColor') === BG && (await css(page, 'body', 'backgroundImage')).includes('linear-gradient'),
        'the page is parchment with a faint grid');
      check(await page.getAttribute('meta[name=theme-color]', 'content') === '#cdc7ad', 'the browser bar colour is parchment');
      const man = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.webmanifest'), 'utf8'));
      check(man.background_color === '#d8d2bb' && man.theme_color === '#cdc7ad', 'the home-screen app colours are parchment');
      check(man.name === '5HECK MAPS' && man.short_name === '5HECK MAPS', `the home-screen app is called 5HECK MAPS (${man.short_name})`);
      // Each icon: charcoal ground, parchment lettering, and the red camera cone; the right size.
      for (const [file, size] of [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180]]) {
        const b64 = fs.readFileSync(path.join(__dirname, '..', file)).toString('base64');
        const px = await page.evaluate(async src => {
          const im = new Image(); im.src = src; await im.decode();
          const cv = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height });
          const g = cv.getContext('2d'); g.drawImage(im, 0, 0);
          const d = g.getImageData(0, 0, im.width, im.height).data, near = (i, [r, gg, b]) => Math.abs(d[i] - r) + Math.abs(d[i + 1] - gg) + Math.abs(d[i + 2] - b) < 40;
          let paper = 0, red = 0;
          for (let i = 0; i < d.length; i += 4) { if (near(i, [228, 223, 202])) paper++; if (near(i, [138, 46, 31])) red++; }
          return { w: im.width, h: im.height, corner: near(4 * (3 * im.width + 3), [59, 56, 48]), paper: paper / (d.length / 4), red: red / (d.length / 4) };
        }, 'data:image/png;base64,' + b64);
        check(px.w === size && px.h === size && px.corner && px.paper > 0.05 && px.red > 0.005,
          `${file}: ${size}px, charcoal with parchment lettering and a red cone (${px.w}px, paper ${(px.paper * 100).toFixed(1)}%, red ${(px.red * 100).toFixed(1)}%)`);
      }
      const hb = await css(page, 'header', 'backgroundImage');
      check(hb.includes('linear-gradient') && hb.includes(INK), 'the header has a charcoal strip behind the phone status bar');
    }
    await openSearch(page);
    check(await css(page, '#searchBtn', 'backgroundColor') === INK && await css(page, '#searchBtn', 'color') === BG,
      `${label}: a selected button is solid charcoal with parchment text`);
    check(await css(page, '#searchBtn', 'content', '::before') === '""' && await css(page, '#searchBtn', 'width', '::before') === '6px',
      `${label}: a selected button shows a small square marker`);
    const radii = await page.$$eval('.tool, .chips button', els => els.filter(e => e.getClientRects().length).map(e => getComputedStyle(e).borderRadius));
    check(radii.length > 5 && radii.every(r => r === '0px'), `${label}: buttons and filters are square-edged (${[...new Set(radii)]})`);
    check(await css(page, '.tool', 'textTransform') === 'uppercase' && await css(page, '.tile .name', 'textTransform') === 'none',
      `${label}: labels in capitals, camera names as written`);
    const badges = await page.$$eval('.bullet', els => els.map(e => ({
      bg: getComputedStyle(e).backgroundColor, r: getComputedStyle(e).borderRadius, stream: !!e.closest('[data-filter=streams]') })));
    check(badges.length > 10 && badges.every(b => b.r === '0px' && b.bg === (b.stream ? 'rgb(138, 46, 31)' : INK)),
      `${label}: borough badges are charcoal squares, the Streams badge red`);
    readable(await textSweep(page), `${label}, search open`);
    await page.click('#setBtn');
    readable(await textSweep(page), `${label}, settings open`);
    await page.click('#grid .tile .star');
    await page.click('#savedBtn');
    await page.waitForFunction(() => document.querySelectorAll('#grid .tile').length === 1);
    readable(await textSweep(page), `${label}, Saved`);
  }

  // --- header title: the whole name fits, with a few pixels to spare for wider phone fonts ---
  for (const width of [1280, 390, 375]) {
    const hp = await newPage({ width, height: 844 });
    const h = await hp.$eval('h1', el => {
      const r = document.createRange(); r.selectNodeContents(el);
      const pre = getComputedStyle(el, '::before');
      const mark = pre.display === 'none' ? 0 : parseFloat(pre.width) + parseFloat(pre.marginRight);
      return { text: el.innerText, need: Math.round(r.getBoundingClientRect().width + mark), room: el.clientWidth };
    });
    check(h.text === '5HECK MAPS' && h.need <= h.room - 6, `${width}px wide: the header reads 5HECK MAPS and fits (${JSON.stringify(h)})`);
  }

  // --- camera tiles ---
  const t = await newPage({ width: 1280, height: 860 });
  const tiles = await t.$$eval('#grid .tile', ts => ts.slice(0, 6).map(tile => {
    const cs = getComputedStyle(tile), shot = tile.querySelector('.shot').getBoundingClientRect(), meta = tile.querySelector('.meta').getBoundingClientRect();
    return { r: cs.borderRadius, bw: cs.borderTopWidth, tick: getComputedStyle(tile, '::after').content, below: meta.top >= shot.bottom - 0.5 };
  }));
  check(tiles.length === 6 && tiles.every(x => x.r === '0px' && x.bw === '1px' && x.tick === '""'), 'camera tiles are square frames with corner ticks');
  check(tiles.every(x => x.below), 'the camera name sits under the photo');
  await t.click('#grid .tile .star');
  readable(await textSweep(t, '#grid'), 'camera tiles (one saved)');

  // --- viewer ---
  await t.evaluate(() => {
    window.__scans = 0;
    document.querySelector('#vstage').addEventListener('animationstart', e => { if (e.animationName === 'scan') window.__scans++; });
  });
  const firstId = await t.evaluate(() => window.NYC_CAMERAS.cameras[0].id);
  await t.evaluate(id => { location.hash = '#cam-' + id; }, firstId);
  await t.waitForFunction(() => document.querySelector('#viewer').open);
  check(await css(t, '#viewer', 'backgroundColor') === BG, 'the viewer is parchment');
  check(await css(t, '#vstage', 'backgroundColor') === 'rgb(0, 0, 0)', 'the photo sits on black');
  check(await t.$eval('#vstage', e => e.classList.contains('scan')) && await css(t, '#vstage', 'animationName', '::after') !== 'none',
    'opening a camera runs the scan line');
  await t.waitForFunction(() => window.__scans >= 1, null, { timeout: 3000 }).catch(() => {});
  await t.click('#vnext');
  await t.waitForFunction(() => window.__scans >= 2, null, { timeout: 3000 }).catch(() => {});
  check(await t.evaluate(() => window.__scans) >= 2, `stepping to the next camera runs it again (${await t.evaluate(() => window.__scans)} runs)`);
  readable(await textSweep(t, '#viewer'), 'viewer');

  await t.evaluate(() => { location.hash = '#cam-yt-ZxCeWQ3Lcig'; });
  await t.waitForSelector('#fakeyt');
  const overPlayer = await t.evaluate(() => {
    const r = document.querySelector('#fakeyt').getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id;
  });
  check(!(await t.$eval('#vstage', e => e.classList.contains('scan'))) && await css(t, '#vstage', 'display', '::after') === 'none' && overPlayer === 'fakeyt',
    'nothing is drawn over a video stream');

  const rm = await newPage({ width: 1280, height: 860 }, { reducedMotion: 'reduce' });
  await rm.evaluate(id => { location.hash = '#cam-' + id; }, firstId);
  await rm.waitForFunction(() => document.querySelector('#viewer').open);
  check(await css(rm, '#vstage', 'animationName', '::after') === 'none', 'no scan line for people who turn off motion');

  // Home-screen app on iPhone: the status bar's white text covers the top 47px. Chromium has no safe areas, so set the inset by hand.
  for (const height of [844, 520]) {
    const hs = await newPage({ width: 390, height });
    await hs.evaluate(() => document.documentElement.style.setProperty('--st', '47px'));
    await hs.evaluate(id => { location.hash = '#cam-' + id; }, firstId);
    await hs.waitForFunction(() => document.querySelector('#viewer').open);
    await hs.waitForTimeout(300);
    const v = await hs.$eval('#viewer', d => ({ top: Math.round(d.getBoundingClientRect().top), pad: getComputedStyle(d).paddingTop, band: getComputedStyle(d).backgroundImage }));
    check(v.top >= 47 && v.pad === '0px' && v.band === 'none',
      `home-screen app, ${height}px tall: the viewer stays below the status bar, with no dark band (${JSON.stringify(v)})`);
  }

  // --- map ---
  // Pixels of one colour (each channel within 12) drawn on the map's pin canvas: how many, and their bounding box.
  const pinPixels = (page, [r, g, b]) => page.evaluate(([r, g, b]) => {
    const cv = document.querySelector('#map .leaflet-overlay-pane canvas');
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    const near = i => d[i + 3] > 200 && Math.abs(d[i] - r) <= 12 && Math.abs(d[i + 1] - g) <= 12 && Math.abs(d[i + 2] - b) <= 12;
    let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (near((y * cv.width + x) * 4)) {
      n++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    const corners = n ? [[x0 + 1, y0 + 1], [x1 - 1, y0 + 1], [x0 + 1, y1 - 1], [x1 - 1, y1 - 1]].every(([x, y]) => near((y * cv.width + x) * 4)) : false;
    return { n, w: x1 - x0 + 1, h: y1 - y0 + 1, corners };
  }, [r, g, b]);
  const showMap = async page => {
    await page.click('#viewBtn');
    await page.waitForSelector('#map img.leaflet-tile', { timeout: 20000 });
    await page.waitForSelector('#map .leaflet-overlay-pane canvas');
    await page.waitForTimeout(600);
  };

  const m = await newPage({ width: 1280, height: 860 });
  await openSearch(m);
  let single = null;
  for (const name of await m.evaluate(() => window.NYC_CAMERAS.cameras.filter(c => c.area === 'Manhattan').slice(0, 40).map(c => c.name))) {
    await m.fill('#q', name);
    await m.waitForTimeout(400);
    if ((await m.locator('#grid .tile').count()) === 1) { single = name; break; }
  }
  check(!!single, `found a search that leaves one Manhattan camera (${single})`);
  await showMap(m);
  check((await m.$$eval('#map img.leaflet-tile', ts => ts.map(t => t.src))).some(u => u.includes('World_Light_Gray_Base')), 'the map uses the light gray base map');
  check((await css(m, '#map .leaflet-tile-pane', 'filter')).includes('sepia') && await css(m, '#map', 'backgroundColor') === BG,
    'the map is tinted to parchment');
  const pin = await pinPixels(m, [59, 56, 48]);
  check(pin.n > 20 && pin.corners && Math.abs(pin.w - pin.h) <= 1, `a camera pin is a charcoal square (${JSON.stringify(pin)})`);

  const ms = await newPage({ width: 1280, height: 860 });
  await openSearch(ms);
  await ms.click('#chips [data-filter=streams]');
  await showMap(ms);
  const red = await pinPixels(ms, [138, 46, 31]);
  check(red.n > 20, `stream pins are red (${red.n} red pixels)`);

  const fonts = pages.flatMap(p => p.urls).filter(u => /\.(woff2?|ttf|otf)(\?|$)/.test(u));
  check(fonts.length === 0, 'no font downloads' + (fonts.length ? ': ' + fonts.join(' ') : ''));
  const errs = pages.flatMap(p => p.errors);
  check(errs.length === 0, 'no script errors' + (errs.length ? ': ' + errs.join(' / ') : ''));
  await browser.close();
});
