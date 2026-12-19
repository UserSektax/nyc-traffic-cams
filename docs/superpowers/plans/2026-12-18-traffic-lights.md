# Traffic Light Colours Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the current colour of the traffic lights visible in about 20 NYC DOT camera pictures, in the grid, the viewer and on the map. The colour is read from the pictures through a small relay.

**Architecture:**
- `lights.js` holds the relay address and, for each camera, the hand-marked box around its signal and the direction that signal controls.
- The page fetches light cameras' pictures through the relay, which adds the CORS header NYC DOT lacks. It counts red, amber and green lamp pixels inside the box and shows the result. Picture display is untouched: the reading runs separately, so a failed reading never blanks a picture.
- The relay is a Cloudflare Worker (`relay/worker.js`). It passes only NYC DOT camera pictures, only to this app's site.

**Tech Stack:**
- Page: the existing single `index.html` (inline CSS and JS in one `{ }` block) and Leaflet 1.9.4.
- Tests: Playwright tests in `tests/*.test.js`, plus Node 22's built-in `node:test` for the Worker.
- Calibration: Python with numpy and PIL, in the scratchpad only, never committed.

**Spec:** `docs/superpowers/specs/2026-12-18-traffic-lights-design.md`

## Global Constraints

- Feature off unless `window.NYC_LIGHTS.relay` is a non-empty URL. When it is off there is no chip, no square, no viewer line, no pin colour and no relay request: "No change to anything else when the relay isn't set up".
- Exact copy:
  - Viewer note: `Read from the camera picture, about 2 s behind`.
  - Note under the filter line: `Read from the camera picture, about 2 s behind. Gray: can’t tell right now. Always go by the real light.`
  - Viewer colour words: `Red`, `Yellow`, `Green`, `Can’t tell`.
  - Tile label: `Light: red` / `Light: yellow` / `Light: green` / `Light: can’t tell`.
- Never presented as a substitute for the real light. Nothing encourages use while driving: no sounds, no alerts, no countdowns, no predictions.
- Relay rules:
  - Only `GET /<camera uuid>`.
  - Only these Origins: `https://usersektax.github.io` and `http://localhost:8000` (server.py).
  - The only upstream is `https://webcams.nyctmc.org/api/cameras/<uuid>/image`.
- Reading rates:
  - Viewer: every `LIGHT_VIEWER_MS = 2000` while open, whatever the Refresh setting (like the viewer picture).
  - Tiles and map pins: every `max(state.rate * 1000, LIGHT_TILE_MS)` with `LIGHT_TILE_MS = 4000`. None when Refresh is Paused.
  - Nothing while the tab is hidden.
- Signal colours: red `#ec4a2c`, yellow `#f2b630`, green `#3fbf5f`, unlit cell `#57534a`, housing `var(--ink)`.
- Theme rules from earlier work still hold: square corners, uppercase chips, no new fonts, original artwork only.
- No new runtime dependencies, and no build step.

## Review Focus

1. **A lights.js entry whose camera has left cameras.js** (after a weekly update): the entry is ignored and the counts exclude it, with no error. Tested in Task 2.
2. **Relay down, over quota, slow or answering non-images:** the square goes gray, the picture still shows, nothing is thrown and no reading hangs. A 5 s timeout handles this. Tested in Task 2.
3. **Replay in the viewer:** the live light must not sit beside an old picture, so `#vlight` hides while replaying and returns on Live. Tested in Task 3.
4. **Fast swiping and tour steps:** a reading that finishes after you've moved to another camera must not paint the new camera's line. Tested in Task 3.
5. **Paused Refresh and hidden tab:** no tile or pin readings run, so data use matches the user's setting. Tested in Task 2.

---

### Task 1: Light data and real fixture pictures

**Files:**
- Create: `lights.js`
- Create: `tests/fixtures/lights/index.json` and `tests/fixtures/lights/*.jpg`
- Create: `tests/lights-data.test.js`
- Scratch only, not committed: `/tmp/claude-0/s/856949583888/scratchpad/lights/` (`sheet.py`, `capture.py`, `analyze.py` and `verify.py` exist already; add `mirror.py` and `fixtures.py`)

**Interfaces:**
- Produces:
  ```js
  window.NYC_LIGHTS = {checked: 'YYYY-MM-DD', relay: '', lights: [{id: '<camera uuid>', dir: '1 Ave northbound', box: [x, y, w, h]}]}
  ```
  - `box` is in 352×240 picture pixels and covers the whole signal head with 2 px to spare.
  - `relay` stays `''` until Task 5.
- Produces: `tests/fixtures/lights/index.json` = `[{id, file, color}]`, where `color ∈ {'red','yellow','green'}` and `file` is a raw NYC DOT JPEG, byte for byte.

- [ ] **Step 1: Write the failing data test `tests/lights-data.test.js`.** It is plain Node with no browser and no argv: load `cameras.js` and `lights.js` in a `vm` context, and use a local `check(cond,label)` helper. Assertions:
  - `relay === '' || /^https:\/\/[^/]+$/.test(relay)` (no trailing slash).
  - `18 <= lights.length <= 40`, and the ids are unique.
  - Every id is in `NYC_CAMERAS.cameras`.
  - `dir` matches `/^\S.* (northbound|southbound|eastbound|westbound)$/`.
  - `box` is 4 integers with `x>=0`, `y>=0`, `x+w<=352`, `y+h<=240`, `3<=w<=24` and `3<=h<=30`.
  - The fixture index has at least 4 entries, including at least one `red` and one `green`. Every id is in lights. Every file exists and starts with bytes `FF D8`.
- [ ] **Step 2: Run it.** Run `node tests/lights-data.test.js`. Expected: FAIL (lights.js missing).
- [ ] **Step 3: Find more signals.**
  - Run the scratch pipeline on new candidates in batches of about 20, until at least 18 cameras are confirmed by eye. Aim for 20.
  - The pipeline: `sheet.py` makes the contact sheet; pick cameras looking along an avenue with a signal facing them. Then `capture.py 50`, then `analyze.py`, then `verify.py`.
  - Candidates:
    - first, the Manhattan avenue cameras not yet tried (Lexington, Park, Madison, 5–9 Aves, Broadway, Amsterdam, Columbus, York);
    - then wide boulevards: Queens Blvd, Atlantic Ave, Flatbush Ave, Grand Concourse.
  - Already kept: 1 Ave @ 124 St, 1 Ave @ 96 St, 1 Ave @ E. Houston St, 10 Ave @ 49 St, 11 Ave @ 57 St, 2 Ave @ 23 St, 2 Ave @ 36 St-Midtown Tunnel and 3 Ave @ 14 St. Also 11 Ave/Rt 9A @ 14 St, whose box is marked by hand left of the detection.
  - Already dropped: 1 Ave @ 14 St, 1 Ave @ 86 St and 2 Ave @ 79 St.
  - `capture.py` needs its `picks`/`idx` lines pointed at the new sheet each batch.
- [ ] **Step 4: Check each box with the in-app rule.** Write `mirror.py`, a numpy copy of Task 2's `classifyBox`; the masks and the winner rule are in Task 2, Step 3. Run it on every kept camera's `frames/<id>.npy` over its box, printing one letter per new picture (R, Y, G or ·).
  - Keep a camera only if at least 80% of its pictures are known and its colour changes at most 8 times in 50 pictures. Fewer is fine; a light cycle is about 90 s.
  - Grow or shrink a box by hand when a nearby tail light or street lamp leaks in.
- [ ] **Step 5: Write `lights.js`.**
  - A header comment says what the file is and how a box was marked.
  - Then `checked` (today), `relay: ''` and the kept entries sorted by camera name.
  - `dir` is the street the signal faces along, plus the direction of the traffic it controls: the camera's view direction, since the lit face points back at the camera. Example: `'2 Ave southbound'`.
  - Check one-way avenues against the known directions: 1, 3, Madison, 6, 8 and 10 Aves run north; 2, Lexington, 5, 7 and 9 Aves run south.
  - Drop any camera whose direction can't be settled from the picture.
- [ ] **Step 6: Save the fixtures.** Write `fixtures.py`: it polls 2–3 kept cameras every 2 s for up to 5 minutes and saves the raw response bytes when `mirror.py`'s rule reads red, green or yellow. It writes `tests/fixtures/lights/<short name>-<color>.jpg` plus `index.json`. It needs at least one red and one green per camera, and a yellow if one is caught.
- [ ] **Step 7: Run the data test.** Run `node tests/lights-data.test.js`. Expected: every line `ok`, exit 0.
- [ ] **Step 8: Commit.** Run `git add lights.js tests/lights-data.test.js tests/fixtures/lights && git commit -m "Traffic light data: hand-checked signal boxes for N cameras"`.

### Task 2: Reading lights in the grid, the Lights filter and the note

**Files:**
- Modify: `index.html` (markup, CSS and the script block)
- Create: `tests/lights.test.js`
- Modify: `tests/lib.js` (add a `lightsSetup` helper)

**Interfaces:**
- Consumes: `window.NYC_LIGHTS` (Task 1), the fixture index, and the existing `visible` set, `state`, `frame` and `refresh`.
- Produces (inside the script block, used by Task 3):
  - `const LIGHTS: Map<id, {dir, box}>`, filled after `loadCameras()` with only the ids found in `state.byId`.
  - `lightsOn(): boolean`, true when the relay is non-empty and `LIGHTS.size > 0`.
  - `async readLight(id): Promise<'red'|'yellow'|'green'|'unknown'>`.
  - `setLight(id, color)`: stores the colour in `lightState: Map<id, color>` and repaints every `.sig[data-for="<id>"]`. Task 3 adds the pin to this.
  - `sigHtml(id): string`, the mini signal `<span class="sig" data-for="…" data-light="unknown" role="img" aria-label="Light: can’t tell"><i></i><i></i><i></i></span>`.
  - `lightTick()`, run on its own interval.
- Produces (tests/lib.js):
  ```js
  lightsSetup(ctx, {relay = 'https://relay.invalid', pictures = {}}) -> {requests: string[]}
  ```
  - An init script makes `window.NYC_LIGHTS` keep whatever lights.js sets but with `relay` replaced (`Object.defineProperty` with get and set).
  - Routes `relay/**` to `pictures[id]`, looked up when each request arrives so a test can swap pictures mid-run. Each value is a Buffer, or an async function returning `{status, body, contentType}` (one that never resolves leaves the request hanging). Unlisted ids get a gray JPEG.
  - Every response carries `Access-Control-Allow-Origin: *`. Each requested id is pushed onto `requests`.
  - Routes NYC DOT pictures to a gray JPEG, so the display path never needs the network.

- [ ] **Step 1: Write the failing test `tests/lights.test.js`.** It uses the Task 1 fixtures; a red-fixture camera is "R" and a green-fixture camera is "G". Checks, each in its own page:
  - `feature off without a relay`: with relay `''` there is no `[data-filter=lights]`, no `.sig`, and no relay request after 5 s on All.
  - `Lights chip counts the light cameras`: the chip's `small` equals the number of lights.js ids found in `NYC_CAMERAS`.
  - `an entry for a camera that has gone is ignored`: an init script appends `{id:'00000000-0000-0000-0000-000000000000', …}`. The count is unchanged, and there are no page errors.
  - `Lights lists only light cameras` (the tile ids equal the lights ids) `and shows the note`: `#lightnote` is visible with the exact copy.
  - `tiles read red and green from the camera picture`: R's `.sig` reaches `data-light="red"` with aria-label `Light: red`, and G's reaches green. Wait up to 8 s.
  - `a yellow picture reads yellow`: only if a yellow fixture exists.
  - `a plain gray picture reads can’t tell`.
  - `a light that changes is repainted`: switch R's picture to G's green fixture; R reaches green within 8 s.
  - `relay failure leaves the picture and shows gray`. The relay answers 500 for R, `text/html` for G, and never answers for a third camera (the route does not fulfil). All three are `unknown` within 8 s, and R's `.shot` still has an `img`. Allow 8 s for the hung one: the timeout is 5 s.
  - `paused refresh reads no tiles`: set Refresh to Paused, then clear `requests`; it has 0 entries after 9 s.
  - `hidden tab reads nothing`: an init script overrides `document.hidden` to `true` and the page fires `visibilitychange`; 0 requests after 9 s.
  - `only tiles on screen are read`: at the iPhone 13 size in the Lights list, no request in 9 s for the last tile's id.
  - `square shows the lit cell in the right place`: for red, the first `i`'s background is `rgb(236, 74, 44)` and the other two are `rgb(87, 83, 74)`. Green lights the third cell, and yellow the second.
  - `no script errors` on the normal pages.
- [ ] **Step 2: Run it.** Run `node tests/lights.test.js "file://$PWD/index.html"`. Expected: FAIL at the chip check; the off check passes already.
- [ ] **Step 3: Implement in `index.html`.**
  - `<script src="lights.js"></script>` after `streams.js`.
  - Markup: `<p id="lightnote" hidden>` right after `#filterline`.
  - CSS: `.sig` (inline-grid, 1px gap, 2px padding, ink housing, `flex:none`) with 5×5 cells. The cell colours come from Global Constraints, through `.sig[data-light=red] i:nth-child(1)`, `[data-light=yellow] i:nth-child(2)`, `[data-light=green] i:nth-child(3)` and `[data-light=all]`. The chip icon lights all three cells.
  - `LIGHTS`, `lightsOn()`, `lightState`, `setLight` and `sigHtml` as in Interfaces.
  - `tileHtml`: `sigHtml(c.id)` goes right after the borough bullet when `lightsOn() && LIGHTS.has(c.id)`. It is painted from `lightState` if a reading exists.
  - `renderChips`: when `lightsOn()`, add `['lights', '<span class="sig" data-light="all" aria-hidden="true"><i></i><i></i><i></i></span><span>Lights</span> <small>N</small>', '']` before Streams.
  - `compute`: `f === 'lights' ? LIGHTS.has(c.id) && !isStream(c)`.
  - `renderFilterLine`: add `'Lights'`. `#lightnote` is visible when `state.filter === 'lights' && lightsOn() && !state.route && !state.shared`.
  - `readLight(id)`:
    - Fetch `${relay}/${encodeURIComponent(id)}?t=${Date.now()}` with `{cache:'no-store'}` and an `AbortController` timeout of 5000 ms.
    - Require `r.ok` and a `content-type` starting `image/`.
    - Then `createImageBitmap(blob)`, and draw it onto one reusable canvas (`getContext('2d', {willReadFrequently: true})`) sized to the bitmap.
    - Scale the box by `bitmap.width/352` and `bitmap.height/240`. `getImageData` of the scaled box goes to `classifyBox`.
    - Any throw gives `'unknown'`.
    - An `inflight` Set skips an id already being read.
  - `classifyBox(rgba: Uint8ClampedArray) -> color`. This is the rule `mirror.py` copies, so keep them identical:
    ```
    per pixel r,g,b:
      red   if r>=140 && r>=1.7*g && r>=1.5*b
      amber if r>=170 && g>=0.45*r && g<=0.85*r && b<=0.45*r
      green if g>=110 && g>=1.4*r && b<=1.4*g
    (a pixel may count for both red and amber)
    best = the colour with the most pixels; second = the next count
    return best if count(best) >= 2 && count(best) >= 2*second, else 'unknown'   (amber is returned as 'yellow')
    ```
  - `lightTick()`:
    - Return early if `document.hidden`, `!lightsOn()`, `state.rate === 0` or `state.view !== 'grid'`, or if the viewer is open (Task 3 reads the open camera itself).
    - Otherwise, for each tile in `visible` with `LIGHTS.has(id)`, run `readLight(id).then(c => setLight(id, c))`.
    - Its interval is `max(state.rate*1000, LIGHT_TILE_MS)`. `schedule()` resets it whenever the Refresh setting changes, and it also runs once right after `renderGrid()`.
  - A `visibilitychange` back to visible runs `lightTick()` once.
- [ ] **Step 4: Add `lightsSetup` to `tests/lib.js` and run.** Run `node tests/lights.test.js "file://$PWD/index.html"`. Expected: every check `ok`.
- [ ] **Step 5: Run the existing suites.** They are unchanged, since lights.js's relay is `''`.
  - Run: `for t in app iphone route streams replay tour share theme; do node tests/$t.test.js "file://$PWD/index.html" > /tmp/claude-0/s/856949583888/scratchpad/$t.log 2>&1 || echo "FAIL $t"; done`
  - Expected: no `FAIL` lines.
- [ ] **Step 6: Commit.** Run `git add index.html tests/lights.test.js tests/lib.js && git commit -m "Lights: read signal colours from camera pictures in the grid"`.

### Task 3: The viewer line and coloured map pins

**Files:**
- Modify: `index.html`
- Modify: `tests/lights.test.js`

**Interfaces:**
- Consumes: from Task 2, `LIGHTS`, `lightsOn`, `readLight`, `setLight`, `lightState`, `sigHtml` and `lightTick`.
- Produces:
  - `#vlight`: `<p id="vlight" hidden>`, holding a `.sig`, `<b id="vlcolor">`, ` · `, `<span id="vldir">` and `<small>Read from the camera picture, about 2 s behind</small>`. It is placed in `.vfoot` right after `#vstatus`, with its own full line.
  - In `#vland`, a `.sig` before `#vlname`.
  - `pins: Map<id, marker>`.

- [ ] **Step 1: Add the failing checks to `tests/lights.test.js`:**
  - `viewer shows the light, its direction and the note`: open R (by clicking its tile). `#vlight` is visible, `#vlcolor` reaches `Red` within 6 s, `#vldir` equals R's lights.js `dir`, and the small text is exact.
  - `viewer reads about every 2 s`: with R open, R gets at least 3 requests in 7 s.
  - `viewer line follows a change`: switch R to green, and `#vlcolor` reaches `Green` within 6 s.
  - `viewer line hides for other cameras`: `#vlight` is hidden for a non-light camera and for a stream.
  - `a late reading doesn't paint the next camera`:
    - R's relay route waits 3 s, then answers red.
    - Open R, then press → within 0.5 s to a non-light camera. `#vlight` stays hidden.
    - Then open G. `#vlcolor` never shows `Red` in the next 4 s, sampled every 200 ms.
  - `replay hides the live light`: on R, drag `#vscrub` to its start. `#vlight` is hidden; press `#vlive` and it is visible again.
  - `landscape shows the light on the picture`: at a 844×390 viewport, the `#vland .sig` is visible with `data-light="red"`.
  - `map pins take the light's colour`:
    - At zoom 11 the pins overlap, so every light camera gets the same synthetic picture: `makeJpeg(browser, 'rgb(255,40,30)')` reads red in any box, and `makeJpeg(browser, 'rgb(40,220,120)')` reads green.
    - In the Lights list, choose Map, then wait 8 s. A pixel scan of a screenshot finds at least 20 pixels within ±10 per channel of `rgb(236,74,44)`.
    - After switching every picture to green, within 9 s the red count drops under 20 and at least 20 pixels match `rgb(63,191,95)`.
  - `map pins stay ink with the feature off`: relay `''` gives 0 red-signal pixels.
- [ ] **Step 2: Run it.** Run `node tests/lights.test.js "file://$PWD/index.html"`. Expected: FAIL at the viewer check; Task 2's checks still pass.
- [ ] **Step 3: Implement.**
  - `openViewer`: when `lightsOn() && LIGHTS.has(c.id) && !isStream(c)`:
    - Set `data-for` on both viewer `.sig`s and paint them from `lightState`.
    - Fill `#vldir` and show `#vlight`.
    - Run `viewerLight()` now and every `LIGHT_VIEWER_MS` (`ltimer`). Otherwise hide `#vlight`, hide `#vland .sig` and clear `ltimer`.
  - On close, clear `ltimer`.
  - `viewerLight()`: capture `const id = state.open.id`, skip when hidden, then `readLight(id).then(c => { setLight(id, c); })`. It needs no staleness check, because `setLight` paints only elements whose `data-for` equals that id.
  - `#vlcolor` text comes from `{red:'Red', yellow:'Yellow', green:'Green', unknown:'Can’t tell'}`. `setLight` updates it only when `state.open?.id === id`.
  - Replay: `showReplay` sets `#vlight.hidden = true`, and `goLive` restores it for a light camera.
  - `drawMarkers`: clear `pins` first. For a light camera with the feature on, use `{radius: 7, weight: 2, color: '#e4dfca', fillColor: SIG[lightState.get(id)] || '#3b3830', fillOpacity: 1}` and record the marker in `pins`.
  - `setLight` calls `pins.get(id)?.setStyle({fillColor: SIG[color] || '#3b3830'})`, where `SIG = {red:'#ec4a2c', yellow:'#f2b630', green:'#3fbf5f'}`.
  - `lightTick` in map view: read light cameras in `state.list` whose position is inside `map.getBounds()`. Same skip rules, except the grid-only rule.
- [ ] **Step 4: Run it.** Run `node tests/lights.test.js "file://$PWD/index.html"`. Expected: every check `ok`.
- [ ] **Step 5: Run the existing suites.** Run the same command as Task 2, Step 5. Expected: no `FAIL` lines.
- [ ] **Step 6: Commit.** Run `git add index.html tests/lights.test.js && git commit -m "Lights: viewer line with direction, coloured map pins"`.

### Task 4: The relay Worker, its tests and the docs

**Files:**
- Create: `relay/worker.js`, `relay/worker.test.mjs` and `relay/README.md`
- Modify: `README.md`

**Interfaces:**
- Produces: `relay/worker.js`, an ES module whose `export default {async fetch(request)}` serves `GET /<uuid>`. It is used by Task 5 (deploy) and by the page's `readLight` (`${relay}/${id}?t=…`, where the query string is ignored).

- [ ] **Step 1: Write the failing test `relay/worker.test.mjs`.** It uses `node:test` and `node:assert/strict`, and stubs `globalThis.fetch` to record the URL. `ID` is a valid lowercase UUID; `O` is `https://usersektax.github.io`.
  - `relays a camera picture to the app`: `GET https://r.example/${ID}?t=1` with `Origin: O` returns 200, `access-control-allow-origin === O`, `vary` including `Origin`, `cache-control === 'no-store'`, `content-type === 'image/jpeg'` and the same body bytes. The upstream URL starts with `https://webcams.nyctmc.org/api/cameras/${ID}/image`.
  - `allows the local server`: `Origin: http://localhost:8000` returns 200.
  - `refuses other sites`: `Origin: https://evil.example` returns 403, and so does a request with no Origin. Neither calls fetch.
  - `refuses anything but a camera id`:
    - Paths `/abc`, `/../api`, `/${ID}/x`, `/%2e%2e%2f${ID}` and `/` return 404 without calling fetch.
    - An uppercase UUID is allowed and passes through lowercased.
  - `only GET`: POST and HEAD return 405.
  - `upstream trouble is a 502 the page can read`: upstream 500, upstream `text/html`, and fetch throwing each return 502 with `access-control-allow-origin === O`.
- [ ] **Step 2: Run it.** Run `node --test relay/`. Expected: FAIL (`worker.js` missing).
- [ ] **Step 3: Implement `relay/worker.js`.**
  - `ORIGINS = new Set(['https://usersektax.github.io', 'http://localhost:8000'])` and UUID regex `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`, tested against `decodeURIComponent` of the path after its one leading `/`.
  - Check in this order: method, then Origin, then path.
  - Upstream fetch is `…/image?t=${Date.now()}` with `{cache: 'no-store'}`.
  - The response passes the upstream body and headers through as listed in Step 1.
  - Comments at the top say what it is, why it exists (no CORS on NYC DOT) and that it serves nothing else.
- [ ] **Step 4: Run it.** Run `node --test relay/`. Expected: all tests pass.
- [ ] **Step 5: Write the docs.**
  - `relay/README.md`, dashboard steps for someone on a phone:
    1. Sign up free at Cloudflare.
    2. Workers & Pages → Create → "Hello World" Worker, named `nyc-lights-relay`.
    3. Edit code, paste `worker.js`, Deploy.
    4. Copy the `https://nyc-lights-relay.<name>.workers.dev` address into `lights.js` → `relay`.
    - Plus the free limits (100,000 requests a day). Past them, lights go gray until the next day; nothing breaks and nothing is charged.
  - `README.md`:
    - A **Lights** feature paragraph: what it reads, honesty and safety, and that the feature is off without the relay.
    - `lights.js` in the files list, if there is one.
    - The new tests in the test list: `node tests/lights.test.js …` (lights; the relay is stubbed), `node tests/lights-data.test.js` and `node --test relay/`.
- [ ] **Step 6: Commit.** Run `git add relay README.md && git commit -m "Lights relay: Cloudflare Worker that passes NYC DOT pictures to the app"`.

### Task 5: Put the relay up and switch the feature on

**Files:**
- Modify: `lights.js` (`relay`)
- Create: `tests/relay-live.test.js`

**Interfaces:**
- Consumes: `relay/worker.js` (Task 4).
- Produces: a deployed Worker at `https://nyc-lights-relay.<subdomain>.workers.dev`, with its address in `lights.js`.

- [ ] **Step 1: Get access.**
  - Say in chat which secret is needed and why: a Cloudflare API token from the "Edit Cloudflare Workers" template, for host `api.cloudflare.com`, to put the relay up.
  - Then call `request_credential` with host `api.cloudflare.com` and type bearer. Never ask for it in chat.
  - If the user can't, point them to `relay/README.md` and wait for the address.
- [ ] **Step 2: Deploy with curl through the proxy.**
  1. `GET /client/v4/accounts` gives the account id.
  2. `GET /accounts/{id}/workers/subdomain`. If there is none, `PUT` one with a neutral random name such as `nyc-cams-` plus 4 random letters; nothing personal goes in it.
  3. `PUT /accounts/{id}/workers/scripts/nyc-lights-relay` as multipart: metadata `{"main_module":"worker.js","compatibility_date":"2026-12-01"}` and part `worker.js` (`application/javascript+module`).
  4. `POST …/scripts/nyc-lights-relay/subdomain` with `{"enabled":true}`.

  Expected: each answer has `"success":true`.
- [ ] **Step 3: Check the relay itself.**
  - `curl -s -o /dev/null -w '%{http_code} %{content_type}' -H 'Origin: https://usersektax.github.io' <relay>/<1 Ave @ 96 St id>` should give `200 image/jpeg`.
  - The same request without the Origin should give `403`.
  - If the proxy refuses `*.workers.dev`, follow `get_environment` and `update_environment` to add exactly that host. If that's declined, rely on Step 5's live-site check.
- [ ] **Step 4: Write the failing test `tests/relay-live.test.js`.** It uses the real relay and real NYC DOT, and never asserts which colour a light is.
  - Serve the local files under `https://usersektax.github.io/nyc-traffic-cams/` with `ctx.route` reading from disk, so the page has the app's real Origin.
  - Open the Lights list.
  - Check: every relay response is 200 with `access-control-allow-origin` equal to the github.io origin, and every visible `.sig` gets a `data-light` from the four values within 15 s.

  Run it before setting `relay`. Expected: FAIL (no Lights chip).
- [ ] **Step 5: Set the relay and run everything.** Put the address in `lights.js` → `relay`. Then:
  - `node tests/relay-live.test.js "https://usersektax.github.io/nyc-traffic-cams/"` should pass.
  - All Playwright suites, plus `node tests/lights-data.test.js`, `node --test relay/` and `python3 -m unittest -q tests/update_test.py`, should pass.
- [ ] **Step 6: Commit.** Run `git add lights.js tests/relay-live.test.js && git commit -m "Lights on: relay address set"` and add the test to the README list in the same commit.

## After the plan: ship and check daylight

These run after the final review.
- Merge to main and push, then wait for the Pages build. Run `tests/lights.test.js`, `tests/relay-live.test.js` and `tests/app.test.js` against the live URL.
- Look at the live Lights list by eye: read about 6 cameras' squares against their pictures, and report what share agree.
- Schedule a daylight check for 11:30 AM ET on 2026-12-19 with `send_later`. It captures with `capture.py` on the kept cameras and runs `mirror.py`.
  - If fewer than 80% of pictures are known in daylight, tune the thresholds in `classifyBox` and `mirror.py` together. Commit with the frames' results in the message, and ship.
  - Cameras that can't be read by day get dropped from `lights.js`.
