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
      if (el.closest('.shot, #vstage, select, script, style')) continue;
      const text = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
      if (!text || !el.getClientRects().length) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      out.push({ text: text.slice(0, 40), fg: cs.color, bg: bgOf(el) });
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

  const fonts = pages.flatMap(p => p.urls).filter(u => /\.(woff2?|ttf|otf)(\?|$)/.test(u));
  check(fonts.length === 0, 'no font downloads' + (fonts.length ? ': ' + fonts.join(' ') : ''));
  const errs = pages.flatMap(p => p.errors);
  check(errs.length === 0, 'no script errors' + (errs.length ? ': ' + errs.join(' / ') : ''));
  await browser.close();
});
