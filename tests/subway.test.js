// Subway: boards, alerts, station search, nearby cameras, map layer, theme (the Worker's answers are stubbed).
//   node tests/subway.test.js file://$PWD/index.html
const { BASE, launch, check, run, trackErrors, shot } = require('./lib');
const { stops, api } = require('./fixtures/subway');
const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).map(Number).map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

// visible text with less than 4.5:1 contrast (pictures aside)
const dim = async (page, root) => (await page.$$eval(root + ' *', els => els.filter(e => e.getClientRects().length && !e.closest('.shot') && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
  .map(e => { let b = e; while (b && !/rgb\(/.test(getComputedStyle(b).backgroundColor)) b = b.parentElement; return [e.textContent.trim().slice(0, 30), getComputedStyle(e).color, getComputedStyle(b || document.body).backgroundColor]; })))
  .filter(([, f, b]) => ratio(f, b) < 4.5);

run(async () => {
  const browser = await launch(), errors = [];
  for (const [label, viewport] of [['desktop', { width: 1280, height: 860 }], ['phone', { width: 375, height: 780 }]]) {
    let down = false;
    const ctx = await browser.newContext({ viewport, geolocation: { latitude: 40.6437, longitude: -74.0736 }, permissions: ['geolocation'] });
    await ctx.route(/winter-wood-6781/, r => r.fulfill({ status: down ? 502 : 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(api(new URL(r.request().url()))) }));
    const page = await ctx.newPage();
    const errs = []; trackErrors(page, errs); errors.push(errs);
    await page.goto(BASE);
    await page.waitForSelector('#grid .tile');
    await page.click('#subBtn');
    await page.waitForSelector('.board .dest');
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(await page.locator('.board').count() === 2 && await page.isHidden('#grid'), `${label}: Subway shows the two starting stations instead of the cameras`);
    const union = page.locator('.board[data-stop="635"]');
    const seen = await union.locator('[data-dir=up] .ln').allInnerTexts();
    check(new Set(seen).size === 8, `${label}: the next train of every line is listed (${[...new Set(seen)].join(' ')})`);
    check(await page.locator('#alerts').isVisible() && await page.locator('#alerttext .ln').count() > 0, `${label}: alerts show, with line badges`);
    await page.click('#alerts summary');
    check(!(await page.locator('#alertlist b').count()) && (await page.locator('#alertlist').innerText()).includes('<b>bus</b>'), `${label}: alert text can't add HTML to the page`);
    await page.click('#alerts summary');
    check(await union.locator('.strip .shot').count() === 3, `${label}: three cameras near Union Sq`);
    await page.waitForTimeout(1500);
    check(await wide() <= 0, `${label}: nothing runs off the side`);
    await shot(page, `subway-${label}`);
    let bad = await dim(page, '#subway');
    check(!bad.length, `${label}: boards are readable ${JSON.stringify(bad.slice(0, 4))}`);
    const square = await page.$$eval('.ln, .board, .stop, #alerts', els => els.every(e => getComputedStyle(e).borderRadius === '0px'));
    check(square, `${label}: frames and badges are square`);

    await union.locator('.strip .shot').first().click();
    const first = await page.innerText('#vname');
    for (let i = 0; i < 3; i++) await page.click('#vnext');
    check(await page.innerText('#vname') === first, `${label}: the viewer steps through the cameras by that station`);
    await page.click('#vclose');
    check(await page.isVisible('#boards'), `${label}: closing the viewer returns to the boards`);

    await page.click('#searchBtn');
    const places = new Set(stops.map(s => s.cx + s.name)).size;
    await page.waitForSelector('.stop');
    check(await page.locator('.stop').count() === places, `${label}: search lists every station (${places})`);
    bad = await dim(page, 'body');
    check(!bad.length, `${label}: search is readable ${JSON.stringify(bad.slice(0, 4))}`);
    await shot(page, `stations-${label}`);
    await page.click('#lineChips [data-line=SIR]');
    check(await page.locator('.stop').count() === 1, `${label}: a line narrows the list`);
    await page.click('#lineChips [data-line=""]');
    await page.fill('#q', 'grand central');
    await page.waitForFunction(() => document.querySelectorAll('.stop').length === 1);
    await page.click('.stop');
    await page.fill('#q', '');
    await page.click('#near');
    await page.waitForFunction(() => document.querySelector('.stop .sname')?.textContent.startsWith('St George'));
    check(true, `${label}: nearest first`);
    await page.click('#near');
    await page.click('#searchBtn');
    await page.waitForSelector('.board[data-stop="631"] .dest');
    await page.reload();
    await page.waitForSelector('.board[data-stop="631"] .dest');
    check(true, `${label}: a saved station is still there after reloading`);
    await page.click('.board[data-stop="631"] .star');
    check(await page.locator('.board').count() === 2, `${label}: the star removes a station`);

    await page.click('#viewBtn');
    await page.waitForSelector('#sublayer');
    check(await page.locator('.train').count() === 0, `${label}: the map starts without the subway`);
    await page.click('#sublayer');
    await page.waitForSelector('.train', { state: 'attached' });
    check(await page.locator('.substop').count() === stops.length && await page.locator('.train').count() === 6 && await page.locator('.subline').count() === 3, `${label}: the switch adds every stop, the lines and the trains`);
    const turns = await page.$$eval('.train', ts => ts.map(t => [t.textContent, t.querySelector('.hd')?.style.transform || '']));
    check(turns.filter(([, r]) => r).length === 5, `${label}: trains between two known stops point the way they're headed (${JSON.stringify(turns)})`);
    check(turns.some(([l, r]) => l === 'L' && r === 'rotate(126deg)'), `${label}: the L from 1 Av to Bedford Av points east-southeast`);
    check(turns.some(([l, r]) => l === '4' && parseInt(r.slice(7)) <= 45), `${label}: the 4 from Union Sq to Grand Central points up the island`);
    await shot(page, `map-far-${label}`);
    for (let i = 0; i < 3; i++) { await page.click('#map .leaflet-control-zoom-in'); await page.waitForTimeout(400); }
    await shot(page, `map-${label}`);
    await page.locator('.train').first().evaluate(e => e.click());
    await page.waitForSelector('.leaflet-popup .subpop h2');
    check((await page.innerText('.subpop')).includes('Next stop'), `${label}: a train says where it's going`);
    await page.locator('.substop').last().dispatchEvent('click');
    await page.waitForSelector('.leaflet-popup .subpop .dest');
    await page.waitForTimeout(500);
    await shot(page, `map-popup-${label}`);
    bad = await dim(page, '#map .leaflet-popup');
    check(!bad.length, `${label}: map pop-ups are readable ${JSON.stringify(bad.slice(0, 4))}`);
    check(await wide() <= 0, `${label}: the map fits`);
    await page.click('#sublayer');
    check(await page.locator('.train, .substop').count() === 0, `${label}: switching off clears it`);

    check(errs.length === 0, `${label}: no script errors ${errs.join(' / ')}`);
    down = true;
    await page.click('#subBtn');
    await page.reload();
    await page.waitForSelector('#subnote:not([hidden])');
    check(true, `${label}: says so when the train data can't be reached`);
    await page.click('#savedBtn');
    check(await page.isHidden('#subway') && (await page.isVisible('#grid') || await page.isVisible('#empty')), `${label}: Saved goes back to the cameras`);
    await ctx.close();
  }
  await browser.close();
});
