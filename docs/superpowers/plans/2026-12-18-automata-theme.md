# Automata Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the whole app as an original parchment-and-charcoal "automata" theme without changing any behaviour.

**Architecture:** Everything stays in `index.html`: new values for the `:root` colour variables, restyled rules where dark colours are hard-coded, borough colours dropped in favour of charcoal square badges, a CSS scan-line animation toggled by one class, and canvas-drawn square map pins. One new test suite, `tests/theme.test.js`, grows task by task.

**Tech Stack:** HTML/CSS/vanilla JS, Leaflet 1.9.4 (existing), Playwright tests (`tests/*.test.js`), Python stdlib unittest (unchanged).

**Spec:** `docs/superpowers/specs/2026-12-18-automata-theme-design.md`

## Global Constraints

- Colours (exact): `--bg #d8d2bb`, `--panel #cdc7ad`, `--field #e4dfca`, `--ink #3b3830`, `--mute #524e43`, `--line #6f6a5c`, `--red #8a2e1f`; `color-scheme: light`; page grid 24 px, lines `rgb(59 56 48 / .06)`.
- Contrast: every text pairing ≥ 4.5:1; control borders ≥ 3:1.
- Original theme only: no game names, logos, emblems, characters, fonts or music anywhere in the page, docs or commits.
- No behaviour change, no new downloads (no web fonts, no images); same 44 px targets; no sideways overflow at 390 px.
- Labels/buttons/filters/title uppercase via CSS `text-transform` only (page text unchanged); camera names normal case.
- Nothing ever drawn over the YouTube player.
- All existing suites keep passing. Commit trailer on every commit:
```
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0133LVoXQYhK8Rw616suNxQM
```

## Review Focus

1. A leftover hard-coded dark-theme colour (`#fff` text, `#000` panels) leaving text unreadable on parchment → a contrast sweep over every visible text element, in every panel and in the viewer. Test in Tasks 1 and 2.
2. Home-screen app on iPhone: white status-bar text over the parchment header/viewer → a charcoal strip in the top safe area. Test in Tasks 1 and 2 (computed backgrounds; Chromium can't emulate the inset).
3. Reduced-motion users → no scan animation. Test in Task 2.
4. Streams → no scan line or anything else over the player. Test in Task 2.
5. Map with one camera filtered, and streams → pins visible and square/red. Test in Task 3.

## Shared procedures

**Run all suites (local):** from `/home/user/nyc-traffic-cams`, with `U=file://$PWD/index.html`:
`for t in app iphone route streams replay tour share theme; do [ -f tests/$t.test.js ] && node tests/$t.test.js "$U" || echo "FAILED $t"; done; python3 -m unittest -q tests/update_test.py`
Expected: every check prints `ok`, no `FAILED`, unittest `OK`.

---

### Task 1: Theme base — colours, page, header, controls, badges

**Files:**
- Create: `tests/theme.test.js`
- Modify: `index.html`, `manifest.webmanifest`

**Interfaces:**
- Produces: test helpers inside `tests/theme.test.js` — `contrast(fg: string, bg: string) -> number` (CSS `rgb()/rgba()` strings, WCAG ratio), `textSweep(page, rootSelector = 'body') -> Array<{text, ratio}>` (visible elements with their own non-empty text node, not inside `.shot` or `#vstage`, ratio of `color` against the first ancestor-or-self `background-color` with alpha ≥ 0.5, falling back to `--bg`); Task 2 reuses both.
- Produces: `boro(area: string) -> string` (abbreviation only; colours removed from `BOROUGHS`/`OTHER_AREAS`); `.bullet` square charcoal badge, `.bullet.red` for streams.

- [ ] **Step 1: Write the failing test** `tests/theme.test.js` (desktop 1280×860 and phone 390×844 contexts, `fakeYouTube`, wait for tiles):
  - `body` computed background-color is `rgb(216, 210, 187)` and background-image contains `linear-gradient` (the grid).
  - `meta[name=theme-color]` content is `#cdc7ad`; `fetch('manifest.webmanifest')` gives `background_color '#d8d2bb'`, `theme_color '#cdc7ad'` (skip the manifest check on file://, where fetch fails — use `fs` to read it instead).
  - Header background-image contains `linear-gradient` and `rgb(59, 56, 48)` (the status-bar strip).
  - `#searchBtn` after clicking: background-color `rgb(59, 56, 48)`, color `rgb(216, 210, 187)`, `::before` content `""` with width `6px`; every `.tool` and `.chips button` border-radius `0px`; `.tool` text-transform `uppercase`; `.tile .name` text-transform `none`.
  - Every `.bullet` border-radius `0px` and background `rgb(59, 56, 48)`, except the Streams chip's badge `rgb(138, 46, 31)`.
  - `textSweep` with the search panel open, then the settings panel open, then Saved view: every ratio ≥ 4.5 (label lists offenders).
  - No request URL ends in `.woff`, `.woff2`, `.ttf` or `.otf`.
- [ ] **Step 2: Run** `node tests/theme.test.js file://$PWD/index.html` → Expected: FAIL on the body background check.
- [ ] **Step 3: Implement** in `index.html`: new `:root` values (Global Constraints) and `color-scheme: light`; body grid background; header = `linear-gradient(var(--ink) var(--st), var(--panel) var(--st))` with a double charcoal rule in `header::before`; `h1` uppercase, letter-spacing `.12em`, preceded by a ▪; `.tool`, chips, `#near`, `#clear`, `select`, `#q` square-edged on `--field` with `--line` borders; pressed/expanded = ink background, parchment text, 6 px parchment square `::before`; hover darkens to `--panel`; focus outline ink; `#msg`/`#vmsg` red; footer mute on ink rule; `.leaflet-tooltip` parchment/ink/square; `theme-color` `#cdc7ad`; manifest colours. Drop colours from `BOROUGHS`/`OTHER_AREAS` (`boro()` returns the abbreviation), remove the inline badge backgrounds at the tile, chip and viewer badge, Streams chip badge gets class `red`.
- [ ] **Step 4: Run** `node tests/theme.test.js file://$PWD/index.html` → Expected: all `ok`. Then **Run all suites (local)** → all pass (fix any test broken by uppercase/innerText by matching case-insensitively only if the check is about text, and ledger it).
- [ ] **Step 5: Commit** `git add tests/theme.test.js index.html manifest.webmanifest && git commit -m "Automata theme: colours, header, controls and badges"`

### Task 2: Camera tiles and the viewer

**Files:**
- Modify: `index.html`, `tests/theme.test.js`

**Interfaces:**
- Consumes: `contrast`, `textSweep` (Task 1).
- Produces: `scan()` in `index.html` — restarts the one-shot scan line on `#vstage` (removes class `scan`, forces reflow, adds it back) unless the open item is a stream; called wherever a camera picture loop starts (opening and stepping).

- [ ] **Step 1: Add failing checks** to `tests/theme.test.js`:
  - Each `.tile` has border-radius `0px`, a 1 px border, and `::after` content `""` (corner ticks); a tile's `.meta` top ≥ its `.shot` bottom (name under the photo); `.tile .name` contrast against its strip ≥ 4.5.
  - Open a camera (`location.hash = '#cam-<first camera id>'`): `#viewer` background-image contains `rgb(59, 56, 48)` (status-bar strip) and background-color `rgb(216, 210, 187)`; `#vstage` background-color `rgb(0, 0, 0)`; `#vstage` has class `scan`; `getComputedStyle(#vstage, '::after').animationName` is not `none`; click `#vnext` → `#vstage` has class `scan` again and the animation restarted (`getAnimations` on the stage's pseudo-element or a counter of `animationstart` events ≥ 2).
  - `textSweep('#viewer')` with a camera open: every ratio ≥ 4.5.
  - Open the stream `yt-ZxCeWQ3Lcig`: `#vstage` lacks class `scan`; `document.elementFromPoint` at the player's centre is the player iframe.
  - In a context with `reducedMotion: 'reduce'`: after opening a camera, `#vstage::after` animationName is `none`.
- [ ] **Step 2: Run** `node tests/theme.test.js file://$PWD/index.html` → Expected: FAIL on the tile border-radius check.
- [ ] **Step 3: Implement** in `index.html`: tile = `--panel` frame, 1 px `--line` border, 5 px padding, square; `::after` draws four 10×2 / 2×10 ink corner ticks with background gradients at `inset:-1px`; `.meta` moves into the flow under the photo (static, `--panel` strip, ink name, mute distance, star outline in mute / saved in ink); phone grid gap 6 px with 6 px padding. Viewer: `dialog` background `linear-gradient(var(--ink) var(--st), var(--bg) var(--st))`, 1 px ink border, square; backdrop `rgb(59 56 48 / .7)`; `#vstage` black; `.icon` square on `--field`; `.live` an 8 px square (green `#3d6b35`, red when off); `#vscrub` accent ink; `#vtour` pressed = ink. Scan line: `#vstage.scan::after` a 2 px parchment line with a soft glow sweeping top→bottom once in 700 ms, `pointer-events:none`; `@media (prefers-reduced-motion: reduce)` sets `animation: none`; `dialog.stream #vstage::after{display:none}`; `scan()` as in Interfaces.
- [ ] **Step 4: Run** `node tests/theme.test.js file://$PWD/index.html` → all `ok`; **Run all suites (local)** → all pass.
- [ ] **Step 5: Commit** `git add index.html tests/theme.test.js && git commit -m "Automata theme: framed camera tiles, viewer and scan line"`

### Task 3: Map

**Files:**
- Modify: `index.html`, `tests/theme.test.js`

**Interfaces:**
- Produces: `squareMarker(latlng, options) -> L.CircleMarker` subclass drawing a square of side `2 × radius` (canvas `_updateSquare` and SVG `_updateSquare` both added via `L.Canvas.include` / `L.SVG.include`), defined once after Leaflet loads.

- [ ] **Step 1: Add failing checks** to `tests/theme.test.js`:
  - Click `#viewBtn`; wait for `img.leaflet-tile`: some tile `src` contains `World_Light_Gray_Base`; `.leaflet-tile-pane` computed `filter` contains `sepia`; `#map` background-color `rgb(216, 210, 187)`.
  - Filter to one Manhattan camera (search a name that matches exactly one camera, computed from `NYC_CAMERAS`), open the map: in the Leaflet canvas, pixels within 12 of `rgb(59, 56, 48)` exist, and the pixel 1 px inside each corner of their bounding box is also ink (a square, not a circle).
  - Streams chip, map: pixels within 12 of `rgb(138, 46, 31)` exist in the canvas.
- [ ] **Step 2: Run** `node tests/theme.test.js file://$PWD/index.html` → Expected: FAIL on the `World_Light_Gray_Base` check.
- [ ] **Step 3: Implement** in `index.html`: tiles `World_Light_Gray_Base` / `World_Light_Gray_Reference`; `.leaflet-tile-pane{filter:sepia(.45) saturate(.85)}`; `#map` background `--bg`; camera pins `squareMarker` radius 6, fill ink, stroke `#e4dfca` weight 1.5; stream pins radius 8, fill red, stroke `#e4dfca` weight 2; "You" stays a blue circle; route line `#8a2e1f`.
- [ ] **Step 4: Run** `node tests/theme.test.js file://$PWD/index.html` → all `ok`; **Run all suites (local)** → all pass.
- [ ] **Step 5: Commit** `git add index.html tests/theme.test.js && git commit -m "Automata theme: parchment map with square pins"`

### Task 4: Preview, docs and ship

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Preview:** serve with `python3 server.py --port 8123` (background); Playwright screenshots at deviceScaleFactor 2 — phone grid (`devices['iPhone 13']`), phone viewer, phone map, desktop grid with search open — saved in the scratchpad; look at each, fix anything off (ledger fixes); send them to the user. Stop the server.
- [ ] **Step 2: README:** one line under the intro describing the look ("Parchment-and-charcoal theme"); tests section lists `tests/theme.test.js`.
- [ ] **Step 3: Run all suites (local)** → all pass. Commit `git add README.md && git commit -m "README: theme"`.
- [ ] **Step 4: Ship:** `git switch main && git merge --ff-only automata-theme && git push origin main && git switch automata-theme`; poll `https://usersektax.github.io/nyc-traffic-cams/?v=$RANDOM` (10 s steps, ≤ 5 min) until it contains `#d8d2bb`; run all suites with `U=https://usersektax.github.io/nyc-traffic-cams/` → all pass live.
