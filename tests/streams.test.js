// Live video streams (EarthCam on YouTube) and the New Jersey link.
// YouTube's player is replaced by a stand-in (see fakeYouTube in lib.js), so these run anywhere, file:// included.
const { BASE, launch, check, run, trackErrors, openSearch, makeJpeg, fakeYouTube } = require('./lib');

const TSQ = 'yt-ZxCeWQ3Lcig';

run(async () => {
  const browser = await launch();
  const jpeg = await makeJpeg(browser, '#345');
  async function newPage({ youtube = 'fake' } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    if (youtube === 'fake') await fakeYouTube(ctx);
    else await ctx.route('**/www.youtube.com/iframe_api', r => r.abort());
    await ctx.route('**/i.ytimg.com/**', r => r.fulfill({ contentType: 'image/jpeg', body: jpeg }));
    const page = await ctx.newPage();
    page.errors = [];
    trackErrors(page, page.errors);
    await page.goto(BASE);
    await page.waitForFunction(() => document.querySelectorAll('#grid .tile').length > 0);
    return page;
  }
  const open = (page, id) => page.evaluate(i => { location.hash = '#cam-' + i; }, id);
  const tiles = page => page.$$eval('#grid .tile', ts => ts.map(t => t.dataset.id));

  const page = await newPage();

  // --- grid, chip, search ---
  await openSearch(page);
  const chip = page.locator('[data-filter="streams"]');
  check((await chip.count()) === 1 && /\b7\b/.test(await chip.textContent()), 'Streams chip shows 7 streams');
  await chip.click();
  const tags = await page.$$eval('#grid .tile', ts => ts.map(t => t.querySelector('.tag')?.textContent));
  check(tags.length === 7 && tags.every(t => t === 'VIDEO'), `Streams shows 7 tiles tagged VIDEO (${tags.length})`);
  await page.waitForFunction(i => document.querySelector(`.tile[data-id="${i}"] .shot img`), TSQ, { timeout: 10000 });
  const src = await page.getAttribute(`.tile[data-id="${TSQ}"] .shot img`, 'src');
  check(/i\.ytimg\.com\/vi\/ZxCeWQ3Lcig\/hqdefault_live\.jpg/.test(src), `stream tiles show YouTube's live preview (${src})`);

  await page.click('[data-filter="Manhattan"]');
  const man = await page.evaluate(() => ({
    tiles: document.querySelectorAll('#grid .tile').length,
    tags: document.querySelectorAll('#grid .tile[data-stream]').length, // video tiles (broken cameras carry a DOWN tag)
    dot: window.NYC_CAMERAS.cameras.filter(c => c.area === 'Manhattan').length,
  }));
  check(man.tags === 0 && man.tiles === man.dot, `borough filters show traffic cameras only (Manhattan ${man.tiles} of ${man.dot})`);

  await page.click('[data-filter="all"]');
  await page.fill('#q', 'earthcam');
  await page.waitForFunction(() => document.querySelectorAll('#grid .tile').length === 7, null, { timeout: 3000 }).catch(() => {});
  check((await page.locator('#grid .tile').count()) === 7, 'searching "earthcam" finds the 7 streams');
  await page.fill('#q', '');
  await page.waitForFunction(() => document.querySelectorAll('#grid .tile').length > 900);
  await page.waitForTimeout(1500); // let the re-drawn grid fetch its on-screen pictures first

  const nj = await page.evaluate(() => {
    const a = document.querySelector('#searchPanel #njlink');
    return a && { text: a.textContent.trim(), href: a.href, target: a.target };
  });
  check(nj && nj.text === 'New Jersey cameras ↗' && nj.href === 'https://511nj.org/' && nj.target === '_blank',
    `Search offers "New Jersey cameras ↗" to 511NJ in a new tab (${JSON.stringify(nj)})`);
  check((await page.textContent('#datanote')).trim().endsWith('Video streams use about 1 GB an hour while open.'),
    'settings say how much data video streams use');

  // --- the viewer playing a stream ---
  let dotReqs = 0;
  page.on('request', r => { if (/webcams\.nyctmc\.org\/api\/cameras\/.+\/image/.test(r.url())) dotReqs++; });
  await open(page, TSQ);
  await page.waitForFunction(() => window.__yt && document.querySelector('#viewer').open, null, { timeout: 10000 });
  const yt = await page.evaluate(() => window.__yt);
  check(yt.videoId === 'ZxCeWQ3Lcig' && yt.vars.autoplay === 1 && yt.vars.mute === 1 && yt.vars.playsinline === 1 &&
    yt.host === 'https://www.youtube-nocookie.com', `viewer plays the stream muted, inline, autoplaying (${JSON.stringify(yt)})`);
  dotReqs = 0;
  await page.waitForTimeout(3000);
  check(dotReqs === 0, `an open stream makes no camera picture requests (${dotReqs} in 3s)`);

  const ui = await page.evaluate(() => {
    const vis = el => {
      if (!el) return false;
      const s = getComputedStyle(el), r = el.getBoundingClientRect();
      return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    const player = document.querySelector('#fakeyt'), p = player.getBoundingClientRect();
    const over = [...document.querySelectorAll('#viewer *')]
      .filter(el => el !== player && !el.contains(player) && vis(el))
      .filter(el => { const r = el.getBoundingClientRect(); return r.left < p.right - 1 && r.right > p.left + 1 && r.top < p.bottom - 1 && r.bottom > p.top + 1; })
      .map(el => el.id || el.className || el.tagName);
    return {
      onPicture: ['#vprev', '#vnext', '#vstage .note'].filter(s => vis(document.querySelector(s))),
      footer: vis(document.querySelector('#vprev2')) && vis(document.querySelector('#vnext2')),
      over,
    };
  });
  check(!ui.onPicture.length && ui.footer, `stream: arrows move off the video into the footer (still on picture: ${ui.onPicture})`);
  check(!ui.over.length, `nothing of ours sits on top of the video (${ui.over.join(', ')})`);
  check((await page.textContent('#vstatus')).trim() === 'Live video · EarthCam on YouTube', 'status says Live video · EarthCam on YouTube');
  const yl = await page.evaluate(() => { const a = document.querySelector('#vyt'); return { text: a.textContent.trim(), href: a.href, shown: !!a.offsetParent }; });
  check(yl.shown && yl.text === 'Watch on YouTube' && yl.href === 'https://www.youtube.com/watch?v=ZxCeWQ3Lcig', 'Watch on YouTube link');

  await page.keyboard.press('Escape');
  check(await page.evaluate(() => window.__yt.destroyed), 'closing the viewer stops the video');

  // --- stepping through the Streams list ---
  await openSearch(page);
  await page.click('[data-filter="streams"]');
  const order = await tiles(page);
  await open(page, TSQ);
  await page.waitForFunction(() => document.querySelector('#viewer').open && window.__yt?.videoId === 'ZxCeWQ3Lcig' && !window.__yt.destroyed);
  const before = (await page.evaluate(() => window.__ytAll.length)) - 1;
  await page.click('#vnext2');
  const nextId = order[(order.indexOf(TSQ) + 1) % order.length];
  await page.waitForFunction(v => window.__yt?.videoId === v, nextId.slice(3), { timeout: 10000 }).catch(() => {});
  const stepped = await page.evaluate(b => ({ now: window.__yt.videoId, old: window.__ytAll[b].destroyed }), before);
  check(stepped.now === nextId.slice(3) && stepped.old, `footer › goes to the next stream and stops the last one (${stepped.now})`);

  await page.evaluate(() => window.__ytError(100));
  const off = await page.evaluate(() => { const n = document.querySelector('#vstage .note'); return { shown: !!n.offsetParent && !n.hidden, text: n.textContent }; });
  check(off.shown && off.text === 'This stream is offline.' && await page.isVisible('#vyt'), `a dead stream says so, with the YouTube link (${off.text})`);
  await page.keyboard.press('Escape');

  // --- back to a traffic camera ---
  await openSearch(page);
  await page.click('[data-filter="all"]');
  const dotId = await page.evaluate(() => window.NYC_CAMERAS.cameras[0].id);
  await open(page, dotId);
  await page.waitForFunction(() => document.querySelector('#vstage > img')?.naturalWidth > 0, null, { timeout: 20000 });
  check(!(await page.$('#fakeyt')) && await page.isVisible('#vnext') && !(await page.isVisible('#vprev2')), 'traffic cameras still show pictures with the arrows on the picture');
  check(page.errors.length === 0, 'no script errors' + (page.errors.length ? ': ' + page.errors.join(' / ') : ''));

  // --- YouTube's player can't load ---
  const blocked = await newPage({ youtube: 'blocked' });
  await open(blocked, TSQ);
  await blocked.waitForFunction(() => document.querySelector('#vstage .note').textContent === 'Couldn’t load the video player.', null, { timeout: 12000 }).catch(() => {});
  const bn = await blocked.evaluate(() => { const n = document.querySelector('#vstage .note'); return { text: n.textContent, shown: !!n.offsetParent && !n.hidden }; });
  check(bn.shown && bn.text === 'Couldn’t load the video player.' && await blocked.isVisible('#vyt'), `when YouTube's player is blocked, the viewer says so ("${bn.text}")`);

  await browser.close();
});
