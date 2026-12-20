# 5HECK MAPS: NYC traffic cams

Watch New York City's ~980 public NYC DOT traffic cameras live, in your browser. Parchment-and-charcoal theme: framed camera tiles, square map pins, and a scan line when a camera opens (off when your device asks for reduced motion).

**Open it:** https://usersektax.github.io/nyc-traffic-cams/

## On iPhone

1. Open https://usersektax.github.io/nyc-traffic-cams/ in Safari.
2. Tap **Share** (the square with the arrow), then **Add to Home Screen**, then **Add**.
3. Open **5HECK MAPS** from your home screen. It runs full screen, like an app.

In the big viewer, swipe the picture left or right to change cameras. Turn the phone sideways and the picture fills the screen, with the name along the bottom and a ✕ to close. **Near me** asks for your location the first time you tap it.

- **Smart** (in Search, next to All): the cameras worth watching right now, picked for you, each with a line along the bottom of its picture saying why it's there. First the cameras closest to each live disruption on the map's Alerts layer (a fire, a water main break, a closed street, a crash), most serious and newest first, and higher still when it's on one of your routes ("🔥 Fire · 3 alarm fire, 7 Av & W 45 St · on Home → Work"). Then cameras spread along your saved routes, the cameras by your saved subway stations, the ones near you when **Nearest first** is on, and your saved cameras. Broken cameras and video streams are left out, and it keeps to 48. It looks again every 2 minutes while it's open, and straight away when you save a camera or a route or turn on Nearest first. The viewer, swiping and **▶ Tour** go through it in that order. Weather warnings cover whole areas, so they don't pick cameras.
- **Grid**: a wall of live cameras with their names on the pictures (edge to edge on phones). Only the ones on screen refresh: every 5 s to 1 min, or **Live** every second. Live uses about 60 MB an hour for each camera on screen.
- **Viewer**: tap any camera for a big view that checks for a new picture every second. NYC DOT posts one about every 2 seconds, and the viewer uses about 60 MB an hour. Opening a camera or swiping to the next one shows its latest picture instantly (the viewer loads the cameras on either side ahead of time). Drag the **Replay** slider under the picture to look back over the last minute of the camera you're watching (it records from when you open it), and tap **Live** to come back. Swipe, or use ← →, to flip through cameras, and Esc to close. **▶ Tour** flips to the next camera every 10 seconds by itself, through whatever list you're looking at (Saved, a route, a borough, a search), and keeps the screen awake while it runs. It also has a "Drive there in Waze" link (opens the Waze app on a phone, with directions to the camera), an "Open in Google Maps" link, and a full-screen button on browsers that allow it.
- **Streams**: seven official live video streams from EarthCam's YouTube channel: Times Square (two views), Herald Square, the Brooklyn Bridge, the Statue of Liberty, the 9/11 Memorial, and Manhattan from Lincoln Harbor in Weehawken, NJ. They sit in the grid with a red **VIDEO** tag (find them all under **Streams** in Search). The grid shows YouTube's preview picture, which updates every few minutes; the video plays when you open one, muted until you tap for sound. Video uses about 1 GB an hour while open. Streams play from the hosted site or `server.py`, not from a double-clicked `index.html` (YouTube needs a web address).
- **New Jersey**: 511NJ doesn't offer its cameras to other apps, so Search has a **New Jersey cameras ↗** link that opens 511NJ's own map.
- **Route**: tap **Route** in the viewer to plan a drive from where you are to that camera.
  - It shows the distance, the drive time without traffic, and every traffic camera within about a block of the way, in driving order. Flip through them in the viewer to see the traffic yourself, or tap **Show on map** to see the route line.
  - **Drive in Apple Maps** opens turn-by-turn directions with live traffic.
  - **Save route** keeps it under **Saved** with a name like "Home → Work". Tap it there to plan it again from the same starting point with a fresh drive time, wherever you are now; ✕ deletes it.
  - Routes come from the free [OSRM](https://project-osrm.org) service, which plans by road type and speed limits, not live traffic.
- **Map**: every camera as a square pin. Tap one to watch it. Zoom in to street level and every camera, subway stop and train on screen shows its name (a train says where it's headed); tap a name to open it. On a phone, a pin or stop also answers a tap a little outside its square. **3D** (under the zoom buttons) tilts the map so the buildings stand up: drag with two fingers (or right-drag with a mouse) to tilt and turn, tap a camera to watch it, and **2D** goes back to the flat map at the same place. Buildings, with their real shapes and heights, come from [OpenFreeMap](https://openfreemap.org) (© OpenStreetMap contributors), and the ground rises and falls with the real land (the Palisades, Fort Tryon, Staten Island's hills) from the free Terrain Tiles on AWS; the 3D view shows the cameras, not the other layers. Zoom in to street level and a see-through cone shows which way each camera faces (about 600 of them so far; a camera on a one-way street with no other clue gets a dashed, fainter cone facing the way traffic goes, as a guess; a camera whose direction isn't known yet gets no cone).
- **Lights**: 134 cameras have a traffic light in view, and the app reads that light's colour from the camera picture. It shows as a small red, yellow or green square on the camera's tile, a line in the viewer ("Red · 1 Ave northbound", naming the traffic that light controls, or "Signal in view" where that isn't known) and a coloured pin on the map. Find them all under **Lights** in Search. The list comes from a scan of every camera on 2026-12-19: 100 night pictures per camera, kept only where a box read red and green in steady turns, each checked by eye; directions come from the camera's heading and the NYC Street Centerline one-way data.
  - It's read from a picture about 2 seconds old, so it can be a moment behind. Gray means it can't tell right now: glare, rain, a yellow that looks orange, or an operator turned the camera. It's for looking, never for driving: always go by the real light. There are no sounds, alerts or countdowns.
  - Readings stop when Refresh is Paused or the app isn't on screen, and the viewer hides the line while you replay.
  - NYC doesn't publish its signal colours, so the picture is the only source. A web page can't read NYC DOT's pictures directly, so readings go through a tiny free relay (see [`relay/`](relay/README.md)). Without a relay address in `lights.js`, the feature is off and nothing else changes. Like the streams, lights only work from the hosted site or `server.py`, not from a double-clicked `index.html` (the relay only answers those addresses).
- **Planes** (a switch at the top right of the map, remembered): every plane and helicopter over New York right now, from JFK, LaGuardia, Newark and Teterboro out to about 35 miles, pointed the way it's flying and coloured by height: red under 3,000 ft (landing, taking off, or a helicopter over the city), copper under 12,000 ft, dark above that, gray on the ground. They update every 5 seconds and glide along their heading in between. The switch counts them. Zoom in a little and each one shows its call sign and height ("8.0k" is 8,000 ft, "FL350" is 35,000). Tap one for its flight and airline, where it's flying from and to, its height and speed, whether it's climbing or descending, what aircraft it is, a photo when there is one, and a link to follow it on adsb.lol; its last few minutes of path show as a dotted line. A plane or helicopter under 2,500 ft also lists the **cameras below** it, which open in the viewer. Positions come from volunteers' ADS-B receivers, so a plane that doesn't broadcast (some military and private ones) won't show, and where a flight is going is looked up by its call sign, so a charter or a private plane often has none.
- **Radar** and **Speeds** (switches at the top right of the map, remembered): Radar lays NOAA's rain and snow radar over the map, updated every 5 minutes. **Bus lanes** (red, tap for hours and days) and **Truck routes** (solid for through routes, dashed for local) show once you zoom in a little. Speeds draws NYC DOT's measured road speeds as coloured lines: red under 15 mph, amber 15 to 35, green 35 and up. Tap a line for its road and speed. It only shows readings from the last 30 minutes; when NYC's feed has stopped updating (as it has since Dec 11, 2026), it draws nothing and says when the last reading was.
- **One-way streets**: part of the map, always on. Zoom in to street level and small see-through arrows along every one-way street point the way traffic goes. They come from NYC's Street Centerline (CSCL) on NYC Open Data, updated weekly, fetched for the part of the map on screen. Its direction codes are relative to the order of each street segment's points, not compass directions: `FT` runs from the first point to the last, `TF` the other way; two-way streets and paths get no arrows. It shows which way a street runs, not which turns are allowed or what's closed today.
  - **Tap a street** (zoomed in to street level) for its name, which way it runs, its posted speed limit, its travel and parking lanes, and whether it has a bike lane.
  - The **viewer** says which street a camera looks along, when its direction is known: "Looking south on 7 Ave · one-way southbound · 25 mph".
- **Crossings**: every bridge and tunnel camera on one board, under a heading per crossing (Brooklyn, Manhattan, Williamsburg and Queensboro bridges, the tunnels, the GWB, the Verrazzano and more). Find it under **Crossings** in Search. The tour and the viewer's arrows go through it crossing by crossing.
- **Broken cameras**: every 3 hours a job checks every camera's picture. One that's frozen (the same picture a minute apart, which is also how NYC's "Camera error" screens look), sends no picture, or sends a garbled one gets a **DOWN** tag, moves to the end of the list, and the tour skips it. The viewer says what's wrong. On the map its pin is a hollow red-edged square drawn under the working ones, and hovering it says what's wrong; **Hide down** (top right of the map, remembered) leaves broken cameras off the map. A camera aimed at the pavement still counts as working. If the check stops for more than 36 hours, the app ignores its old list.
- **Subway**: tap **Subway** for your saved stations: the next trains each way on every line there, service alerts, and the traffic cameras closest by (tap one to watch it). Tap **Search** while you're there to find any NYC subway or Staten Island Railway stop by name, by line or nearest first, and tap a stop to save it.
  - On the **Map**, the **Subway** switch in the corner adds the lines, every stop and the trains moving between them. Tap a stop for its next trains, or a train to see where it's headed. A small arrow beside each train points the way it's going. Train positions are worked out from the timing in the MTA's feeds, so they're close, not exact.
  - Picking lines under Search limits trains, alerts and the map to those lines.
- **Alerts** (on the map, on from the start): red see-through bubbles over whatever is disrupting getting around right now, sized to what it affects: a fire or police activity is a block, a water main break or a closed stretch of road covers the blocks between its cross streets, a weather warning covers its whole area. New ones pulse for 15 minutes (not when your device asks for reduced motion). The **Alerts** switch counts them. Zoomed out, each has a dot you can tap.
  - Tap a bubble for what it is, where it came from, how long ago, until when, and up to four **cameras nearby** to see it for yourself (they open in the viewer).
  - **Your commute**: the bar along the bottom checks your saved routes (a bubble within about a block of the route) and the lines at your saved subway stations (an MTA service alert). A bubble on your route is outlined heavier, and **Show** zooms to them. With the Subway layer on, every line with a service alert gets a see-through red band.
  - **🔔 Notify me** sends a notification when a new alert lands on your route or one of your lines. It works while the app is open (in a tab or on your home screen), not when it's closed.
  - **Replay**: drag the slider to see what was going on at any point in the last 24 hours, in 5-minute steps; **Live** comes back.
  - **311 reports**: a heat map of squares from the last 3 days of street-related 311 complaints (street and signal conditions, water and sewer, blocked driveways, illegal parking and more). Hover or tap a square for the counts. The city posts them about a day late.
  - **Closures**: zoom in to street level to see today's street closures for construction from NYC DOT: closed blocks as dashed orange lines, closed intersections as red dots (who's digging, and until when). The commute bar also warns when one of your saved routes runs along a closed block or through a closed intersection ("1 closed street on Home → Work"), even with the switch off.
  - Sources: Notify NYC (the city's emergency notices), NYC permitted events that close streets, National Weather Service warnings, and 511NY incidents once a free 511NY key is set (see [`relay/`](relay/README.md)). They're gathered every 5 minutes by a second Cloudflare Worker. Citizen doesn't offer its alerts to other apps, so they aren't included.
- **Search** (top bar): find a street ("broadway 42", "york avenue east 60th"), filter by borough, or sort **Nearest first**. A line under the bar says what's narrowing the list, with **Clear**.
- **Saved**: star cameras to keep them under **Saved**. The app opens there whenever you have some. Saved cameras stay in that browser only: on iPhone, Safari and the home-screen app keep separate lists.
- **Share**: share a camera (in the viewer), your Saved list (**Share list** at the top of Saved) or a route (on the route bar). On iPhone this opens the share sheet; elsewhere it copies the link. Opening a shared list shows those cameras with **Add to my Saved** and **Close**, and never replaces your own Saved. A shared route plans from the sharer's starting point. Each open camera also has its own link (`index.html#cam-<id>`), so you can bookmark a corner.

## Run it on your own computer

**Simplest:** download this folder and double-click `index.html`. It uses the camera list saved in `cameras.js`. The images themselves are always live.

**With the live camera list** (needs Python 3, nothing to install):

```sh
python3 server.py
```

Then open http://localhost:8000. The server fetches the current camera list from NYC DOT. Browsers won't let a web page read that list directly, so the server fetches it on the page's behalf.

**On your phone without the hosted site:** run `python3 server.py --host 0.0.0.0` on a computer, then open the address it prints (for example `http://192.168.1.20:8000`) on a phone on the same Wi-Fi. "Near me" only works on `localhost` or https, so it won't work on the phone this way.

**Refresh the saved list:** `python3 server.py --update` rewrites `cameras.js` from NYC DOT (only when the list changed). The hosted site uses this saved list, and a GitHub Actions job (`.github/workflows/update-cameras.yml`) refreshes and commits it every Monday, then asks GitHub to rebuild the site; it never saves fewer than 500 cameras (`--min 500`). Run it any time from the repository's Actions tab (tick "Rebuild the site" to rebuild even when the list didn't change).

**Check for broken cameras:** `python3 server.py --down` fetches every camera's picture twice, a minute apart, and rewrites `down.js` (about 75 seconds). The job in `.github/workflows/check-cameras.yml` runs it every 3 hours and commits only when the list changed (or twice a day to refresh its time). It refuses to save a list where more than a quarter of the cameras look broken, since that means the check itself failed.

## Files

| File | What it is |
|------|------------|
| `index.html` | The whole app: page, styles and script. No build step. |
| `cameras.js` | Saved copy of NYC DOT's camera list (id, name, borough, coordinates). |
| `directions.js` | Which way each camera faces (degrees from north), for the map's cones. Cameras the weekly job adds get no cone until they're added here. |
| `crossings.js` | The Crossings board: each crossing's name and the camera-name pattern that finds its cameras. |
| `down.js` | Cameras whose picture looked broken at the last check, and when that was. Written by `server.py --down`. |
| `lights.js` | The cameras that see a traffic light: where the light is in the picture, which traffic it controls, and the relay address. |
| `relay/` | The relay that lets the app read camera pictures (a Cloudflare Worker), with setup steps. |
| `alerts.js` | The Alerts part of the map: bubbles, your commute, notifications, replay, 311 reports and work zones. Its data comes from the Alerts Worker (address at the top) and NYC Open Data. |
| `relay/alerts-worker.js` | The Alerts Worker: gathers the disruptions every 5 minutes and keeps 24 hours of them, with setup steps in `relay/README.md`. |
| `planes.js` | The Planes part of the map: the switch, the planes, labels, gliding, and the card when you tap one. Its data comes from the Planes Worker (address at the top) and adsbdb.com. |
| `relay/planes-worker.js` | The Planes Worker: hands the app the planes over New York from adsb.lol (adsb.fi as a backup), with setup steps in `relay/README.md`. |
| `smart.js` | The Smart wall: picks the cameras to watch now and why, from the alerts, your routes, stations, location and saved cameras. |
| `subway.js` | The subway part: station boards, alerts, station search, and the map's stops, lines and trains. Its data comes from the Subway Board Worker (address at the top). |
| `streams.js` | The live video streams (YouTube video id, name, location). If EarthCam restarts a stream, its new id goes here. |
| `server.py` | Optional local server that serves the app plus a live `/api/cameras`, refreshes `cameras.js` (`--update`) and `down.js` (`--down`). Python standard library only. |
| `.github/workflows/update-cameras.yml` | Weekly job that refreshes `cameras.js`. |
| `manifest.webmanifest`, `apple-touch-icon.png`, `icon-*.png` | Home-screen icon and app settings for phones. |

## Where the data comes from

- Camera list and images: NYC DOT's public traffic camera service, `https://webcams.nyctmc.org/api/cameras` and `…/api/cameras/<id>/image`. These are the same feeds NYC DOT publishes at webcams.nyctmc.org.
- Camera directions: NYC DOT doesn't publish them, so they come from the "Facing …" captions on the pictures, the direction codes in camera names (NB, EB…), one-way streets from [OpenStreetMap](https://www.openstreetmap.org/copyright) (© OpenStreetMap contributors), and a look at every picture. Where a camera looks along a street, its cone is turned to that street's exact angle from NYC's Street Centerline.
- Radar: NOAA/NWS's national radar mosaic (`opengeo.ncep.noaa.gov`, layer `conus_bref_qcd`), only while Radar is on.
- Road speeds: NYC DOT's "Traffic Speeds" feed on NYC Open Data (`data.cityofnewyork.us`, dataset `i4gi-tjb9`), only while Speeds is on.
- Routes: the free OSRM demo server (`router.project-osrm.org`), only when you tap Route.
- Traffic light colours: read in your browser from the same NYC DOT pictures, fetched through the relay in `relay/` (a Cloudflare Worker).
- Subway times, alerts and train positions: the MTA's live feeds, read by the Subway Board Worker on Cloudflare (`winter-wood-6781`).
- Alerts: Notify NYC (`a858-nycnotify.nyc.gov`), NYC Open Data's permitted events (`tvpp-9vvx`) and street centerline (`inkn-q76z`, to place street names), the National Weather Service (`api.weather.gov`) and, with a key, 511NY, read by the Alerts Worker on Cloudflare (`nyc-alerts`). 311 reports (`fhrw-4uyv`) and street work zones (`i6b5-j7bu`) come straight from NYC Open Data, only while their switches are on.
- Planes: live ADS-B positions from [adsb.lol](https://adsb.lol) (open data, ODbL), with [adsb.fi](https://adsb.fi) as a backup, read by the Planes Worker on Cloudflare (`nyc-planes`) only while the Planes switch is on. Airlines, routes, aircraft and photos from [adsbdb.com](https://www.adsbdb.com), only when you tap a plane.
- Live video: [EarthCam](https://www.youtube.com/@EarthCam) on YouTube, played with YouTube's embedded player (privacy-enhanced mode, youtube-nocookie.com).
- The map uses [Leaflet](https://leafletjs.com) 1.9.4, loaded from unpkg only when you open the map. Map tiles come from Esri's Light Gray Canvas. The map needs internet; the grid only needs NYC DOT.

The images are low-resolution stills (352×240) that update about every 2 seconds. They are not video.

## Tests

Browser tests drive real Chromium with [Playwright](https://playwright.dev) against the live NYC DOT feed, so they need internet:

```sh
node tests/app.test.js "file://$PWD/index.html"      # desktop: grid, search, viewer, Saved, map
node tests/iphone.test.js "file://$PWD/index.html"   # iPhone 13 layout, home-screen tags, swipe
node tests/route.test.js "file://$PWD/index.html"    # route to a camera (also needs the OSRM service)
node tests/streams.test.js "file://$PWD/index.html"  # live video streams (YouTube's player is stubbed)
node tests/replay.test.js "file://$PWD/index.html"   # replay the last minute (fake clock)
node tests/tour.test.js "file://$PWD/index.html"     # auto tour (fake clock)
node tests/share.test.js "file://$PWD/index.html"    # share links (clipboard and share sheet recorded)
node tests/theme.test.js "file://$PWD/index.html"    # theme: colours, readable text everywhere, square pins, scan line
node tests/oneway.test.js "file://$PWD/index.html"   # one-way street arrows (NYC Open Data is stubbed)
node tests/lanes.test.js "file://$PWD/index.html"    # bus lanes and truck routes (stubbed)
node tests/map3d.test.js "file://$PWD/index.html"    # the 3D view (building tiles stubbed)
node tests/labels.test.js "file://$PWD/index.html"   # name labels at street level, easier taps on a phone
node tests/mapspeed.test.js "file://$PWD/index.html" # street-level map stays light: stops, trains and labels only around the view
node tests/streets.test.js "file://$PWD/index.html"  # tap a street, the viewer's street line (NYC Open Data is stubbed)
node tests/planes.test.js "file://$PWD/index.html"   # planes on the map (flight data stubbed)
node tests/smart.test.js "file://$PWD/index.html"    # the Smart wall (alerts, subway and routes stubbed)
node tests/cones.test.js "file://$PWD/index.html"    # view cones on the map: data, placement, direction, zoom
node tests/lights.test.js "file://$PWD/index.html"   # traffic lights (the relay is stubbed with saved camera pictures)
node tests/subway.test.js "file://$PWD/index.html"   # subway boards, search, map layer (the Worker is stubbed)
node tests/relay-live.test.js "https://usersektax.github.io/nyc-traffic-cams/"  # the real relay reads real lights (served from this folder)
node tests/lights-data.test.js                       # lights.js: light positions, directions, saved pictures
node --test relay/*.test.mjs                         # the relay Worker (no Cloudflare account needed)
node tests/down.test.js "file://$PWD/index.html"     # broken cameras: DOWN tag, listed last, tour skips them
node tests/map-down.test.js "file://$PWD/index.html" # broken cameras on the map: their pins, tooltips, Hide down
node tests/waze.test.js "file://$PWD/index.html"     # the viewer's Waze link
node tests/crossings.test.js "file://$PWD/index.html" # the Crossings board
node tests/overlays.test.js "file://$PWD/index.html"  # the map's Radar and Speeds switches
node tests/alerts.test.js "file://$PWD/index.html"    # alerts: bubbles, commute, cameras nearby, replay, notifications, 311, work zones (all stubbed)
python3 -m unittest -q tests/update_test.py           # refreshing cameras.js safely
python3 -m unittest -q tests/down_test.py             # the broken-camera check's rules
```

Pass `http://localhost:8000/` (with `server.py` running) or the live site's address instead of the `file://` path to test those. Set `SHOTS=/some/folder` to also save screenshots.
