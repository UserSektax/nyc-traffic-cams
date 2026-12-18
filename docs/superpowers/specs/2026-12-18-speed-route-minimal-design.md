# Faster pictures, route to a camera, minimal phone layout: design

Date: 2026-12-18. Agreed in conversation; items marked *(my call)* were decided while writing this down.

## Why

The owner watches NYC DOT cameras mostly from the iPhone home-screen app. They want pictures as fresh as NYC publishes them, a way to see the drive to a camera along with the traffic on it, and less clutter before the first camera on a phone.

## Goals

1. **Faster pictures.**
   - The viewer checks for a new picture every second. NYC posts a new one about every 2 seconds, measured on 5 cameras; one Staten Island camera posted only every 10 to 15 seconds.
   - The grid gets a "Live (every 2s)" refresh option, with a line saying how much data it uses. The grid default stays at 10 seconds.
2. **Route to a camera.**
   - A **Route** button in the viewer plans a drive from the viewer's current location to that camera.
   - It shows the distance and the drive time without traffic.
   - It lines up every camera within about a block of the route, in driving order: "Your drive: N cameras".
   - The map draws the route.
   - **Drive in Apple Maps** opens live-traffic directions.
3. **Minimal layout.**
   - One slim top bar: title, **Search**, **Saved**, **Map**, settings.
   - **Search** opens a panel with the search box, borough filters and sort by nearest.
   - Settings (refresh speed, tile size) live in a small panel.
   - Pictures run edge to edge on phones, with the camera name and star on the picture.
   - The app opens to Saved when any cameras are starred.

## Non-goals

- Video or sharper images: NYC only publishes 352×240 stills.
- Live-traffic routing computed in the page. That needs a paid, keyed service; the Apple Maps handoff covers it.
- Accounts or syncing between devices.
- A road-speed layer: NYC's speed feed was a week stale when checked.

## Anti-goals (would be a failure even if it works)

- Anything that needs a login, an API key or a bill.
- Using lots of mobile data by default. Live grid refresh is opt-in and labeled with its data use.
- Burying the all-cameras view: it stays one tap away.

## Constraints

- Static site on GitHub Pages: one `index.html` with no build step, plus `cameras.js` and the icons.
- Routing uses the free OSRM demo server (`router.project-osrm.org`). It allows browser requests, is meant for light use, and its times assume no traffic.
- Location works only on https or localhost. GitHub Pages is https.
- Each NYC frame is about 17 KB.
  - Viewer at 1-second checks: about 60 MB an hour.
  - Grid Live: about 30 MB an hour per camera on screen.

## Approaches

**Routing**
- **A. Free OSRM route, computed in the page, cameras along it shown in order.** *Picked:* free, no key, works on the phone, and the cameras show today's traffic.
- **B. Hand everything to Apple or Google Maps.** Live traffic, but it can't show NYC's cameras along the way. Kept as the **Drive in Apple Maps** button.
- **C. Paid traffic-aware routing (Google Routes, HERE, TomTom).** Live traffic, but it needs a key and billing. Rejected as an anti-goal.

**Layout**
- **One layout for every screen size.** *Picked (my call):* the slim bar and panels everywhere, with the edge-to-edge grid on phones only. One set of code to test.
- **A separate mobile page.** Rejected: twice the code to keep in step.

## Details decided while writing *(my calls)*

- **Route start.** The route starts at the viewer's current location. If location is denied or unavailable, a message explains why.
- **Route mode.**
  - **Cameras on the way:** "within about a block" means within 100 m of the route line. They're ordered by distance along the route, and the destination camera is always included.
  - **What shows:** a banner reads "Route to ‹camera›: 6.2 mi, about 20 min without traffic, N cameras on the way". Under it are **Drive in Apple Maps**, **Show on map** or **Show cameras**, and **End route**.
  - **Grid and map:** the grid shows the route's cameras, ignoring search and filters. The map draws the route line and only the route's cameras, then zooms to fit.
  - **Viewer:** stepping through cameras follows the route order.
  - **Errors:** a failed route shows a message and leaves the page as it was.
- **Apple Maps link.** `https://maps.apple.com/?saddr=LAT,LNG&daddr=LAT,LNG&dirflg=d`
- **Saved and filters.**
  - **Saved** in the top bar toggles the Saved filter and shows the count.
  - Borough filters and "Nearest first" live in the Search panel.
  - When a search or filter is active, a thin line under the bar says so ("Brooklyn · 205 cameras"), with **Clear**.
- **Start-up.** The app starts on Saved if any cameras are starred, otherwise on All. The last filter is no longer remembered.
- **Data note.** The settings panel shows a fixed line: "Live uses about 30 MB an hour for each camera on screen. The big viewer uses about 60 MB an hour."
- **Viewer status.** "Live · checked ‹time›": each check fetches whatever NYC currently has.

## Left to the builder

- Exact sizes and spacing, within the existing dark subway-sign look.
- How the panels open and close (inline drop-downs under the bar).
