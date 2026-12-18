# Faster pictures, route to a camera, minimal layout: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the NYC camera app feel faster, add a "route to this camera" view that shows the cameras on the drive, and cut the phone layout down to one slim bar.

**Architecture:** Everything stays in `index.html`: plain CSS, and one inline script in a `{ }` block. Routing calls the free OSRM demo server from the page. The browser tests are Playwright scripts that move from scratch files into `tests/` in the repo. They run against the real NYC DOT and OSRM services.

**Tech Stack:** HTML, CSS, vanilla JS, Leaflet 1.9.4 (already lazy-loaded), OSRM HTTP API, Playwright (preinstalled, `require('playwright')`), Node.

**Spec:** `docs/superpowers/specs/2026-12-18-speed-route-minimal-design.md`

## Global Constraints

- No build step, no API keys, no accounts. Static files only: GitHub Pages serves the repo root.
- OSRM endpoint: `https://router.project-osrm.org/route/v1/driving/{lng},{lat};{lng},{lat}?overview=full&geometries=geojson`
- Apple Maps link: `https://maps.apple.com/?saddr=LAT,LNG&daddr=LAT,LNG&dirflg=d`
- "About a block" = 100 m from the route line.
- Data note, exact copy: "Live uses about 30 MB an hour for each camera on screen. The big viewer uses about 60 MB an hour."
- Route banner copy: "Route to ‹name›: ‹x.x› mi, about ‹n› min without traffic, ‹N› cameras on the way"
- Viewer status copy: "Live · checked ‹time›"
- Grid default refresh stays 10 s. "Live · 2 sec" is opt-in.
- Keep existing localStorage key `nyc-cams` and its `fav`, `rate`, `size` and `view` fields. `filter` is no longer read.
- Every new control is at least 44 px tall and keeps a visible focus ring. Values from data go through `esc()` or `textContent`.

## Review Focus

1. **Location denied or unavailable when tapping Route:** show a message and leave the page as it was. Test in Task 3.
2. **OSRM unreachable or erroring:** show "Couldn't plan a route right now." and leave the page as it was. Test in Task 3, with the request blocked.
3. **Ending a route:** restores the search, filter and count that were showing before. Test in Task 3.
4. **Saved is empty, including after un-starring the last one:** the grid says how to save a camera, and All is one tap away. Test in Task 1.
5. **Switching cameras quickly in the viewer at 1-second checks:** the picture shown must belong to the camera named. This is already guarded by `frame()`'s `_pending` id check. Test in Task 2: after three quick → presses, the final image's src contains the final camera's id.

---

### Task 1: Minimal layout (slim bar, panels, overlay tiles, open to Saved)

**Files:**
- Modify: `index.html`
- Create: `tests/lib.js`, `tests/app.test.js` (from the scratch `test.js`, updated), `tests/iphone.test.js` (from the scratch `iphone.js`, updated)
- Modify: `README.md` (a "Tests" section with the run commands)

**Interfaces:**
- Produces, as DOM ids that later tasks and tests use:
  - `#searchBtn` and `#setBtn` (`aria-expanded`), opening `#searchPanel` and `#setPanel`.
  - `#savedBtn` (`aria-pressed`, count in `#savedCount`) and `#viewBtn` (text "Map" or "Grid").
  - `#filterline` (text) and `#clear`.
  - `#chips` (borough buttons with `data-filter`, no Saved chip) and `#near` ("Nearest first", `aria-pressed`).
  - `#rate` and `#size` inside `#setPanel`.
  - Tiles: `.tile > button.shot` plus `.meta` overlaid on the picture, holding `.bullet`, `.name` and `button.star`.
- Produces in the script: `setFilter(filter: 'all'|'fav'|BoroughName)`, and `state.filter` starts as `'fav'` if `state.fav.size > 0`, else `'all'`.
- `tests/lib.js` exports `launch(): Promise<Browser>`, which uses `HTTPS_PROXY` when set and bypasses localhost; `check(cond: boolean, label: string)`, which prints `ok  label` or throws `FAIL: label`; and `BASE`, from `process.argv[2]`.

- [ ] **Step 1: Write the failing tests.**
  - Move the scratch suites into `tests/`, sharing `tests/lib.js`.
  - Update their selectors: open `#searchBtn` before using `#q` or `#chips`, use `#savedBtn` in place of the Saved chip, and use `#viewBtn` in place of `[data-view]`.
  - Add these checks:
    - `app.test.js` "slim bar": on desktop, `#searchPanel` and `#setPanel` are hidden at load, and the header is under 90 px tall.
    - `iphone.test.js` "first picture near the top": on an iPhone 13, the first `.shot` starts within 110 px of the top. Today it is about 260 px.
    - `iphone.test.js` "edge to edge": the first `.shot` is at least 388 px wide in a 390 px viewport.
    - `app.test.js` "name on picture": the first `.tile .name` box sits inside the first `.shot` box.
    - `app.test.js` "filter line": after picking Brooklyn, `#filterline` contains `Brooklyn · 205`. Clicking `#clear` hides it and shows 978 tiles.
    - `app.test.js` "opens to Saved": star one camera, reload, and exactly 1 tile shows with `#savedBtn[aria-pressed=true]`.
    - `app.test.js` "empty Saved": un-star it while on Saved, and `#empty` is visible with the text `Tap ★ on any camera to save it`.
- [ ] **Step 2: Run the tests and see the new checks fail.**
  `node tests/app.test.js file://$PWD/index.html` stops at the first new check with `FAIL: slim bar`.
- [ ] **Step 3: Implement the layout in `index.html`.**
  - **Header:** `h1` plus the four bar buttons in one row, with `#filterline` under it. Each panel is a `div` with `hidden`, toggled by its button, and only one is open at a time.
  - **Tiles:** `.tile{position:relative}`. `.meta` is absolutely positioned at the bottom of the picture over a dark gradient, with `pointer-events:none` except on `.star`.
  - **Phones (≤700 px):** `#grid` has no side padding, a 2 px gap and no tile radius. The safe-area insets stay.
  - **Panels:** `#near` moves into `#searchPanel`. `#rate` and `#size` move into `#setPanel`.
  - **Behavior:**
    - Drop `filter` from `save()`.
    - The `#empty` text depends on the filter: Saved shows the save hint, others show the existing text.
    - `#filterline` shows the active borough, search text or "Nearest first", plus the count, with **Clear** resetting all three.
- [ ] **Step 4: Run both suites; every check passes.**
  `node tests/app.test.js file://$PWD/index.html && node tests/iphone.test.js file://$PWD/index.html`
- [ ] **Step 5: Look at the iPhone and desktop screenshots, then commit:** `git add index.html tests README.md && git commit -m "Minimal layout: slim bar, panels, pictures edge to edge, open to Saved"`

### Task 2: Faster pictures

**Files:**
- Modify: `index.html`, `tests/app.test.js`

**Interfaces:**
- Consumes: `#setPanel` and `#rate` from Task 1.
- Produces: `VIEWER_MS = 1000`. `#rate` gains `<option value="2">Live · 2 sec</option>`. `#datanote` holds the exact data-note copy.

- [ ] **Step 1: Write the failing tests in `app.test.js`.**
  - "viewer checks every second": with the viewer open, count requests that match `/image?t=` for 5 s and expect 4 to 7.
  - "Live grid": set `#rate` to `2`, then count image requests for the first visible tile's id over 5 s and expect at least 2.
  - "data note": `#datanote` text equals the Global Constraints copy.
  - "quick switching": press → three times, 150 ms apart, wait 3 s, then expect `#vstage img` src to contain the id from `location.hash`.
  - "status copy": `#vstatus` matches `/^Live · checked /`.
- [ ] **Step 2: Run and see them fail.** `node tests/app.test.js file://$PWD/index.html` prints `FAIL: viewer checks every second`.
- [ ] **Step 3: Implement.** Set `VIEWER_MS` to 1000, add the option and the `#datanote` paragraph in `#setPanel`, and change the status copy.
- [ ] **Step 4: Run both suites; all pass.**
- [ ] **Step 5: Commit:** `git commit -am "Faster pictures: viewer checks every second, Live grid option with data note"`

### Task 3: Route to a camera

**Files:**
- Modify: `index.html`
- Create: `tests/route.test.js`

**Interfaces:**
- Consumes: `openViewer(id)`, `refresh()`, `compute()`, `drawMarkers()`, `setView(view)`, `say(text)`, `miles(a, b)`, `boro(area)`, and `state.here` (the existing near-me location).
- Produces:
  - `planRoute(from: {lat, lng}, to: Cam): Promise<{coords: [lat, lng][], miles: number, minutes: number}>` throws on any HTTP or OSRM error.
  - `camsAlongRoute(coords: [lat, lng][], cams: Cam[], meters = 100): Cam[]`
  - `startRoute(cam: Cam): Promise<void>` and `endRoute(): void`
  - `state.route: null | {to, from, coords, miles, minutes, cams}`
  - DOM: `#vroute` (viewer "Route" button) and `#routebar` (hidden unless a route is active), holding:
    - `#routeinfo`
    - `a#routeApple`
    - `#routeView` ("Show on map" or "Show cameras", toggling the view)
    - `#routeEnd`
  - The map's route line is a Leaflet polyline with `{renderer: L.svg(), className: 'route-line'}`, so it is a DOM `path.route-line`.

- [ ] **Step 1: Write `tests/route.test.js`.** The browser context has geolocation `{latitude: 40.7580, longitude: -73.9855}` (Times Square) and the `geolocation` permission granted.
  - "route planned": open the viewer for `Flatbush Ave @ Eastern Pkwy` via `#cam-<id>` and click `#vroute`. Then:
    - `#routebar` is visible.
    - `#routeinfo` matches `/^Route to Flatbush Ave @ Eastern Pkwy: \d+\.\d mi, about \d+ min without traffic, \d+ cameras on the way$/`, with at least 3 cameras.
  - "driving order": the grid's last `.name` is `Flatbush Ave @ Eastern Pkwy`. The first tile's camera is closer to Times Square than the last.
  - "Apple Maps": `#routeApple` href starts with `https://maps.apple.com/?saddr=40.758,-73.9855&daddr=` and ends with `&dirflg=d`.
  - "route on map": click `#routeView`, then `#map path.route-line` exists.
  - "end route restores": before routing, pick Brooklyn (205). After `#routeEnd`, `#routebar` is hidden and 205 tiles show again.
  - "location denied": in a second context with no geolocation permission, clicking `#vroute` puts `Location permission was denied.` in `#msg` and keeps `#routebar` hidden.
  - "OSRM down": in a third context, `page.route('**/router.project-osrm.org/**', r => r.abort())`. Clicking `#vroute` puts `Couldn't plan a route right now.` in `#msg` and keeps `#routebar` hidden.
- [ ] **Step 2: Run and see it fail.** `node tests/route.test.js file://$PWD/index.html` prints `FAIL: route planned`.
- [ ] **Step 3: Implement `planRoute`.** Fetch the OSRM URL. `coords` are the response's `routes[0].geometry.coordinates`, flipped to `[lat, lng]`. `miles = distance / 1609.34`, `minutes = round(duration / 60)`.
- [ ] **Step 4: Implement `camsAlongRoute`.** It's a nearest-point-on-route search in flat local meters:

  ```js
  // x = lng * cos(lat0) * 111320, y = lat * 110540, with lat0 = the first point's latitude.
  // For each camera inside the route's bounding box padded by `meters`:
  //   for each segment AB: t = clamp(dot(P-A, B-A) / |B-A|², 0, 1)
  //   d = |P - (A + t(B-A))|, along = cumulative length to A + t·|B-A|
  //   keep the segment with the smallest d.
  // Keep cameras with d ≤ meters, sorted by `along`.
  ```

  The destination camera is appended last if it isn't already in the list.
- [ ] **Step 5: Implement `startRoute` and `endRoute`, and wire them up.**
  - **`startRoute`:**
    - It reuses `state.here` if it's set; otherwise it asks for location with the same messages as Near me.
    - It calls `planRoute`.
    - On error it calls `say("Couldn't plan a route right now.")` and changes nothing else.
    - On success it saves `{q, filter, here}` to restore later, sets `state.route`, closes the viewer, shows `#routebar` and calls `refresh()`.
  - **`compute()`:** when `state.route` is set, `state.list = state.route.cams`.
  - **`drawMarkers()`:**
    - With a route, it draws the polyline, plus markers for the route's cameras only.
    - It fits the map to the route once per route.
  - **`endRoute()`:** clears the route, restores the saved `{q, filter, here}` (including `#q`'s value) and calls `refresh()`.
  - **`#filterline`:** hidden while a route is active.
- [ ] **Step 6: Run all three suites; all pass.**
  `for t in app iphone route; do node tests/$t.test.js file://$PWD/index.html || break; done`
- [ ] **Step 7: Look at the route screenshots, then update the README.** Add Route under features, with the note that times assume no traffic and Apple Maps has live traffic. Commit with `git add index.html tests README.md && git commit -m "Route to a camera: drive from your location, cameras on the way, Apple Maps handoff"`.

### Task 4: Ship

- [ ] **Step 1: Run all three suites against `http://localhost:8765/`, with `python3 server.py --port 8765` running.**
- [ ] **Step 2: Push to `main`.** Wait for `https://usersektax.github.io/nyc-traffic-cams/` to serve the new `index.html`, checking that it contains `id="vroute"`. Then run all three suites against the live URL.
