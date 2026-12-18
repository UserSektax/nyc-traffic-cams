# Faster viewer and tidy-ups: design

Date: 2026-12-18. The owner said "Optimize app" in reply to the proposal below. *(my call)* marks details decided while writing.

## Why

Pictures feel slow. Measured:
- NYC posts a new picture every 2 s, and nothing on our side can get more than that.
- A picture takes 0.2–0.4 s to arrive on a fresh connection, and about 0.04 s once the connection is open.

So the waits people notice are the blank "Loading…" when a camera opens or when they swipe, plus how often the grid checks.

## Goals

1. **Instant open:** tapping a camera shows the last picture already on screen (from its grid tile) at once, then updates live.
2. **Instant swipe:** while the viewer is open, it quietly loads the cameras just before and after, so a swipe shows the next camera at once.
3. **Connect early:** the page opens its connection to NYC's camera server as it loads.
4. **Faster Live grid:** Live checks every 1 s (was 2 s).
   - Data note: "Live uses about 60 MB an hour for each camera on screen. The big viewer uses about 60 MB an hour."
   - A saved Live setting of 2 s becomes 1 s.
5. **Fixes left over from the last review:**
   - The route line reuses one drawing layer, so layers no longer pile up.
   - Long routes can't crash the camera search: no `Math.min(...array)`.
   - Any unexpected failure while planning shows "Couldn’t plan a route right now." instead of a stuck "Planning a route…".
   - Choosing a borough, Saved or a search while a route shows ends the route and applies the choice *(my call)*.
   - The unused `.sr` CSS is removed.

## Non-goals

- Pictures more often than NYC makes them.
- Checking more than once a second in the viewer: that doubles its data for about a quarter second's gain.

## Approaches

**Instant open:**
- **A. Copy the tile's current picture onto a `<canvas>` in the viewer.** *Picked:* it needs no network and works for pictures from other sites, because drawing them is allowed and only reading their pixels is blocked.
- **B. Clone the tile's `<img>`.** Rejected: whether the browser re-downloads depends on its caching rules, and NYC sends `no-store`.
- **C. Move the tile's `<img>` into the viewer.** Rejected: the tile would be blank when the viewer closes.

**Instant swipe:**
- **A. Load the two neighbours once each time a camera opens,** keeping at most 6 loaded pictures in memory *(my call)*. *Picked:* it costs about 34 KB per camera opened.
- **B. Keep the neighbours refreshing every second.** Rejected: triple the data.
