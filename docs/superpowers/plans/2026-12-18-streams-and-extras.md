# Live streams, New Jersey, and six extras — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add EarthCam live streams and a 511NJ link, then replay, auto tour, a landscape viewer, saved routes, share links and a weekly camera-list update, shipping each as it passes.

**Architecture:** Everything stays in the one static `index.html` (inline CSS and JS inside one `{ }` block) plus data files. Streams join `state.cams` as items with `kind: 'stream'`, so Saved, map, step, share and tour treat them like cameras; the viewer swaps the picture loop for a lazily loaded YouTube player when the open item is a stream. The weekly update is a GitHub Actions workflow around `server.py --update`.

**Tech Stack:** HTML/CSS/vanilla JS, Leaflet 1.9.4 (existing), YouTube IFrame Player API (new, lazy), Playwright tests in `tests/*.test.js`, Python 3 stdlib (`server.py`, `unittest`).

**Spec:** `docs/superpowers/specs/2026-12-18-streams-and-extras-design.md`

## Global Constraints

- No overlay on the YouTube player: when a stream plays, no element of ours may sit over the player's box (arrows, notes and landscape controls move outside it).
- Grid stream tiles never play video; preview `https://i.ytimg.com/vi/<video>/hqdefault_live.jpg`, refreshed every 5 minutes (300 s) whatever the Refresh setting.
- No new requests on the DOT 1-second paths; stream viewers make zero `webcams.nyctmc.org` picture requests.
- Borough chips show traffic cameras only; streams show under All, Streams, Saved and search.
- Route "cameras on the way" lists traffic cameras only **(builder call: routes are for checking traffic, and video costs ~1 GB/h)**; a stream can still be the destination.
- Exact copy: tag `VIDEO`; chip `Streams`; link `New Jersey cameras ↗` → `https://511nj.org/` (new tab); status `Live video · EarthCam on YouTube`; link `Watch on YouTube` → `https://www.youtube.com/watch?v=<video>`; offline `This stream is offline.`; player failed to load `Couldn’t load the video player.`; data note gains ` Video streams use about 1 GB an hour while open.`; `Replay`, `Live`, `Replay · <n> s ago`; `Save route`, prompt `Name this route`, default `To <camera name>`; `▶ Tour` / `■ Stop`; `Share`, `Share list`, `Link copied.`; `Shared list · <n> cameras` (`camera` when 1), `Add to my Saved`, `Close`.
- Numbers: replay keeps 60 s; tour steps every 10 s (`TOUR_MS = 10000`); weekly update refuses fewer than 500 cameras; cron `17 9 * * 1` (Mondays 09:17 UTC).
- iPhone: no sideways overflow at 390 px; targets ≥ 44 px; safe areas respected.
- All existing suites keep passing; every task runs all suites before shipping.

## Review Focus

1. YouTube's player script blocked or failing to load (offline, school/work network, file://) → the viewer says `Couldn’t load the video player.` with the YouTube link, never stuck on Loading. Test in Task 1.
2. Stale or malformed share links (unknown camera ids, NaN coordinates, empty list) → a plain message and the normal grid, no script error. Tests in Task 6.
3. A saved route or Saved camera whose camera vanished after a weekly update → it is skipped, the rest render. Test in Task 5.
4. Tour over a one-item list, or after the list empties (unstarring in Saved mid-tour) → no error, tour stays on that item or stops. Test in Task 3.
5. Shared lists and saved routes that include streams (`yt-…` ids) work like cameras. Tests in Tasks 5 and 6.

## Shared procedures

**Run all suites (local):** from `/home/user/nyc-traffic-cams`, with `U=file://$PWD/index.html`:
`for t in app iphone route streams replay tour share; do [ -f tests/$t.test.js ] && node tests/$t.test.js "$U" || echo "FAILED $t"; done; [ -f tests/update_test.py ] && python3 -m unittest -q tests/update_test.py`
Expected: every check prints `ok`, no `FAILED`, unittest `OK`.

**Ship (S):** `git switch main && git merge --ff-only streams-extras && git -c push.negotiate=true push origin main && git switch streams-extras`; poll `https://usersektax.github.io/nyc-traffic-cams/?v=$RANDOM` (10 s steps, ≤ 5 min) until it contains the task's marker string; then run all suites with `U=https://usersektax.github.io/nyc-traffic-cams/`. Expected: all pass live.

Commit trailer on every commit:
```
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0133LVoXQYhK8Rw616suNxQM
```

---

### Task 1: Live streams and the New Jersey link

**Files:**
- Create: `streams.js`, `tests/streams.test.js`
- Modify: `index.html`, `tests/app.test.js` (data-note copy), `README.md` (features, files table, data sources)

**Interfaces:**
- Produces: `window.NYC_STREAMS = {checked: '2026-12-18', by: 'EarthCam', streams: [{id, video, name, lat, lng, area}]}`; in `index.html`: `isStream(c) -> boolean` (`c.kind === 'stream'`), stream items in `state.cams` with `kind: 'stream'`, `video`; filter value `'streams'`; `stopStream() -> void` (called by anything that leaves a stream: switching item, closing the viewer); viewer footer elements `#vprev2`, `#vnext2`, `#vyt`; `.vfoot` handles swipes like the stage.

- [ ] **Step 1: Write `tests/streams.test.js`** (pattern of `tests/route.test.js`: `newPage()` helper, desktop 1280×860). Before `goto`, route `**/www.youtube.com/iframe_api` to a fake that defines `window.YT.Player(el, opts)`: records `window.__yt = {videoId, vars: opts.playerVars, host: opts.host}`, replaces `el` with `<iframe id="fakeyt">`, exposes `window.__ytError = code => opts.events.onError({data: code})`, `destroy()` sets `__yt.destroyed = true` and removes the iframe; then calls `onYouTubeIframeAPIReady()`. Route `**/i.ytimg.com/**` to a small fixture JPEG. Checks:
  - `[data-filter="streams"]` chip shows `7`; clicking it gives 7 tiles, each with `.tag` text `VIDEO`.
  - a stream tile's `img` src matches `/i\.ytimg\.com\/vi\/ZxCeWQ3Lcig\/hqdefault_live\.jpg/`.
  - Manhattan chip: no `.tag` in its tiles and its count equals the Manhattan cameras in `window.NYC_CAMERAS`.
  - Search `earthcam` → 7 tiles.
  - `#cam-yt-ZxCeWQ3Lcig` opens the viewer: `__yt.videoId === 'ZxCeWQ3Lcig'`, `vars.autoplay === 1 && vars.mute === 1 && vars.playsinline === 1`, `host === 'https://www.youtube-nocookie.com'`.
  - 3 s with the stream open → 0 requests matching `/webcams\.nyctmc\.org\/api\/cameras\/.+\/image/`.
  - `#vprev`, `#vnext` and `#vstage .note` hidden; `#vprev2`, `#vnext2` visible; nothing of ours overlaps `#fakeyt`'s box (compare bounding boxes of all visible `#viewer` descendants except the player).
  - `#vstatus` is `Live video · EarthCam on YouTube`; `#vyt` visible, text `Watch on YouTube`, href `https://www.youtube.com/watch?v=ZxCeWQ3Lcig`.
  - In the Streams filter, `#vnext2` → `__yt.videoId` is the next stream's video and the first player was destroyed.
  - `__ytError(100)` → `#vstage .note` visible with `This stream is offline.`; `#vyt` still visible.
  - Esc → `__yt.destroyed === true`; opening a DOT camera afterwards shows a `#vstage > img` and no `#fakeyt`.
  - With `iframe_api` aborted (new page): opening a stream shows `Couldn’t load the video player.` within 10 s.
  - `#njlink` (in the Search panel) has text `New Jersey cameras ↗`, href `https://511nj.org/`, target `_blank`.
  - `#datanote` ends with `Video streams use about 1 GB an hour while open.`
  - no script errors.
  Update `tests/app.test.js` `note` to the new data-note text.
- [ ] **Step 2: Run** `node tests/streams.test.js file://$PWD/index.html` → FAIL at the first check (no Streams chip).
- [ ] **Step 3: Create `streams.js`** with the seven streams from the spec. Ids `yt-<video>`; locations: Times Square North 4K 40.7590,-73.9851 Manhattan; Times Square Crossroads 40.7580,-73.9855 Manhattan; Herald Square 40.7497,-73.9877 Manhattan; Brooklyn Bridge 40.7061,-73.9969 Manhattan; Statue of Liberty 40.6892,-74.0445 Manhattan; 9/11 Memorial 40.7115,-74.0134 Manhattan; Lincoln Harbor (Weehawken, NJ) 40.7600,-74.0230 New Jersey. Names as in the spec's list (`Lincoln Harbor, Weehawken NJ`, `Times Square North 4K`, …).
- [ ] **Step 4: Implement in `index.html`:**
  - `<script src="streams.js">` after `cameras.js`; `loadCameras()` appends streams with `kind: 'stream'`, search key also containing `stream video earthcam`.
  - `OTHER_AREAS = {'New Jersey': ['NJ', '#5a6470']}`; `boro()` consults it; chips unaffected except the new Streams chip (red ▶ bullet, count) after the boroughs; filter line names `Streams`.
  - `compute()`: `'streams'` → streams only; borough → `c.area === f && !isStream(c)`.
  - `pictureUrl(c) -> string`: streams → preview with `?t=<Math.floor(Date.now()/300000)>`, cameras → existing `imageUrl(id)?t=<now>`; `frame()` uses it. Watcher and `tick()` skip a stream tile younger than 300 s. `tileHtml()` adds `<span class="tag">VIDEO</span>` for streams.
  - `loadYouTube() -> Promise<void>` (script `https://www.youtube.com/iframe_api`, resolves on `onYouTubeIframeAPIReady`, rejects on error or 10 s); `playStream(c) -> void` (guards against the user moving on before the API resolves); `stopStream()`. `openViewer()` branches on `isStream(c)`: sets `dlg.classList` `stream`, no picture interval, no preload/remember/showLatest for streams; footer arrows + `#vyt` shown via `.stream` CSS; offline and load-failure copy as above.
  - Data note copy; `#njlink` in `#searchPanel`; stream map markers radius 9, `color '#ee352e'`, weight 3, white fill; `startRoute` passes `state.cams.filter(c => !isStream(c))` to `camsAlongRoute`.
  - `.vfoot` gets the stage's swipe handlers; `#vprev2/#vnext2` call `step(-1/1)`.
- [ ] **Step 5: Run** the streams suite → all `ok`; then **Run all suites (local)** → all pass.
- [ ] **Step 6: Real-embed check (once, by hand):** `python3 server.py --port 8123` in the background, Playwright opens `http://localhost:8123/#cam-yt-ZxCeWQ3Lcig`, waits 12 s; inside the player frame a `video` has `currentTime > 0` and `!paused`. Stop the server.
- [ ] **Step 7: Commit** (`streams.js index.html tests/streams.test.js tests/app.test.js README.md`) "Live video streams from EarthCam, and a New Jersey cameras link".
- [ ] **Step 8: Ship (S)**, polling `https://usersektax.github.io/nyc-traffic-cams/streams.js` for the marker `ZxCeWQ3Lcig`.

### Task 2: Replay the last minute

**Files:**
- Create: `tests/replay.test.js`
- Modify: `index.html`, `README.md`

**Interfaces:**
- Consumes: `isStream(c)`, `stopStream()` (Task 1).
- Produces: `#vreplay` (contains `#vscrub` range input, `#vlive` button, `#vago` text) between `#vstage` and `.vfoot`; overlay `canvas#vrp` inside `#vstage`; `clearReplay() -> void` (called by `openViewer` and the dialog's close handler).

- [ ] **Step 1: Write `tests/replay.test.js`.** Context with `page.clock.install()` before `goto`; route DOT picture requests to fixture JPEGs answered instantly (alternate two fixtures so pictures differ). Open the first camera via `#cam-<id>`. Advance with a loop of `await page.clock.runFor(1000); await page.waitForTimeout(30)`. Checks:
  - after 1 step `#vreplay` hidden; after 5 steps visible and `#vscrub` max ≥ 3.
  - set `#vscrub` to `0` (evaluate: set value, dispatch `input`) → `#vrp` visible, `#vstatus` matches `/^Replay · \d+ s ago$/`.
  - 3 more steps → still `Replay · …` and `#vrp` still visible (live checks continue underneath: DOT picture requests keep arriving).
  - `#vlive` → `#vrp` hidden, `#vstatus` matches `/^Live · checked /`, `#vscrub` value equals its max.
  - 90 more steps → `#vscrub` max ≤ 60; scrub to 0 → the `<n>` in `Replay · <n> s ago` ≤ 60.
  - `ArrowRight` (next camera) → `#vreplay` hidden; Esc then reopen → hidden.
  - opening a stream (with Task 1's fake YT) → `#vreplay` hidden.
  - no script errors.
- [ ] **Step 2: Run** `node tests/replay.test.js file://$PWD/index.html` → FAIL (`#vreplay` missing).
- [ ] **Step 3: Implement:** `const replay = {frames: [], at: null}` (`frames: {img, t}`; `at` = index or `null` for live). Each successful `viewerFrame` pushes the new stage image, drops frames older than 60 000 ms (shifting `at`, floored at 0). `#vreplay` hidden for streams and while fewer than 2 frames. Scrub `input`: last index → live; else draw `frames[at].img` onto `#vrp` (absolute, covers the stage, under the arrows) and show `Replay · <n> s ago` in `#vstatus` and `#vago`; `viewerFrame` must not overwrite the status while `at !== null`. `#vlive` returns to live. `clearReplay()` empties frames, hides `#vrp` and `#vreplay`.
- [ ] **Step 4: Run** replay suite → all `ok`; **Run all suites (local)** → all pass.
- [ ] **Step 5: Commit** "Replay the last minute of a camera in the viewer"; README Viewer bullet mentions Replay.
- [ ] **Step 6: Ship (S)** with marker `id="vreplay"`.

### Task 3: Auto tour (and the viewer's footer actions)

**Files:**
- Create: `tests/tour.test.js`
- Modify: `index.html`, `README.md`

**Interfaces:**
- Consumes: `step(dir)`, `stopStream()`.
- Produces: footer action row `.vacts` holding `#vtour`, `#vroute` (moved here from the header, same id) and later `#vshare` (Task 6); `startTour()`, `stopTour()`, `TOUR_MS = 10000`; user-driven steps call `nudgeTour()` to restart the 10 s.

- [ ] **Step 1: Write `tests/tour.test.js`** (`page.clock.install()` before `goto`; fixture pictures as in Task 2). Checks:
  - `#vroute` is inside `.vfoot` and not inside `.vhead`.
  - Brooklyn filter, open its first camera, click `#vtour` → `aria-pressed="true"`, text `■ Stop`.
  - `runFor(10000)` → `#vname` is Brooklyn's second camera; `runFor(10000)` → third.
  - `runFor(5000)`, press `ArrowRight` (fourth), `runFor(6000)` → still fourth; `runFor(5000)` → fifth.
  - Esc → reopen any camera → `#vtour` `aria-pressed="false"`, text `▶ Tour`.
  - One-item list: search a name matching exactly one camera, open it, start tour, `runFor(25000)` → same camera, no errors.
  - Saved with two starred cameras, tour, unstar both via `#vstar` while touring, `runFor(20000)` → no script errors.
  - Wake lock: with `navigator.wakeLock.request` stubbed by init script to record calls → one `'screen'` request on start, `release()` called on stop.
  - no script errors.
- [ ] **Step 2: Run** → FAIL (`#vroute` still in header).
- [ ] **Step 3: Implement:** move `#vroute` into `.vacts` in `.vfoot` (before the Google Maps link); `#vtour` button; `startTour`/`stopTour`/`nudgeTour`; prev/next buttons, keys and swipes call `nudgeTour()`; dialog close calls `stopTour()`; wake lock requested on start and re-requested on `visibilitychange` while touring, released on stop. Tour advances with `step(1)`; when the list is empty or the open item is gone, `step` must not throw.
- [ ] **Step 4: Run** tour suite → all `ok`; **Run all suites (local)** → all pass (route suite clicks `#vroute` by id).
- [ ] **Step 5: Commit** "Auto tour in the viewer; Route moves to the viewer's footer"; README mentions Tour.
- [ ] **Step 6: Ship (S)** with marker `id="vtour"`.

### Task 4: Landscape viewer on phones

**Files:**
- Modify: `index.html`, `tests/iphone.test.js`, `README.md`

**Interfaces:**
- Consumes: `.stream` class on the dialog (Task 1), `#vreplay` (Task 2), `.vacts` (Task 3).
- Produces: `#vland` (inside `#vstage`: `#vlname` + `#vlclose` ✕), shown only in the landscape media query for non-streams. Media query: `(orientation: landscape) and (max-height: 500px)`.

- [ ] **Step 1: Add to `tests/iphone.test.js`** a second context `devices['iPhone 13 landscape']` (750×342) with the same full-screen stub. Checks:
  - open the first camera → `.vhead`, `.vfoot`, `#vreplay` hidden; `#vstage` height ≥ 340; no sideways overflow.
  - `#vlname` visible with the camera's name; `#vlclose` ≥ 44×44 and closes the viewer.
  - swipe left on the stage (touch events as the portrait swipe test) → `#vlname` changes.
  - open `#cam-yt-ZxCeWQ3Lcig` (fake YT as Task 1) → `.vhead` visible, `#vland` hidden, the player's top ≥ `.vhead` bottom, player bottom ≤ 342.
  - portrait context unchanged: `#vland` hidden.
- [ ] **Step 2: Run** `node tests/iphone.test.js file://$PWD/index.html` → FAIL (`.vhead` visible in landscape).
- [ ] **Step 3: Implement** the media query: dialog fills the screen with no radius; for non-streams hide `.vhead`, `.vfoot`, `#vreplay`, stage `height:100dvh; max-height:none; aspect-ratio:auto`, picture `object-fit:contain`, `#vland` shown (name bottom-left like tiles, ✕ top-right inside safe areas); for `.stream` keep `.vhead` (slim) and size the stage to the remaining height; `.vhead` also accepts swipes in landscape streams. `openViewer` fills `#vlname`.
- [ ] **Step 4: Run** iphone suite → all `ok`; **Run all suites (local)** → all pass.
- [ ] **Step 5: Commit** "Landscape viewer: turn the phone sideways for a full-screen picture"; README iPhone section mentions it.
- [ ] **Step 6: Ship (S)** with marker `id="vland"`.

### Task 5: Saved routes

**Files:**
- Modify: `index.html`, `tests/route.test.js`, `README.md`

**Interfaces:**
- Consumes: `startRoute(cam)`, `state.route`, `save()`, `refresh()`.
- Produces: `state.routes: {name, from: {lat, lng}, to: id}[]` persisted in `localStorage['nyc-cams'].routes`; `startRoute(cam, from = null)` (uses `from` instead of locating when given); `#routeSave` in the route bar; `#savedRoutes` row above `#grid` (buttons `[data-route=i]` and `[data-del=i]`).

- [ ] **Step 1: Add to `tests/route.test.js`** after the first planned route. Checks:
  - `#routeSave` visible with text `Save route`; clicking it shows a prompt `Name this route` with default `To Flatbush Ave @ Eastern Pkwy` (accept with `Home to Flatbush`).
  - End route, click `#savedBtn` → `#savedRoutes` visible containing a button `Home to Flatbush`.
  - Reload → still there.
  - `context.setGeolocation` to Queens (40.7282, -73.7949), tap the saved route → `#routeinfo` starts `Route to Flatbush Ave @ Eastern Pkwy:` and `#routeApple` href contains `saddr=40.758,-73.9855`.
  - `[data-del]` with confirm accepted → gone, and gone after reload.
  - Stale data: set localStorage `routes` to one route with `to: 'no-such-id'` and one valid route to `yt-ZxCeWQ3Lcig`, reload, Saved → only the stream route shows; no script errors.
  - Not in Saved view → `#savedRoutes` hidden.
- [ ] **Step 2: Run** route suite → FAIL (`#routeSave` missing).
- [ ] **Step 3: Implement:** `startRoute(cam, from)`; `#routeSave` (prompt; blank or cancel saves nothing; `say('Saved “<name>”.')`); `renderSavedRoutes()` from `refresh()` showing the row only when `state.filter === 'fav' && !state.route`, skipping routes whose `to` isn't in `state.byId`; tap → `startRoute(state.byId.get(r.to), r.from)`; delete with `confirm('Delete “<name>”?')`; `save()` stores `routes`.
- [ ] **Step 4: Run** route suite → all `ok`; **Run all suites (local)** → all pass.
- [ ] **Step 5: Commit** "Saved routes: save a route and re-run it from the Saved list"; README Route bullet mentions it.
- [ ] **Step 6: Ship (S)** with marker `id="routeSave"`.

### Task 6: Share links

**Files:**
- Create: `tests/share.test.js`
- Modify: `index.html`, `tests/route.test.js`, `README.md`

**Interfaces:**
- Consumes: `.vacts` (Task 3), `#savedRoutes` row (Task 5), `startRoute(cam, from)` (Task 5), `dropRoute()`.
- Produces: `share(hash: string, title: string) -> void` (Web Share when `navigator.share` exists, else `navigator.clipboard.writeText` + `say('Link copied.')`, else `say(url)`); `#vshare` (viewer), `#shareSaved` (in the `#savedRoutes` row; that row now also shows in the Saved view when Saved has cameras but no routes), `#routeShare` (route bar); `state.shared: string[] | null`; `#sharedbar` with `#sharedtext`, `#sharedAdd`, `#sharedClose`; `openFromHash()` handles `#cam-<id>`, `#saved=<ids>`, `#route=<lat>,<lng>,<id>`.

- [ ] **Step 1: Write `tests/share.test.js`** with init scripts recording `navigator.clipboard.writeText` calls into `window.__copied` and (in one context) defining `navigator.share` that records into `window.__shared`. Checks:
  - viewer `#vshare` → `__copied` is the page URL without hash + `#cam-<id>`; `#vmsg` `Link copied.`
  - with `navigator.share` defined → `__shared[0].url` ends `#cam-<id>`, nothing copied.
  - star two cameras and `yt-ZxCeWQ3Lcig`, Saved, `#shareSaved` visible → copied URL ends `#saved=<id1>,<id2>,yt-ZxCeWQ3Lcig` (in Saved order).
  - fresh context opening that URL → `#sharedtext` `Shared list · 3 cameras`, 3 tiles; `#sharedAdd` → `#savedCount` `3`, Saved view showing, `#sharedbar` hidden, hash cleared.
  - fresh context, same URL, `#sharedClose` → full grid, Saved count `0`.
  - choosing a borough while a shared list shows → shared list ends.
  - `#saved=no-such-id` → `#msg` says none of the shared cameras are available; full grid; `#saved=` (empty) and `#route=abc,def,x` → no script errors, full grid.
  - no script errors.
  Add to `tests/route.test.js`: with a route showing, `#routeShare` → copied URL matches `/#route=40\.758\d*,-73\.9855\d*,<dest id>$/`; a fresh context with **no** geolocation permission opening it → `#routebar` visible and `#routeApple` contains `saddr=40.758,-73.9855`.
- [ ] **Step 2: Run** `node tests/share.test.js file://$PWD/index.html` → FAIL (`#vshare` missing).
- [ ] **Step 3: Implement:** links built as `location.href.split('#')[0] + hash`; coordinates with 5 decimals; `#saved=` ids URI-encoded and comma-joined; `openFromHash()` parses all three (unknown ids dropped; none left → `say('None of the shared cameras are available anymore.')`; bad route → `say('That route link doesn’t work.')`) and clears `#saved=`/`#route=` hashes with `history.replaceState`; `compute()` shows `state.shared` cams when set (route still wins); `setFilter` and search end the shared view; `#sharedbar` shown while `state.shared`.
- [ ] **Step 4: Run** share and route suites → all `ok`; **Run all suites (local)** → all pass.
- [ ] **Step 5: Commit** "Share a camera, your Saved list or a route as a link"; README gets a Share bullet.
- [ ] **Step 6: Ship (S)** with marker `id="vshare"`.

### Task 7: Weekly camera list update

**Files:**
- Create: `.github/workflows/update-cameras.yml`, `tests/update_test.py`
- Modify: `server.py`, `README.md`

**Interfaces:**
- Produces: `write_bundle(cams: list[dict], path: Path, min_count: int = 0) -> bool` (False = refused or unchanged; never writes on refusal); `fetch_cameras()` unchanged; CLI `python3 server.py --update [--min N]` exits 1 when refused, 0 otherwise, printing `Saved N cameras …`, `No changes (N cameras).` or `Refused: only N cameras (need at least M).`

- [ ] **Step 1: Write `tests/update_test.py`** (stdlib `unittest`, temp dir, fake camera dicts). Tests:
  - `test_writes_new_list`: empty dir, 3 cams, min 0 → True; file contains `window.NYC_CAMERAS` and all 3 ids.
  - `test_refuses_short_list`: existing file, 2 cams, min 500 → False; file bytes unchanged.
  - `test_unchanged_list_not_rewritten`: write, then same cams again → False; file bytes (including the saved date) unchanged.
  - `test_changed_list_rewritten`: write, then one cam renamed → True; new name present.
- [ ] **Step 2: Run** `python3 -m unittest -q tests/update_test.py` → FAIL (`write_bundle` takes no arguments).
- [ ] **Step 3: Implement** the new `write_bundle` (compare the camera rows of the existing file, ignoring its header lines) and `--min`; keep the bundle format identical.
- [ ] **Step 4: Run** unittest → OK; `python3 server.py --update --min 100000` → exit 1, `git diff --quiet cameras.js`; `python3 server.py --update --min 500` → exit 0.
- [ ] **Step 5: Create the workflow**: triggers `schedule: cron '17 9 * * 1'` and `workflow_dispatch`; `permissions: contents: write`; steps: `actions/checkout@v4`, `python3 server.py --update --min 500`, then commit `cameras.js` as `github-actions[bot]` with message `Update camera list` and push only if it changed.
- [ ] **Step 6: Commit** "Weekly camera list update (GitHub Actions)"; README Run section mentions it.
- [ ] **Step 7: Ship (S)** with marker: the workflow file is on `main` (`git ls-remote` + `gh api repos/UserSektax/nyc-traffic-cams/contents/.github/workflows/update-cameras.yml` → 200). If the proxy refuses to push the workflow, move it out of this commit into `docs/update-cameras.yml`, ship the rest, and tell the user how to add it on github.com (Add file → Create new file → `.github/workflows/update-cameras.yml` → paste).

### Task 8: Final review and handoff

- [ ] **Step 1:** self-review of `main`'s full diff since `c0eb906` (review package), recording minors and rulings in the ledger.
- [ ] **Step 2:** **Run all suites** against the live site → all pass.
- [ ] **Step 3:** delete the ledger workspace; report to the user: what shipped, calls made during building, deferred minors, the leftover `faster-viewer` branch, and the workflow status.
