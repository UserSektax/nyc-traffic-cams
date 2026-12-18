# Faster viewer and tidy-ups: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cameras appear instantly when opened or swiped, Live refreshes every second, and the route leftovers are fixed.
**Architecture:** Changes stay inside `index.html`'s one script block. Tests extend `tests/app.test.js` and `tests/route.test.js`.
**Tech Stack:** HTML, CSS, vanilla JS, Leaflet 1.9.4, Playwright.
**Spec:** `docs/superpowers/specs/2026-12-18-faster-viewer-design.md`

## Global Constraints
- Live option: `<option value="1">Live · 1 sec</option>`. A stored `rate` of 2 loads as 1.
- Data note, exact copy: "Live uses about 60 MB an hour for each camera on screen. The big viewer uses about 60 MB an hour."
- Preconnect: `<link rel="preconnect" href="https://webcams.nyctmc.org">`
- Neighbour preload cache: at most 6 pictures.
- The route error copy stays "Couldn’t plan a route right now."

## Review Focus
1. **Opening a camera whose tile never loaded** (off screen, or opened by a #cam- link): the viewer shows "Loading…" and then the live picture, with no error. Test in Task 1.
2. **Swiping before the neighbours finish loading:** it falls back to "Loading…" and then the live picture. Covered by the deep-link case in Task 1.
3. **A placeholder from the previous camera must never stay under the new one.** Test in Task 1: after a swipe, the stage holds exactly one picture element.
4. **A routing service that returns a huge route** (200,000 points): the route still plans, or the error shows. It never gets stuck. Test in Task 3.
5. **Ending a route by choosing a filter** shows that filter's cameras. Test in Task 3.

### Task 1: Instant open and swipe, connect early
**Files:** Modify `index.html` and `tests/app.test.js`.
**Interfaces:**
- Produces `showLatest(id) -> boolean`: puts a copy of the newest picture held for that camera into `#vstage` as `canvas.ph`, and returns whether it found one.
- Produces `preload(id)`: loads that camera's picture into `nearby`, a Map from id to Image holding at most 6.
- Changes `frame()`: it replaces `:scope > img, :scope > canvas.ph`, so there is only ever one picture element in the stage.
- [ ] Write tests in `app.test.js`:
  - "opens instantly": clicking a tile whose image has loaded leaves `#vstage` with a visible `canvas.ph` or `img` within 50 ms, and the "Loading…" note hidden.
  - "swipes instantly": with the viewer open, wait 2 s, press →, and within 50 ms the stage shows a picture.
  - "one picture element": 1.5 s after a swipe, `#vstage` has exactly one `img`/`canvas` child.
  - "deep link without a tile": a `#cam-` link for a camera with no loaded tile shows "Loading…" and then an image.
  - "preconnect": the preconnect link is present.
- [ ] Run; expect `FAIL: opens instantly`.
- [ ] Implement.
  - `openViewer` calls `showLatest(id)` before the first `frame()`, then preloads the neighbours of `id` within `state.list`.
  - `showLatest` uses `nearby.get(id)` if it's loaded, otherwise the tile's `.shot img` when `complete && naturalWidth`.
  - Add the preconnect link.
- [ ] Run app + iphone suites; all pass. Commit.

### Task 2: Live every second
**Files:** Modify `index.html` and `tests/app.test.js`.
- [ ] Update tests: "data note" gets the new copy. The "Live grid" test selects `1` and expects at least 4 requests in 5 s.
- [ ] Run; expect a FAIL on the data note.
- [ ] Implement the option, the copy, and the 2→1 mapping. Run; all pass. Commit.

### Task 3: Route fixes
**Files:** Modify `index.html` and `tests/route.test.js`.
- [ ] Write tests:
  - "one route layer": after toggling Show on map / Show cameras three times, `#map svg` count === 1.
  - "filter ends route": with a route showing, open Search and click Queens. `#routebar` is hidden and 212 tiles show.
  - "huge route": `page.route` OSRM fulfils with 200,000 points from Times Square to the destination. `#routebar` becomes visible, or `#vmsg` says "Couldn’t plan a route right now.", within 30 s, and never stays at "Planning a route…".
- [ ] Run; expect `FAIL: one route layer`.
- [ ] Implement:
  - one `routeRenderer`
  - min/max via a loop
  - a try around everything after `planRoute` in `startRoute`
  - `endRouteQuietly()` in `setFilter` and the search input
  - remove `.sr`
- [ ] Run all three suites; all pass. Commit.

### Task 4: Ship
- [ ] Merge to `main`, push, wait for the live page to contain `Live · 1 sec`, then run all three suites against it.
