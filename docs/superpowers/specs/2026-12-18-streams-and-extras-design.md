# Live streams, New Jersey, and six extras — design

## Why
The user watches NYC traffic on their iPhone (home-screen app) and wants more to watch and less fiddling:
official live video alongside the DOT stills, a way into New Jersey's cameras, and the six ideas offered
after the last release ("add all ideas"): replay, saved routes, auto tour, share links, a landscape viewer,
and automatic camera-list updates.

## What was decided with the user
- Live streams: EarthCam's official YouTube streams of NYC, shown inside the app as the design proposed
  (approved: "If that sounds right…" → "And add all ideas").
- New Jersey: 511NJ has no public camera feed and its site blocks automated browsers (headless Chromium
  got 403; the site runs bot checks). We will not work around that. A link out to 511NJ's map instead.
- All six extras, as offered in one line each. Details below marked **(call)** are the builder's calls,
  stated to the user for correction.

## Goals
1. Seven EarthCam streams appear with the cameras: grid tile, map pin, Saved, Route, viewer.
2. "New Jersey cameras ↗" link to https://511nj.org/ in the Search panel.
3. Replay the last minute of a DOT camera in the viewer.
4. Save a route ("Home → Work") and re-run it with one tap.
5. Auto tour: the viewer steps through the current list by itself.
6. Share a camera, the Saved list or a route as a link.
7. Phone turned sideways: the viewer fills the screen.
8. The bundled camera list refreshes itself weekly.

## Non-goals
- Any feed that isn't officially public (no unsecured cameras, no scraping past bot checks).
- Replay for streams (YouTube has its own player), replay longer than a minute, or replay of cameras
  you haven't opened.
- Accounts or syncing between devices (Saved stays per browser, as today).
- Reverse-direction routes or live traffic in routing (OSRM has none; Apple Maps handoff stays).

## Anti-goals (would make it a failure even if it works)
- Overlays on top of the YouTube player (YouTube's embed rules forbid them), so streams keep YouTube's own
  controls and our arrows sit outside the video.
- The grid pulling video: tiles show still previews; video plays only in the open viewer.
- Slowing the DOT cameras down: nothing here adds requests to the 1-second paths.
- A failed weekly update emptying the camera list.

## Approaches considered
- **Streams.** (A) YouTube IFrame Player API inside our viewer, lazy-loaded on first stream open
  **(picked: plays in place, tells us when a stream is gone)**. (B) Plain YouTube iframe: lighter but can't
  tell a dead stream. (C) Link out to YouTube: leaves the app; the user asked to add them.
- **New Jersey.** (A) Link out to 511NJ **(picked)**. (B) Use 511NJ's internal API: protected by bot checks,
  not offered to outside apps — rejected. (C) Ask NJDOT for feed access: the user's call, later.
- **Replay.** (A) Keep the open camera's recent pictures in memory **(picked: no server, ~1 MB)**.
  (B) Record cameras on a server: there is no server on GitHub Pages.
- **Weekly update.** (A) GitHub Actions workflow running `server.py --update` **(picked)**. (B) Fetch the
  list live in the browser: NYC DOT's list has no CORS. If the git proxy refuses to push a workflow file,
  the user adds it on github.com (the file is ready in the repo docs).

## Design, as the user meets it

### Streams
- Seven streams **(call: as found live on 2026-12-18)**: Times Square North 4K (ZxCeWQ3Lcig),
  Times Square Crossroads (KHy_n-EMWY8), Herald Square (hWcg3CuCEYA), Brooklyn Bridge (tErYxn2UM5Y),
  Statue of Liberty (o5Ie_LpZ9uk), 9/11 Memorial (ZYQlLQHz2Mg), Lincoln Harbor, Weehawken NJ, facing
  Manhattan (vYedsV6r2l0). Kept in a new `streams.js` next to `cameras.js` **(call)**, each with a
  location so map, distance and Route work. Lincoln Harbor's area is "New Jersey" with an "NJ" bullet.
- Grid: tiles look like cameras, plus a red **VIDEO** tag. The picture is YouTube's live preview
  (`i.ytimg.com/vi/<id>/hqdefault_live.jpg`), refreshed every 5 minutes (YouTube updates it about that
  often) whatever the Refresh setting.
- Search panel: a **Streams** chip (count 7) after the boroughs, plus "New Jersey cameras ↗"
  (new tab, 511nj.org). Streams also show under All, and in search results by name.
- Map: stream pins are larger with a red ring **(call)**.
- Viewer: the picture area holds the YouTube player, autoplaying muted, plays inline on iPhone, YouTube's
  own controls (tap for sound, full screen). The on-picture ‹ › arrows and "Loading…" note are hidden for
  streams; a ‹ › pair appears in the footer instead, and swiping on the footer steps. Status line:
  "Live video · EarthCam on YouTube". Footer link "Watch on YouTube".
- If the player reports the video gone or not embeddable: "This stream is offline." with the YouTube link.
- Settings data note adds: "Video streams use about 1 GB an hour while open."
- Embeds need an http(s) page (YouTube requires a referrer); file:// shows YouTube's error. Tests stub it.

### Replay (DOT cameras)
- The viewer keeps every picture it receives for the open camera for the last 60 seconds.
- Under the picture: a **Replay** slider from "−1:00" to **Live**. Dragging shows that moment; the status
  reads "Replay · 38 s ago". Tapping **Live** (or dragging to the end) goes back to live. Checking
  continues during replay so the minute keeps filling. Changing camera clears it.
- The slider shows only once there are at least two pictures **(call)**.

### Saved routes
- Route bar gains **Save route**. It asks for a name (default "To <camera>") and saves start point,
  destination and name in this browser.
- In the Saved view, a row of saved routes sits above the cameras: "Home → Work ✕". Tapping one plans it
  again from the saved start **(call: the saved start, not where you are now — that's what makes it a
  commute)**, with fresh drive time. ✕ deletes after a confirm.

### Auto tour
- Viewer footer gets **▶ Tour**: steps to the next camera in the current list (Saved, route, borough,
  search) every 10 seconds **(call)**; streams count as one step each. Button reads **■ Stop**.
  Swiping or arrows restart the 10 s. Closing the viewer stops it. Keeps the screen awake while touring
  where the browser allows (iOS 16.4+).

### Share
- **Share** in the viewer footer (this camera), in the Saved view (the Saved list) and on the route bar
  (this route). Uses the iPhone share sheet; elsewhere copies the link and says "Link copied".
- Links: `#cam-<id>` (already works), `#saved=<id,id,…>`, `#route=<lat>,<lng>,<id>`.
- Opening a shared Saved list shows those cameras with a bar: "Shared list · 6 cameras ·
  **Add to my Saved** · **Close**". It never replaces your own Saved.
- Opening a shared route plans it from the sharer's start.

### Landscape viewer
- Phone sideways (landscape, height ≤ 500 px): DOT pictures fill the screen; header and footer hide; the
  name sits on the picture's bottom edge and a ✕ in the top corner; swipe and arrows work. Replay and
  Tour controls hide in this mode **(call)**.
- Streams in landscape keep a slim top bar (name, ✕) above the video, because nothing may sit on the player.

### Weekly camera list
- `.github/workflows/update-cameras.yml`: every Monday, and on demand, runs `python3 server.py --update`
  and commits `cameras.js` only if it changed and still holds at least 500 cameras. Pages rebuilds itself.

### Viewer layout (phone)
```
[M] Broadway @ 46 St              ★  ⛶  ✕
┌────────────────────────────────────────┐
│ ‹             picture                › │
└────────────────────────────────────────┘
Replay ━━━━━━━━━━━━━━━━━━━━●  Live
● Live · checked 3:04:12 PM · Manhattan
[▶ Tour] [Route] [Share]   Google Maps
```
Route moves from the header to the footer to make room **(call)**.

## Constraints
- One static `index.html` (inline CSS/JS) + data files; GitHub Pages; no build step; works from file://
  except streams.
- iPhone first: safe areas, 44 px targets, no horizontal overflow at 390 px.
- Existing behaviour and all 68 checks keep passing; new behaviour gets tests first.

## Left to the builder
- Code structure, CSS details, exact copy beyond what's quoted here, test fixtures (stub YouTube and OSRM
  in tests; real embeds verified once by hand in a browser on http).
- Build order and shipping cadence: ship to main after each feature passes all suites, so the phone
  picks up progress as it lands.
