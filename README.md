# NYC traffic cams

Watch New York City's ~980 public NYC DOT traffic cameras live, in your browser.

**Open it:** https://usersektax.github.io/nyc-traffic-cams/

## On iPhone

1. Open https://usersektax.github.io/nyc-traffic-cams/ in Safari.
2. Tap **Share** (the square with the arrow), then **Add to Home Screen**, then **Add**.
3. Open **NYC Cams** from your home screen. It runs full screen, like an app.

In the big viewer, swipe the picture left or right to change cameras. **Near me** asks for your location the first time you tap it.

- **Grid**: a wall of live cameras. Only the ones on screen refresh, every 5 s to 1 min (your choice).
- **Map**: every camera as a dot, colored by borough. Click one to watch it.
- **Viewer**: click any camera for a big view that updates every 2 seconds (as fast as NYC DOT's snapshots change). Swipe, or use ← →, to flip through cameras, and Esc to close. It also has an "Open in Google Maps" link, and a full-screen button on browsers that allow it.
- **Search** by street ("broadway 42", "york avenue east 60th"), **filter** by borough, and **star** cameras to keep them under *Saved*. Saved cameras stay in your browser between visits.
- **Near me** sorts cameras by distance from you.
- Each open camera has its own link (`index.html#cam-<id>`), so you can bookmark or share a corner.

## Run it on your own computer

**Simplest:** download this folder and double-click `index.html`. It uses the camera list saved in `cameras.js`. The images themselves are always live.

**With the live camera list** (needs Python 3, nothing to install):

```sh
python3 server.py
```

Then open http://localhost:8000. The server fetches the current camera list from NYC DOT. Browsers won't let a web page read that list directly, so the server fetches it on the page's behalf.

**On your phone without the hosted site:** run `python3 server.py --host 0.0.0.0` on a computer, then open the address it prints (for example `http://192.168.1.20:8000`) on a phone on the same Wi-Fi. "Near me" only works on `localhost` or https, so it won't work on the phone this way.

**Refresh the saved list:** `python3 server.py --update` rewrites `cameras.js` from NYC DOT. The hosted site uses this saved list, so commit the updated `cameras.js` to refresh it there too.

## Files

| File | What it is |
|------|------------|
| `index.html` | The whole app: page, styles and script. No build step. |
| `cameras.js` | Saved copy of NYC DOT's camera list (id, name, borough, coordinates). |
| `server.py` | Optional local server that serves the app plus a live `/api/cameras`. Python standard library only. |
| `manifest.webmanifest`, `apple-touch-icon.png`, `icon-*.png` | Home-screen icon and app settings for phones. |

## Where the data comes from

- Camera list and images: NYC DOT's public traffic camera service, `https://webcams.nyctmc.org/api/cameras` and `…/api/cameras/<id>/image`. These are the same feeds NYC DOT publishes at webcams.nyctmc.org.
- The map uses [Leaflet](https://leafletjs.com) 1.9.4, loaded from unpkg only when you open the map. Map tiles come from Esri's Dark Gray Canvas. The map needs internet; the grid only needs NYC DOT.

The images are low-resolution stills (352×240) that update about every 2 seconds. They are not video.

## Tests

Browser tests drive real Chromium with [Playwright](https://playwright.dev) against the live NYC DOT feed, so they need internet:

```sh
node tests/app.test.js "file://$PWD/index.html"      # desktop: grid, search, viewer, Saved, map
node tests/iphone.test.js "file://$PWD/index.html"   # iPhone 13 layout, home-screen tags, swipe
```

Pass `http://localhost:8000/` (with `server.py` running) or the live site's address instead of the `file://` path to test those. Set `SHOTS=/some/folder` to also save screenshots.
